import type { Message } from 'grammy/types';
import { db } from '@tg-team-assistant/shared';
import type { Lang } from '@tg-team-assistant/shared';
import { sendMessage } from '../telegram';
import { buildCardText, buildKeyboard, getAdminLang } from '../approval';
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

  // Parse optional limit: /tasks 10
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

// ── /addmanager ───────────────────────────────────────────────────────────────

export async function handleAddManager(msg: Message): Promise<void> {
  const lang = await getAdminLang();
  const arg = msg.text?.split(/\s+/)[1];

  if (!arg) {
    await sendMessage(msg.chat.id, t('admin.usage_addmanager', lang));
    return;
  }

  const user = await resolveUser(arg);
  if (!user) {
    await sendMessage(msg.chat.id, t('admin.user_not_found', lang));
    return;
  }

  await db.sharedUser.update({ where: { id: user.id }, data: { role: 'MANAGER' } });
  const name = [user.firstName, user.username ? `@${user.username}` : null]
    .filter(Boolean)
    .join(' ');
  await sendMessage(msg.chat.id, t('admin.addmanager_ok', lang, { name }));
}

// ── /removemanager ────────────────────────────────────────────────────────────

export async function handleRemoveManager(msg: Message): Promise<void> {
  const lang = await getAdminLang();
  const arg = msg.text?.split(/\s+/)[1];

  if (!arg) {
    await sendMessage(msg.chat.id, t('admin.usage_removemanager', lang));
    return;
  }

  const user = await resolveUser(arg);
  if (!user) {
    await sendMessage(msg.chat.id, t('admin.user_not_found', lang));
    return;
  }

  await db.sharedUser.update({ where: { id: user.id }, data: { role: 'UNASSIGNED' } });
  const name = [user.firstName, user.username ? `@${user.username}` : null]
    .filter(Boolean)
    .join(' ');
  await sendMessage(msg.chat.id, t('admin.removemanager_ok', lang, { name }));
}

// ── Resolve @username or numeric ID from DB ───────────────────────────────────

async function resolveUser(arg: string) {
  if (arg.startsWith('@')) {
    return db.sharedUser.findFirst({ where: { username: arg.slice(1) } });
  }
  const id = Number(arg);
  if (!isNaN(id)) {
    return db.sharedUser.findUnique({ where: { telegramId: BigInt(id) } });
  }
  return null;
}
