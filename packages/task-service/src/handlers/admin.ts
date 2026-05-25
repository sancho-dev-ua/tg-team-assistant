import { db } from '@tg-team-assistant/shared';
import type { Lang } from '@tg-team-assistant/shared';
import { sendMessage, answerCallbackQuery } from '../telegram';
import { backReplyKeyboard } from './nav';
import { getAdminLang } from '../approval';
import { getAllApprovers } from '../approvers';
import { t } from '../i18n';

// managerId → (display name → WS email) — cleared when manager leaves team view
export const teamMemberLabels = new Map<bigint, Map<string, string>>();

// ── /team ─────────────────────────────────────────────────────────────────────

export async function handleTeam(
  chatId: bigint | number,
  lang: Lang,
  fromId: bigint,
  isManager: boolean,
): Promise<void> {
  const wsUsers = await db.taskWsUserCache.findMany({ orderBy: { name: 'asc' } });

  if (wsUsers.length === 0) {
    await sendMessage(chatId, t('admin.team_empty', lang));
    return;
  }

  if (isManager) {
    const labels = new Map<string, string>();
    const rows: { text: string }[][] = wsUsers.map((u) => {
      labels.set(u.name, u.email);
      return [{ text: u.name }];
    });
    rows.push([{ text: t('nav.btn_menu', lang) }]);
    teamMemberLabels.set(fromId, labels);
    await sendMessage(chatId, t('admin.team_title_select', lang), {
      reply_markup: { keyboard: rows, resize_keyboard: true },
    });
  } else {
    const lines = wsUsers.map((u) => `• ${u.name}`);
    await sendMessage(chatId, t('admin.team_title', lang, { members: lines.join('\n') }));
  }
}

// ── /tasks ────────────────────────────────────────────────────────────────────

export async function handleTasks(chatId: bigint | number, lang: Lang): Promise<void> {
  const tasks = await db.taskApproval.findMany({
    where: { status: 'PENDING' },
    orderBy: { createdAt: 'asc' },
    take: 5,
  });
  const total = await db.taskApproval.count({ where: { status: 'PENDING' } });

  if (total === 0) {
    await sendMessage(chatId, t('admin.tasks_empty', lang));
    return;
  }

  const rows: { text: string }[][] = tasks.map(task => [{ text: `#${task.id} ${task.title.slice(0, 40)}` }]);
  rows.push([{ text: t('nav.btn_menu', lang) }]);
  await sendMessage(chatId, t('admin.tasks_title', lang, { count: total }), {
    reply_markup: { keyboard: rows, resize_keyboard: true },
  });
}

// ── /chats ────────────────────────────────────────────────────────────────────

export async function handleChats(chatId: bigint | number, lang: Lang): Promise<void> {
  const chats = await db.sharedChat.findMany({
    where: { isObserved: true },
    orderBy: { addedAt: 'asc' },
  });

  if (chats.length === 0) {
    await sendMessage(chatId, t('admin.chats_empty', lang));
    return;
  }

  const lines = chats.map((c) => {
    const title = c.title ?? String(c.telegramChatId);
    const ws = c.wsProjectName
      ? t('admin.chat_ws_linked', lang, { project: c.wsProjectName })
      : '';
    return t('admin.chat_entry', lang, { title, ws });
  });

  await sendMessage(chatId, t('admin.chats_title', lang, { list: lines.join('\n') }));
}

// ── /pending — list UNASSIGNED users ─────────────────────────────────────────

export async function handlePending(chatId: bigint | number, lang: Lang): Promise<void> {
  const users = await db.sharedUser.findMany({
    where: { role: 'UNASSIGNED' },
    orderBy: { id: 'asc' },
  });

  if (users.length === 0) {
    await sendMessage(chatId, t('admin.pending_empty', lang));
    return;
  }

  await sendMessage(chatId, t('admin.pending_title', lang, { count: users.length }), { reply_markup: backReplyKeyboard(lang) });

  for (const user of users) {
    const name = [user.firstName, user.username ? `@${user.username}` : null]
      .filter(Boolean)
      .join(' ') || String(user.telegramId);
    await sendMessage(chatId, name, {
      reply_markup: {
        inline_keyboard: [[
          { text: t('admin.btn_recheck', lang), callback_data: `user:recheck:${user.id}` },
          { text: t('admin.btn_delete_user', lang), callback_data: `user:delete:${user.id}` },
        ]],
      },
    });
  }
}

// ── /sync — re-evaluate all user roles from WS cache ─────────────────────────

export async function handleSync(chatId: bigint | number, lang: Lang): Promise<void> {
  await sendMessage(chatId, t('admin.sync_started', lang));
  const { updated } = await syncAllRoles();
  await sendMessage(chatId, t('admin.sync_done', lang, { count: updated }));
}

// ── Role sync engine (shared with user:recheck callback) ─────────────────────

export async function syncAllRoles(): Promise<{ updated: number }> {
  // Build approver wsUserId set once for the whole sync pass
  const allApprovers = await getAllApprovers();
  const approverWsUserIds = new Set(allApprovers.map((a) => a.wsUserId));

  const users = await db.sharedUser.findMany({ where: { role: { not: 'ADMIN' } } });

  let updated = 0;
  for (const user of users) {
    const newRole = await computeRoleFromWs(user.username, approverWsUserIds);
    if (user.role !== newRole) {
      await db.sharedUser.update({ where: { id: user.id }, data: { role: newRole } });
      if (user.role === 'UNASSIGNED' && newRole !== 'UNASSIGNED') {
        const userLang = (user.language as Lang | undefined) ?? 'uk';
        const key =
          newRole === 'MANAGER' ? 'user.role_promoted_manager' :
          newRole === 'CLIENT_MEMBER' ? 'user.role_assigned_client' :
          'user.role_assigned_team';
        await sendMessage(user.telegramId, t(key, userLang)).catch(() => undefined);
      }
      updated++;
    }
  }
  return { updated };
}

/** Determine what role a user should have based on WS cache data and configured approvers. */
export async function computeRoleFromWs(
  username: string | null | undefined,
  approverWsUserIds?: Set<string>,
): Promise<'MANAGER' | 'TEAM_MEMBER' | 'CLIENT_MEMBER' | 'UNASSIGNED'> {
  if (!username) return 'UNASSIGNED';
  const wsUser = await db.taskWsUserCache.findFirst({
    where: { telegramUsername: username.toLowerCase() },
  });
  if (!wsUser) return 'UNASSIGNED';
  const approverIds = approverWsUserIds ?? new Set((await getAllApprovers()).map((a) => a.wsUserId));
  if (wsUser.wsId && approverIds.has(wsUser.wsId)) return 'MANAGER';
  if (wsUser.isClient) return 'CLIENT_MEMBER';
  return 'TEAM_MEMBER';
}

// ── Callback: user:recheck / user:delete ─────────────────────────────────────

export async function handleUserCallback(
  callbackQueryId: string,
  data: string,
): Promise<void> {
  const lang = await getAdminLang();
  const parts = data.split(':');
  const action = parts[1];
  const userId = Number(parts[2]);

  const user = await db.sharedUser.findUnique({ where: { id: userId } });
  if (!user) {
    await answerCallbackQuery(callbackQueryId, t('admin.user_not_found', lang));
    return;
  }

  if (action === 'recheck') {
    const newRole = await computeRoleFromWs(user.username);
    if (newRole === 'UNASSIGNED') {
      await answerCallbackQuery(callbackQueryId, t('admin.recheck_not_found', lang));
      return;
    }
    await db.sharedUser.update({ where: { id: userId }, data: { role: newRole } });
    const userLang = (user.language as Lang | undefined) ?? 'uk';
    const notifyKey =
      newRole === 'MANAGER' ? 'user.role_promoted_manager' :
      newRole === 'CLIENT_MEMBER' ? 'user.role_assigned_client' :
      'user.role_assigned_team';
    await sendMessage(user.telegramId, t(notifyKey, userLang)).catch(() => undefined);
    const name = user.firstName ?? String(user.telegramId);
    await answerCallbackQuery(callbackQueryId, t('admin.recheck_found', lang, { name }));
  } else if (action === 'delete') {
    await db.sharedUser.delete({ where: { id: userId } });
    await answerCallbackQuery(callbackQueryId, t('admin.user_deleted', lang));
  }
}

// ── Resolve @username or numeric ID from DB ───────────────────────────────────

export async function resolveUser(arg: string) {
  if (arg.startsWith('@')) {
    return db.sharedUser.findFirst({ where: { username: arg.slice(1) } });
  }
  const id = Number(arg);
  if (!isNaN(id)) {
    return db.sharedUser.findUnique({ where: { telegramId: BigInt(id) } });
  }
  return null;
}

