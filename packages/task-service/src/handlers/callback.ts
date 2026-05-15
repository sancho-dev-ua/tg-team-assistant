import type { Update } from 'grammy/types';
import { db } from '@tg-team-assistant/shared';
import { config } from '../config';
import { answerCallbackQuery, sendMessage } from '../telegram';
import { handleApprovalCallback, handleVerificationCallback, getAdminLang, isApprover } from '../approval';
import { handleUserCallback, handleToggleManagerRole } from './admin';
import { handleSetupCallback } from './setup';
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

  // ── task:submit / task:cancel — author verification (any registered user) ────
  if (cq.data.startsWith('task:submit:') || cq.data.startsWith('task:cancel:')) {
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

  // ── task:setup:togglemgrrole:{role} — admin only ─────────────────────────
  if (cq.data.startsWith('task:setup:togglemgrrole:')) {
    if (!isAdmin) {
      await answerCallbackQuery(cq.id, t('callback.admin_only', lang));
      return;
    }
    const wsRole = cq.data.split(':').slice(3).join(':');
    await handleToggleManagerRole(wsRole, cq.id);
    return;
  }

  // ── task:approve / task:reject / task:edit / task:pickproject / task:setproject / task:card — admin or manager ────────────
  if (
    cq.data.startsWith('task:approve:') ||
    cq.data.startsWith('task:reject:') ||
    cq.data.startsWith('task:edit:') ||
    cq.data.startsWith('task:pickproject:') ||
    cq.data.startsWith('task:setproject:') ||
    cq.data.startsWith('task:card:')
  ) {
    if (!approver) {
      await answerCallbackQuery(cq.id, t('callback.admin_only', lang));
      return;
    }
    await handleApprovalCallback(cq.id, cq.data, fromId);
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
