import type { Message } from 'grammy/types';
import { db } from '@tg-team-assistant/shared';
import type { Lang } from '@tg-team-assistant/shared';
import { sendMessage, answerCallbackQuery } from '../telegram';
import { buildCardText, buildKeyboard, getAdminLang } from '../approval';
import { getSettings, updateSettings } from '../settings';
import { t } from '../i18n';

// ── /team ─────────────────────────────────────────────────────────────────────

export async function handleTeam(msg: Message): Promise<void> {
  const lang = await getAdminLang();

  const members = await db.sharedUser.findMany({
    where: { role: { in: ['ADMIN', 'MANAGER'] } },
    orderBy: [{ role: 'asc' }, { firstName: 'asc' }],
  });

  if (members.length === 0) {
    await sendMessage(msg.chat.id, t('admin.team_empty', lang));
    return;
  }

  const lines = members.map((m) => {
    const nameDisplay = [m.firstName, m.username ? `@${m.username}` : null]
      .filter(Boolean)
      .join(' ');
    const key = m.role === 'ADMIN' ? 'admin.team_entry_admin' : 'admin.team_entry_manager';
    return t(key, lang, { name: nameDisplay });
  });

  await sendMessage(msg.chat.id, t('admin.team_title', lang, { members: lines.join('\n') }));
}

// ── /tasks ────────────────────────────────────────────────────────────────────

export async function handleTasks(msg: Message): Promise<void> {
  const lang = await getAdminLang();

  const arg = msg.text?.split(/\s+/)[1];
  const limit = Math.min(Math.max(Number(arg) || 5, 1), 20);

  const tasks = await db.taskApproval.findMany({
    where: { status: 'PENDING' },
    orderBy: { createdAt: 'asc' },
    take: limit,
  });

  if (tasks.length === 0) {
    await sendMessage(msg.chat.id, t('admin.tasks_empty', lang));
    return;
  }

  const total = await db.taskApproval.count({ where: { status: 'PENDING' } });
  await sendMessage(msg.chat.id, t('admin.tasks_title', lang, { count: total }));

  for (const task of tasks) {
    await sendMessage(msg.chat.id, buildCardText(task, lang), {
      reply_markup: buildKeyboard(task.id, lang),
    });
  }
}

// ── /chats ────────────────────────────────────────────────────────────────────

export async function handleChats(msg: Message): Promise<void> {
  const lang = await getAdminLang();

  const chats = await db.sharedChat.findMany({
    where: { isObserved: true },
    orderBy: { addedAt: 'asc' },
  });

  if (chats.length === 0) {
    await sendMessage(msg.chat.id, t('admin.chats_empty', lang));
    return;
  }

  const lines = chats.map((c) => {
    const title = c.title ?? String(c.telegramChatId);
    const ws = c.wsProjectName
      ? t('admin.chat_ws_linked', lang, { project: c.wsProjectName })
      : '';
    return t('admin.chat_entry', lang, { title, ws });
  });

  await sendMessage(msg.chat.id, t('admin.chats_title', lang, { list: lines.join('\n') }));
}

// ── /pending — list UNASSIGNED users ─────────────────────────────────────────

export async function handlePending(msg: Message): Promise<void> {
  const lang = await getAdminLang();

  const users = await db.sharedUser.findMany({
    where: { role: 'UNASSIGNED' },
    orderBy: { id: 'asc' },
  });

  if (users.length === 0) {
    await sendMessage(msg.chat.id, t('admin.pending_empty', lang));
    return;
  }

  await sendMessage(msg.chat.id, t('admin.pending_title', lang, { count: users.length }));

  for (const user of users) {
    const name = [user.firstName, user.username ? `@${user.username}` : null]
      .filter(Boolean)
      .join(' ') || String(user.telegramId);
    await sendMessage(msg.chat.id, name, {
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

export async function handleSync(msg: Message): Promise<void> {
  const lang = await getAdminLang();
  await sendMessage(msg.chat.id, t('admin.sync_started', lang));

  const { updated } = await syncAllRoles();
  await sendMessage(msg.chat.id, t('admin.sync_done', lang, { count: updated }));
}

// ── Role sync engine (shared with user:recheck callback) ─────────────────────

export async function syncAllRoles(): Promise<{ updated: number }> {
  const settings = await getSettings();
  const managerGroupId = settings.wsManagerGroupId;

  const users = await db.sharedUser.findMany({
    where: { role: { not: 'ADMIN' } },
  });

  let updated = 0;
  for (const user of users) {
    const newRole = await computeRoleFromWs(user.username, managerGroupId);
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

/** Determine what role a user should have based on WS cache data. */
export async function computeRoleFromWs(
  username: string | null | undefined,
  managerGroupId: number | null,
): Promise<'MANAGER' | 'TEAM_MEMBER' | 'CLIENT_MEMBER' | 'UNASSIGNED'> {
  if (!username) return 'UNASSIGNED';
  const wsUser = await db.taskWsUserCache.findFirst({
    where: { telegramUsername: username.toLowerCase() },
  });
  if (!wsUser) return 'UNASSIGNED';
  if (managerGroupId != null && wsUser.wsGroupId === managerGroupId) return 'MANAGER';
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
    const settings = await getSettings();
    const newRole = await computeRoleFromWs(user.username, settings.wsManagerGroupId);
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

// ── Setup: manager group selection ────────────────────────────────────────────

export async function handleSetManagerGroup(groupId: number, callbackQueryId: string): Promise<void> {
  const lang = await getAdminLang();
  const group = await db.taskWsGroupCache.findUnique({ where: { wsId: groupId } });
  if (!group) {
    await answerCallbackQuery(callbackQueryId, t('admin.user_not_found', lang));
    return;
  }
  await updateSettings({ wsManagerGroupId: groupId });
  await answerCallbackQuery(
    callbackQueryId,
    t('setup.manager_group_set', lang, { group: group.title }),
  );
}
