import { db } from '@tg-team-assistant/shared';
import type { TelegramUpdate } from '@tg-team-assistant/shared';
import { extractTask } from '../services/ai';
import { sendApprovalMessage } from '../services/approval';

type TgMessage = {
  message_id: number;
  chat: { id: number; title?: string };
  from?: { id: number; first_name?: string; username?: string };
  text?: string;
  entities?: Array<{ type: string; offset: number; length: number }>;
};

export async function handleMention(update: TelegramUpdate): Promise<void> {
  const msg = update.message as TgMessage | undefined;
  if (!msg?.text) return;

  const task = await extractTask(msg.text, `Group: ${msg.chat.title ?? 'unknown'}`);
  if (!task) return;

  // Look up linked WS project for this chat
  const chat = await db.sharedChat.findUnique({ where: { telegramChatId: BigInt(msg.chat.id) } });

  const approval = await db.taskApproval.create({
    data: {
      title: task.title,
      description: task.description,
      dateEnd: task.dateEnd,
      priority: task.priority,
      aiConfidence: task.confidence,
      sourceType: 'MENTION',
      sourceChatId: BigInt(msg.chat.id),
      sourceMessageId: msg.message_id,
      sourceText: msg.text,
      wsProjectId: task.wsProjectId ?? chat?.wsProjectId ?? undefined,
      wsProjectName: task.wsProjectId ? undefined : (chat?.wsProjectName ?? undefined),
      wsAssigneeEmail: task.wsAssigneeEmail,
    },
  });

  void sendApprovalMessage(approval.id);
}
