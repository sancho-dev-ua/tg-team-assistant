import { db } from '@tg-team-assistant/shared';
import type { TelegramUpdate } from '@tg-team-assistant/shared';
import { extractTask } from '../services/ai';
import { sendApprovalMessage } from '../services/approval';

type TgMessage = {
  message_id: number;
  chat: { id: number; type: string };
  from?: { id: number; first_name?: string; username?: string };
  text?: string;
};

export async function handleDm(update: TelegramUpdate): Promise<void> {
  const msg = update.message as TgMessage | undefined;
  if (!msg?.text || msg.chat.type !== 'private') return;

  const task = await extractTask(msg.text);
  if (!task) return;

  const fromId = msg.from?.id ? BigInt(msg.from.id) : null;

  const approval = await db.taskApproval.create({
    data: {
      title: task.title,
      description: task.description,
      dateEnd: task.dateEnd,
      priority: task.priority,
      aiConfidence: task.confidence,
      sourceType: 'DM',
      sourceChatId: BigInt(msg.chat.id),
      sourceMessageId: msg.message_id,
      sourceText: msg.text,
      wsProjectId: task.wsProjectId,
      wsAssigneeEmail: task.wsAssigneeEmail,
    },
  });

  void sendApprovalMessage(approval.id);

  // Auto-register unknown senders
  if (fromId) {
    await db.sharedUser
      .upsert({
        where: { telegramId: fromId },
        create: {
          telegramId: fromId,
          username: msg.from?.username,
          firstName: msg.from?.first_name,
        },
        update: {},
      })
      .catch(() => {});
  }
}
