import type { Update, Message } from 'grammy/types';
import { db } from '@tg-team-assistant/shared';
import type { Lang } from '@tg-team-assistant/shared';
import { config } from '../config';
import { sendMessage } from '../telegram';
import { extractTask } from '../ai';
import { sendVerificationCard, applyEdit, pendingEdits } from '../approval';
import { sendSetupMenu, applySetupInput, pendingSetup } from './setup';
import { handleTeam, handleTasks, handleChats, handlePending, handleSync } from './admin';
import { computeRoleFromWs } from './admin';
import { getSettings } from '../settings';
import { t } from '../i18n';

// Set at startup via setBotInfo()
export let botUsername = '';
export let botId = 0;
export function setBotInfo(username: string, id: number): void {
  botUsername = username;
  botId = id;
}

// ── User registration ─────────────────────────────────────────────────────────

async function upsertUser(from: NonNullable<Message['from']>) {
  const telegramId = BigInt(from.id);
  const isHardcodedAdmin = telegramId === config.adminTelegramId;

  // Hardcoded admin always gets ADMIN role, silently
  if (isHardcodedAdmin) {
    const user = await db.sharedUser.upsert({
      where: { telegramId },
      update: { username: from.username, firstName: from.first_name, role: 'ADMIN' },
      create: { telegramId, username: from.username, firstName: from.first_name, role: 'ADMIN' },
    });
    return { user, roleJustAssigned: false };
  }

  const existing = await db.sharedUser.findUnique({ where: { telegramId } });

  // Already has a meaningful role — just refresh contact info
  if (existing && existing.role !== 'UNASSIGNED') {
    const user = await db.sharedUser.update({
      where: { id: existing.id },
      data: { username: from.username, firstName: from.first_name },
    });
    return { user, roleJustAssigned: false };
  }

  // New user or still UNASSIGNED — try to assign from WS cache
  const settings = await getSettings();
  const role = await computeRoleFromWs(from.username, settings.wsManagerGroupId);
  const roleJustAssigned = role !== 'UNASSIGNED';

  const user = await db.sharedUser.upsert({
    where: { telegramId },
    update: { username: from.username, firstName: from.first_name, role },
    create: { telegramId, username: from.username, firstName: from.first_name, role },
  });

  return { user, roleJustAssigned };
}

// ── Role helpers ──────────────────────────────────────────────────────────────

function isManagerLevel(role: string, isAdmin: boolean): boolean {
  return isAdmin || role === 'ADMIN' || role === 'MANAGER';
}

async function sendRoleNotification(chatId: number | bigint, role: string, lang: Lang): Promise<void> {
  const key =
    role === 'MANAGER' ? 'user.role_promoted_manager' :
    role === 'CLIENT_MEMBER' ? 'user.role_assigned_client' :
    'user.role_assigned_team';
  await sendMessage(chatId, t(key, lang));
}

// ── Notify managers about an unassigned user ──────────────────────────────────

async function notifyManagerAboutUnassignedUser(from: NonNullable<Message['from']>): Promise<void> {
  const managers = await db.sharedUser.findMany({
    where: { role: { in: ['ADMIN', 'MANAGER'] } },
    select: { telegramId: true },
  });
  const mention = from.username ? `@${from.username} ` : '';
  const text = t('user.unassigned_manager', 'uk', { mention, name: from.first_name });
  const recipientIds = new Set<bigint>([config.adminTelegramId, ...managers.map((m) => m.telegramId)]);
  for (const id of recipientIds) {
    await sendMessage(id, text).catch(() => undefined);
  }
}

// ── Forward source name ───────────────────────────────────────────────────────

function forwardSourceName(msg: Message): string | undefined {
  const origin = (msg as unknown as Record<string, unknown>).forward_origin as
    | Record<string, unknown>
    | undefined;
  if (!origin) return undefined;
  switch (origin.type) {
    case 'user': {
      const u = origin.sender_user as { first_name: string; last_name?: string };
      return u.last_name ? `${u.first_name} ${u.last_name}` : u.first_name;
    }
    case 'hidden_user':
      return origin.sender_user_name as string;
    case 'chat':
      return (origin.sender_chat as { title: string }).title;
    case 'channel':
      return (origin.chat as { title: string }).title;
    default:
      return (msg as unknown as Record<string, unknown>).forward_sender_name as string | undefined;
  }
}

// ── Main dispatcher ───────────────────────────────────────────────────────────

export async function handleMessage(update: Update): Promise<void> {
  const msg = update.message;
  if (!msg) return;
  const text = msg.text || (msg as unknown as Record<string, unknown>).caption as string | undefined;
  if (!text) return;
  const from = msg.from;
  if (!from) return;

  const isPrivate = msg.chat.type === 'private';
  const fromId = BigInt(from.id);
  const isAdmin = fromId === config.adminTelegramId;

  // ── /start ────────────────────────────────────────────────────────────────
  if (text.startsWith('/start')) {
    const { user, roleJustAssigned } = await upsertUser(from);
    const lang = user.language as Lang;

    if (roleJustAssigned) {
      await sendRoleNotification(msg.chat.id, user.role, lang);
    }

    if (user.role === 'UNASSIGNED') {
      await sendMessage(msg.chat.id, t('start.welcome_pending', lang));
      await notifyManagerAboutUnassignedUser(from);
      return;
    }

    const mgr = isManagerLevel(user.role, isAdmin);
    await sendMessage(
      msg.chat.id,
      `${t(mgr ? 'start.welcome' : 'start.welcome_member', lang)}\n\n${t(mgr ? 'start.help' : 'start.help_member', lang)}`,
    );
    return;
  }

  // ── /help ─────────────────────────────────────────────────────────────────
  if (text.startsWith('/help')) {
    const { user } = await upsertUser(from);
    const lang = user.language as Lang;

    if (user.role === 'UNASSIGNED') {
      await sendMessage(msg.chat.id, t('start.welcome_pending', lang));
      return;
    }

    const mgr = isManagerLevel(user.role, isAdmin);
    await sendMessage(msg.chat.id, t(mgr ? 'start.help' : 'start.help_member', lang));
    return;
  }

  // ── /language ─────────────────────────────────────────────────────────────
  if (text.startsWith('/language')) {
    const { user } = await upsertUser(from);
    const lang = user.language as Lang;
    const arg = text.split(/\s+/)[1]?.toLowerCase();
    if (!arg) {
      await sendMessage(msg.chat.id, t('language.usage', lang));
      return;
    }
    if (arg !== 'uk' && arg !== 'en') {
      await sendMessage(msg.chat.id, t('language.invalid', lang));
      return;
    }
    await db.sharedUser.update({ where: { telegramId: fromId }, data: { language: arg } });
    await sendMessage(msg.chat.id, t('language.set', arg));
    return;
  }

  // ── /setup — admin only ───────────────────────────────────────────────────
  if (text.startsWith('/setup')) {
    if (!isAdmin) {
      await sendMessage(msg.chat.id, t('setup.admin_only', 'uk'));
      return;
    }
    await upsertUser(from);
    const user = await db.sharedUser.findUnique({ where: { telegramId: fromId } });
    await sendSetupMenu(msg.chat.id, (user?.language ?? 'uk') as Lang);
    return;
  }

  // ── Manager commands ──────────────────────────────────────────────────────
  const MANAGER_CMDS = ['/team', '/tasks', '/chats', '/pending', '/sync'];
  if (MANAGER_CMDS.some((p) => text.startsWith(p))) {
    const { user } = await upsertUser(from);
    const lang = user.language as Lang;

    if (!isManagerLevel(user.role, isAdmin)) {
      await sendMessage(msg.chat.id, t('admin.only', lang));
      return;
    }

    if (text.startsWith('/team'))       { await handleTeam(msg); }
    else if (text.startsWith('/tasks')) { await handleTasks(msg); }
    else if (text.startsWith('/chats')) { await handleChats(msg); }
    else if (text.startsWith('/pending')) { await handlePending(msg); }
    else if (text.startsWith('/sync'))  { await handleSync(msg); }
    return;
  }

  // Admin pending-setup input (highest priority before task extraction)
  if (isAdmin && isPrivate && pendingSetup.has(Number(config.adminTelegramId))) {
    const handled = await applySetupInput(config.adminTelegramId, text, msg.message_id);
    if (handled) return;
  }

  // Admin pending-edit reply
  if (isAdmin && isPrivate && pendingEdits.has(Number(config.adminTelegramId))) {
    const handled = await applyEdit(config.adminTelegramId, text);
    if (handled) return;
  }

  if (!isPrivate) {
    if (!isBotMentioned(msg)) {
      await storeGroupMessage(msg);
      return;
    }
    const cleanText = text.replace(new RegExp(`@${botUsername}`, 'gi'), '').trim();
    if (!cleanText) return;
    await processTaskMessage(cleanText, msg, 'MENTION', from);
    return;
  }

  const msgRecord = msg as unknown as Record<string, unknown>;
  const isForward =
    !!msgRecord.forward_origin || !!msgRecord.forward_from || !!msgRecord.forward_from_chat;

  if (isForward) {
    await processTaskMessage(text, msg, 'FORWARD', from, forwardSourceName(msg));
  } else {
    await processTaskMessage(text, msg, 'DM', from);
  }
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function isBotMentioned(msg: Message): boolean {
  const msgRecord = msg as unknown as Record<string, unknown>;
  const fullText = msg.text || msgRecord.caption as string | undefined;
  const entities = [
    ...(msg.entities ?? []),
    ...((msgRecord.caption_entities as typeof msg.entities) ?? []),
  ];
  return entities.some((e) => {
    if (e.type === 'mention' && fullText) {
      return fullText.slice(e.offset, e.offset + e.length) === `@${botUsername}`;
    }
    if (e.type === 'text_mention') {
      const user = (e as unknown as Record<string, unknown>).user as { id: number } | undefined;
      return user?.id === botId;
    }
    return false;
  });
}

async function storeGroupMessage(msg: Message): Promise<void> {
  const text = msg.text || (msg as unknown as Record<string, unknown>).caption as string | undefined;
  if (!text) return;
  try {
    await db.taskIncomingMessage.upsert({
      where: { chatId_messageId: { chatId: BigInt(msg.chat.id), messageId: msg.message_id } },
      update: {},
      create: {
        chatId: BigInt(msg.chat.id),
        messageId: msg.message_id,
        fromId: msg.from ? BigInt(msg.from.id) : null,
        fromName: msg.from?.first_name,
        text,
      },
    });
  } catch {
    // duplicate — ignore
  }
}

async function processTaskMessage(
  text: string,
  msg: Message,
  sourceType: 'DM' | 'FORWARD' | 'MENTION',
  from: NonNullable<Message['from']>,
  forwardFrom?: string,
): Promise<void> {
  const { user, roleJustAssigned } = await upsertUser(from);
  const lang = user.language as Lang;

  if (roleJustAssigned) {
    await sendRoleNotification(msg.chat.id, user.role, lang);
  }

  if (user.role === 'UNASSIGNED') {
    if (msg.chat.type === 'private') {
      await sendMessage(msg.chat.id, t('user.unassigned', lang));
    }
    await notifyManagerAboutUnassignedUser(from);
    return;
  }

  let extracted;
  try {
    extracted = await extractTask(text, { forwardFrom });
  } catch (err) {
    await sendMessage(msg.chat.id, t('error.generic', lang));
    throw err;
  }

  if (!extracted.isTask || extracted.confidence < 0.4) {
    if (msg.chat.type === 'private') {
      await sendMessage(msg.chat.id, t('message.not_a_task', lang));
    }
    return;
  }

  const approval = await db.taskApproval.create({
    data: {
      title: extracted.title,
      description: extracted.description,
      wsProjectId: extracted.projectId,
      wsProjectName: extracted.projectName,
      wsAssigneeEmail: extracted.assigneeEmail,
      wsAssigneeName: extracted.assigneeName,
      dateEnd: extracted.dateEnd,
      priority: extracted.priority,
      sourceType,
      sourceForwardFrom: forwardFrom ?? null,
      sourceChatId: BigInt(msg.chat.id),
      sourceMessageId: msg.message_id,
      sourceText: text.slice(0, 1000),
      aiConfidence: extracted.confidence,
      status: 'DRAFT',
      authorTelegramId: BigInt(from.id),
    },
  });

  await sendVerificationCard(approval, BigInt(msg.chat.id), lang);
}
