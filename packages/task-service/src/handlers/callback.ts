import type { Update } from 'grammy/types';
import { db } from '@tg-team-assistant/shared';
import type { Lang } from '@tg-team-assistant/shared';
import { config } from '../config';
import { answerCallbackQuery, sendMessage } from '../telegram';
import { handleApprovalCallback, handleVerificationCallback, getAdminLang, isApprover } from '../approval';
import { handleUserCallback, handleTeam, handleTasks, handleChats, handlePending, handleSync } from './admin';
import { handleSetupCallback, sendSetupMenu } from './setup';
import { sendReplyKeyboard } from './message';
import { t } from '../i18n';

export async function handleCallback(update: Update): Promise<void> {
  const cq = update.callback_query;
  if (!cq || !cq.data) return;

  const fromId = BigInt(cq.from.id);
  const lang = await getAdminLang();
  const approver = await isApprover(fromId);
  const isAdmin = fromId === config.adminTelegramId;

  // ── task:setup:* — admin-only setup flow ─────────────────────────────────
  if (cq.data.startsWith('task:setup:')) {
    if (!isAdmin) {
      await answerCallbackQuery(cq.id, t('callback.admin_only', lang));
      return;
    }
    await handleSetupCallback(cq.id, cq.data);
    return;
  }

  // ── task:submit / task:cancel / task:vedit / task:vpick* / task:vset* / task:vcard — author verification ────
  if (
    cq.data.startsWith('task:submit:') ||
    cq.data.startsWith('task:cancel:') ||
    cq.data.startsWith('task:vedit:') ||
    cq.data.startsWith('task:vpickproject:') ||
    cq.data.startsWith('task:vsetproject:') ||
    cq.data.startsWith('task:vpickassignee:') ||
    cq.data.startsWith('task:vsetassignee:') ||
    cq.data.startsWith('task:vpickapprover:') ||
    cq.data.startsWith('task:vsetapprover:') ||
    cq.data.startsWith('task:vallapprovers:') ||
    cq.data.startsWith('task:vcard:')
  ) {
    await handleVerificationCallback(cq.id, cq.data, fromId);
    return;
  }

  // ── user:recheck / user:delete — manager only ─────────────────────────────
  if (cq.data.startsWith('user:recheck:') || cq.data.startsWith('user:delete:')) {
    if (!approver) {
      await answerCallbackQuery(cq.id, t('callback.admin_only', lang));
      return;
    }
    await handleUserCallback(cq.id, cq.data);
    return;
  }

  // ── task:editcancel / task:editclear — approver or DRAFT task author ─────────
  if (cq.data.startsWith('task:editcancel:') || cq.data.startsWith('task:editclear:')) {
    if (!approver) {
      const taskId = Number(cq.data.split(':')[2]);
      const draftTask = await db.taskApproval.findUnique({
        where: { id: taskId },
        select: { status: true, authorTelegramId: true },
      });
      if (!draftTask || draftTask.status !== 'DRAFT' || draftTask.authorTelegramId !== fromId) {
        await answerCallbackQuery(cq.id, t('callback.admin_only', lang));
        return;
      }
    }
    await handleApprovalCallback(cq.id, cq.data, fromId);
    return;
  }

  // ── task:approve / task:reject / task:edit / task:pickproject / task:setproject / task:pickassignee / task:setassignee / task:card — admin or manager ────────────
  if (
    cq.data.startsWith('task:approve:') ||
    cq.data.startsWith('task:reject:') ||
    cq.data.startsWith('task:edit:') ||
    cq.data.startsWith('task:pickproject:') ||
    cq.data.startsWith('task:setproject:') ||
    cq.data.startsWith('task:pickassignee:') ||
    cq.data.startsWith('task:setassignee:') ||
    cq.data.startsWith('task:card:')
  ) {
    if (!approver) {
      await answerCallbackQuery(cq.id, t('callback.admin_only', lang));
      return;
    }
    await handleApprovalCallback(cq.id, cq.data, fromId);
    return;
  }

  // ── menu:* — inline menu shortcuts (manager/admin) ───────────────────────
  if (cq.data.startsWith('menu:')) {
    if (!approver) {
      await answerCallbackQuery(cq.id, t('callback.admin_only', lang));
      return;
    }
    // Fire ack without awaiting — a timeout here must not block the command
    answerCallbackQuery(cq.id).catch(() => undefined);
    const userRow = await db.sharedUser.findUnique({ where: { telegramId: fromId }, select: { language: true, role: true } });
    const userLang = (userRow?.language ?? 'uk') as Lang;
    const userRole = userRow?.role ?? 'MANAGER';
    const cmd = cq.data.slice(5); // strip 'menu:'
    if (cmd === 'tasks')        { await handleTasks(fromId, userLang); }
    else if (cmd === 'team')    { await handleTeam(fromId, userLang, fromId, userRole === 'ADMIN' || userRole === 'MANAGER' || fromId === config.adminTelegramId); }
    else if (cmd === 'chats')   { await handleChats(fromId, userLang); }
    else if (cmd === 'pending') { await handlePending(fromId, userLang); }
    else if (cmd === 'sync')    { await handleSync(fromId, userLang); }
    else if (cmd === 'setup' && isAdmin) { await sendSetupMenu(fromId, userLang); }
    else if (cmd === 'menu' || cmd === 'home') { await sendReplyKeyboard(fromId, userRole, isAdmin, userLang); }
    return;
  }

  // ── task:observe:{chatId}:{yes|no} — admin only ───────────────────────────
  if (cq.data.startsWith('task:observe:')) {
    if (!isAdmin) {
      await answerCallbackQuery(cq.id, t('callback.admin_only', lang));
      return;
    }
    const parts = cq.data.split(':');
    const chatIdStr = parts[2];
    const answer = parts[3];
    const telegramChatId = BigInt(chatIdStr);

    if (answer === 'yes') {
      const chat = await db.sharedChat.upsert({
        where: { telegramChatId },
        update: { isObserved: true },
        create: { telegramChatId, type: 'group', isObserved: true },
      });
      const title = chat.title ?? chatIdStr;
      await answerCallbackQuery(cq.id, t('chat.observe_added', lang, { title }));
      await sendMessage(
        config.adminTelegramId,
        t('chat.observe_added', lang, { title }),
      );
    } else {
      await answerCallbackQuery(cq.id, t('chat.observe_declined', lang));
    }
    return;
  }

  await answerCallbackQuery(cq.id);
}
