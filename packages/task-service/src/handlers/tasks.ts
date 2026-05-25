import { db } from '@tg-team-assistant/shared';
import type { Lang } from '@tg-team-assistant/shared';
import { getMemberTasks } from '../worksection';
import type { WsTask } from '../worksection';
import { sendMessage } from '../telegram';
import { t } from '../i18n';

// ── Sorting ───────────────────────────────────────────────────────────────────

export function sortTasks(tasks: WsTask[]): WsTask[] {
  return [...tasks].sort((a, b) => {
    const dateA = a.date_end ?? '9999-12-31';
    const dateB = b.date_end ?? '9999-12-31';
    if (dateA !== dateB) return dateA.localeCompare(dateB);
    return parseInt(b.priority) - parseInt(a.priority);
  });
}

// ── Formatting ────────────────────────────────────────────────────────────────

export function deadlineLabel(dateEnd: string | undefined, lang: Lang, today = new Date().toISOString().slice(0, 10)): string {
  if (!dateEnd) return t('tasks.no_deadline', lang);
  if (dateEnd < today) return t('tasks.overdue', lang);
  if (dateEnd === today) return t('tasks.due_today', lang);
  const msPerDay = 86_400_000;
  const days = Math.round((new Date(dateEnd).getTime() - new Date(today).getTime()) / msPerDay);
  if (days <= 7) return t('tasks.due_days', lang, { days: String(days) });
  return t('tasks.due_date', lang, { date: dateEnd });
}

export function priorityLabel(priority: string, lang: Lang): string {
  const p = parseInt(priority);
  if (p >= 7) return t('tasks.priority_high', lang);
  if (p >= 4) return t('tasks.priority_medium', lang);
  return t('tasks.priority_low', lang);
}

export function formatTaskList(tasks: WsTask[], title: string, lang: Lang): string {
  if (tasks.length === 0) return `${title}\n\n${t('tasks.empty', lang)}`;
  const sorted = sortTasks(tasks);
  const lines = sorted.map((task) => {
    const deadline = deadlineLabel(task.date_end, lang);
    const priority = priorityLabel(task.priority, lang);
    return `${priority} <b>${task.name}</b>\n   📁 ${task.project.name}  •  ${deadline}`;
  });
  return `${title}\n\n${lines.join('\n\n')}`;
}

// ── Handlers ──────────────────────────────────────────────────────────────────

export async function handleMyTasks(chatId: bigint | number, fromId: bigint, lang: Lang): Promise<void> {
  const user = await db.sharedUser.findUnique({ where: { telegramId: fromId } });
  const username = user?.username;
  if (!username) {
    await sendMessage(chatId, t('tasks.no_ws_link', lang));
    return;
  }
  const wsUser = await db.taskWsUserCache.findFirst({
    where: { telegramUsername: username.toLowerCase() },
  });
  if (!wsUser?.email) {
    await sendMessage(chatId, t('tasks.no_ws_link', lang));
    return;
  }
  try {
    const tasks = await getMemberTasks(wsUser.email);
    const title = t('tasks.title_mine', lang);
    await sendMessage(chatId, formatTaskList(tasks, title, lang));
  } catch {
    await sendMessage(chatId, t('tasks.ws_error', lang));
  }
}

export async function handleMemberTasks(
  chatId: bigint | number,
  email: string,
  memberName: string,
  lang: Lang,
): Promise<void> {
  try {
    const tasks = await getMemberTasks(email);
    const title = t('tasks.title_member', lang, { name: memberName });
    await sendMessage(chatId, formatTaskList(tasks, title, lang));
  } catch {
    await sendMessage(chatId, t('tasks.ws_error', lang));
  }
}
