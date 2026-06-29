import { config } from '../config';
import { db } from '@tg-team-assistant/shared';
import { t } from '../i18n';
import type { Lang } from '@tg-team-assistant/shared';

type TaskApproval = {
  id: number;
  title: string;
  description: string | null;
  wsProjectName: string | null;
  wsAssigneeName: string | null;
  dateEnd: string | null;
  sourceType: string;
  sourceText: string;
  approvalMsgId: number | null;
};

const BOT_API = `https://api.telegram.org/bot${config.telegramToken}`;

async function botCall(method: string, body: unknown): Promise<unknown> {
  const res = await fetch(`${BOT_API}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return res.json();
}

function buildApprovalText(task: TaskApproval, lang: Lang = 'uk'): string {
  const lines: string[] = [`*${t('approval.new_task', lang)}*`];
  lines.push(`*${t('approval.title', lang)}:* ${task.title}`);
  if (task.wsProjectName) lines.push(`*${t('approval.project', lang)}:* ${task.wsProjectName}`);
  if (task.wsAssigneeName)
    lines.push(`*${t('approval.assignee', lang)}:* ${task.wsAssigneeName}`);
  if (task.dateEnd) lines.push(`*${t('approval.due_date', lang)}:* ${task.dateEnd}`);
  if (task.description) lines.push(`*${t('approval.description', lang)}:* ${task.description}`);

  const sourceKey = `approval.source.${task.sourceType.toLowerCase()}`;
  lines.push(`\n_${t(sourceKey, lang)}_`);
  lines.push(`\`${task.sourceText.slice(0, 200)}\``);
  return lines.join('\n');
}

function buildKeyboard(taskId: number) {
  return {
    inline_keyboard: [
      [
        { text: '✅ Підтвердити', callback_data: `task:approve:${taskId}` },
        { text: '✏️ Редагувати', callback_data: `task:edit:${taskId}` },
        { text: '❌ Відхилити', callback_data: `task:reject:${taskId}` },
      ],
    ],
  };
}

export async function sendApprovalMessage(taskId: number): Promise<void> {
  const task = await db.taskApproval.findUnique({ where: { id: taskId } });
  if (!task) return;

  const text = buildApprovalText(task);
  const res = (await botCall('sendMessage', {
    chat_id: config.adminTelegramId.toString(),
    text,
    parse_mode: 'Markdown',
    reply_markup: buildKeyboard(taskId),
  })) as { result?: { message_id: number } };

  if (res.result?.message_id) {
    await db.taskApproval.update({
      where: { id: taskId },
      data: { approvalMsgId: res.result.message_id },
    });
  }
}

export async function updateApprovalMessage(taskId: number, text: string): Promise<void> {
  const task = await db.taskApproval.findUnique({ where: { id: taskId } });
  if (!task?.approvalMsgId) return;
  await botCall('editMessageText', {
    chat_id: config.adminTelegramId.toString(),
    message_id: task.approvalMsgId,
    text,
    parse_mode: 'Markdown',
  });
}

export async function removeApprovalKeyboard(taskId: number): Promise<void> {
  const task = await db.taskApproval.findUnique({ where: { id: taskId } });
  if (!task?.approvalMsgId) return;
  await botCall('editMessageReplyMarkup', {
    chat_id: config.adminTelegramId.toString(),
    message_id: task.approvalMsgId,
    reply_markup: { inline_keyboard: [] },
  });
}

export async function sendMessage(chatId: string | bigint, text: string): Promise<void> {
  await botCall('sendMessage', {
    chat_id: chatId.toString(),
    text,
    parse_mode: 'Markdown',
  });
}
