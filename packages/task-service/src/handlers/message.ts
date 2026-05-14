import type { Update, Message } from 'grammy/types';
import { db } from '@tg-team-assistant/shared';
import type { Lang } from '@tg-team-assistant/shared';
import { config } from '../config';
import { sendMessage } from '../telegram';
import { extractTask } from '../ai';
import { sendApprovalCard, applyEdit, pendingEdits } from '../approval';
import { sendSetupMenu, applySetupInput, pendingSetup } from './setup';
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
  return db.sharedUser.upsert({
    where: { telegramId: BigInt(from.id) },
    update: { username: from.username, firstName: from.first_name },
    create: {
      telegramId: BigInt(from.id),
      username: from.username,
      firstName: from.first_name,
    },
  });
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
  if (!msg || !msg.text) return;
  const from = msg.from;
  if (!from) return;

  const isPrivate = msg.chat.type === 'private';
  const fromId = BigInt(from.id);
  const isAdmin = fromId === config.adminTelegramId;

  if (msg.text.startsWith('/start')) {
    const user = await upsertUser(from);
    const lang = user.language as Lang;
    await sendMessage(msg.chat.id, `${t('start.welcome', lang)}\n\n${t('start.help', lang)}`);
    return;
  }

  if (msg.text.startsWith('/help')) {
    const user = await upsertUser(from);
    const lang = user.language as Lang;
    await sendMessage(msg.chat.id, t('start.help', lang));
    return;
  }

  // /setup — admin only
  if (msg.text.startsWith('/setup')) {
    if (!isAdmin) {
      await sendMessage(msg.chat.id, t('setup.admin_only', 'uk'));
      return;
    }
    const user = await upsertUser(from);
    await sendSetupMenu(msg.chat.id, user.language as Lang);
    return;
  }

  // Admin pending-setup input (highest priority before task extraction)
  if (isAdmin && isPrivate && pendingSetup.has(Number(config.adminTelegramId))) {
    const handled = await applySetupInput(config.adminTelegramId, msg.text, msg.message_id);
    if (handled) return;
  }

  // Admin pending-edit reply
  if (isAdmin && isPrivate && pendingEdits.has(Number(config.adminTelegramId))) {
    const handled = await applyEdit(config.adminTelegramId, msg.text);
    if (handled) return;
  }

  if (!isPrivate) {
    if (!isBotMentioned(msg)) {
      await storeGroupMessage(msg);
      return;
    }
    const cleanText = msg.text.replace(new RegExp(`@${botUsername}`, 'gi'), '').trim();
    if (!cleanText) return;
    await processTaskMessage(cleanText, msg, 'MENTION', from);
    return;
  }

  const msgRecord = msg as unknown as Record<string, unknown>;
  const isForward =
    !!msgRecord.forward_origin || !!msgRecord.forward_from || !!msgRecord.forward_from_chat;

  if (isForward) {
    await processTaskMessage(msg.text, msg, 'FORWARD', from, forwardSourceName(msg));
  } else {
    await processTaskMessage(msg.text, msg, 'DM', from);
  }
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function isBotMentioned(msg: Message): boolean {
  return (msg.entities ?? []).some((e) => {
    if (e.type === 'mention' && msg.text) {
      return msg.text.slice(e.offset, e.offset + e.length) === `@${botUsername}`;
    }
    if (e.type === 'text_mention') {
      const user = (e as unknown as Record<string, unknown>).user as { id: number } | undefined;
      return user?.id === botId;
    }
    return false;
  });
}

async function storeGroupMessage(msg: Message): Promise<void> {
  if (!msg.text) return;
  try {
    await db.taskIncomingMessage.upsert({
      where: { chatId_messageId: { chatId: BigInt(msg.chat.id), messageId: msg.message_id } },
      update: {},
      create: {
        chatId: BigInt(msg.chat.id),
        messageId: msg.message_id,
        fromId: msg.from ? BigInt(msg.from.id) : null,
        fromName: msg.from?.first_name,
        text: msg.text,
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
  const user = await upsertUser(from);
  const lang = user.language as Lang;

  let extracted;
  try {
    extracted = await extractTask(text, { forwardFrom });
  } catch (err) {
    await sendMessage(msg.chat.id, t('error.generic', lang));
    throw err;
  }

  if (!extracted.isTask || extracted.confidence < 0.4) {
    if (isPrivate(msg)) {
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
      sourceChatId: BigInt(msg.chat.id),
      sourceMessageId: msg.message_id,
      sourceText: text.slice(0, 1000),
      aiConfidence: extracted.confidence,
    },
  });

  await sendApprovalCard(approval);

  if (isPrivate(msg)) {
    await sendMessage(msg.chat.id, t('message.task_submitted', lang));
  }
}

function isPrivate(msg: Message): boolean {
  return msg.chat.type === 'private';
}
