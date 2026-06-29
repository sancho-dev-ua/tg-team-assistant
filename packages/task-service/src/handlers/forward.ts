import { db } from '@tg-team-assistant/shared';
import type { TelegramUpdate } from '@tg-team-assistant/shared';
import { extractTask } from '../services/ai';
import { sendApprovalMessage } from '../services/approval';
import { getCachedProjects } from '../services/worksection';

type TgMessage = {
  message_id: number;
  chat: { id: number };
  from?: { id: number; first_name?: string; username?: string };
  text?: string;
  forward_from?: { id: number; first_name?: string; username?: string };
  forward_from_chat?: { id: number; title?: string };
  forward_sender_name?: string;
};

export async function handleForward(update: TelegramUpdate): Promise<void> {
  const msg = update.message as TgMessage | undefined;
  if (!msg?.text) return;

  const senderName =
    msg.forward_from?.first_name ??
    msg.forward_from?.username ??
    msg.forward_sender_name ??
    msg.forward_from_chat?.title;

  const contextHint = senderName ? `Forwarded from: ${senderName}` : undefined;
  const task = await extractTask(msg.text, contextHint);
  if (!task) return;

  // Try to match project from cached projects by source chat title
  let wsProjectId: string | undefined = task.wsProjectId;
  let wsProjectName: string | undefined;
  if (!wsProjectId && msg.forward_from_chat?.title) {
    const projects = await getCachedProjects();
    const chatTitle = msg.forward_from_chat.title.toLowerCase();
    const match = projects.find((p) => p.name.toLowerCase().includes(chatTitle));
    if (match) {
      wsProjectId = match.id;
      wsProjectName = match.name;
    }
  }

  const approval = await db.taskApproval.create({
    data: {
      title: task.title,
      description: task.description,
      dateEnd: task.dateEnd,
      priority: task.priority,
      aiConfidence: task.confidence,
      sourceType: 'FORWARD',
      sourceChatId: BigInt(msg.chat.id),
      sourceMessageId: msg.message_id,
      sourceText: msg.text,
      wsProjectId,
      wsProjectName,
      wsAssigneeEmail: task.wsAssigneeEmail,
    },
  });

  void sendApprovalMessage(approval.id);
}
