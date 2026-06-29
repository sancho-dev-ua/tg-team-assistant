import { db } from '@tg-team-assistant/shared';
import type { TelegramUpdate } from '@tg-team-assistant/shared';
import { createTask } from '../services/worksection';
import { removeApprovalKeyboard, updateApprovalMessage } from '../services/approval';
import { config } from '../config';

type TgCallbackQuery = {
  id: string;
  from: { id: number };
  data?: string;
  message?: { message_id: number };
};

async function answerCallback(callbackId: string, text?: string): Promise<void> {
  await fetch(`https://api.telegram.org/bot${config.telegramToken}/answerCallbackQuery`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ callback_query_id: callbackId, text }),
  });
}

export async function handleCallback(update: TelegramUpdate): Promise<void> {
  const cq = update.callback_query as TgCallbackQuery | undefined;
  if (!cq?.data) return;

  // Only admin can act
  if (BigInt(cq.from.id) !== config.adminTelegramId) {
    await answerCallback(cq.id, 'Not authorised');
    return;
  }

  const parts = cq.data.split(':'); // task:action:id
  if (parts[0] !== 'task' || parts.length < 3) return;

  const action = parts[1];
  const taskId = parseInt(parts[2], 10);
  if (isNaN(taskId)) return;

  const task = await db.taskApproval.findUnique({ where: { id: taskId } });
  if (!task) {
    await answerCallback(cq.id, 'Task not found');
    return;
  }

  if (action === 'approve') {
    if (!task.wsProjectId) {
      await answerCallback(cq.id, 'No project linked — edit first');
      return;
    }

    try {
      await createTask({
        title: task.title,
        description: task.description ?? undefined,
        wsProjectId: task.wsProjectId,
        wsAssigneeEmail: task.wsAssigneeEmail ?? undefined,
        dateStart: task.dateStart ?? undefined,
        dateEnd: task.dateEnd ?? undefined,
        priority: task.priority ?? undefined,
      });

      await db.taskApproval.update({
        where: { id: taskId },
        data: {
          status: 'APPROVED',
          reviewedBy: null,
          reviewedAt: new Date(),
        },
      });

      await updateApprovalMessage(taskId, `✅ *Затверджено*\n\n${task.title}`);
      await removeApprovalKeyboard(taskId);
      await answerCallback(cq.id, '✅ Task created in Worksection');
    } catch (err) {
      await answerCallback(cq.id, `Error: ${String(err)}`);
    }
  } else if (action === 'reject') {
    await db.taskApproval.update({
      where: { id: taskId },
      data: { status: 'REJECTED', reviewedAt: new Date() },
    });
    await updateApprovalMessage(taskId, `❌ *Відхилено*\n\n${task.title}`);
    await removeApprovalKeyboard(taskId);
    await answerCallback(cq.id, '❌ Task rejected');
  } else if (action === 'edit') {
    // Edit flow: answer with instructions; full edit UI would require conversation state
    await answerCallback(cq.id, 'Use /api to patch this task or edit via reply');
  }
}
