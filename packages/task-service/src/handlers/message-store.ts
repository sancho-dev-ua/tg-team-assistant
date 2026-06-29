import { db } from '@tg-team-assistant/shared';
import type { TelegramUpdate } from '@tg-team-assistant/shared';

type TgMessage = {
  message_id: number;
  chat: { id: number };
  from?: { id: number; first_name?: string; username?: string };
  text?: string;
  date?: number;
};

export async function storeMessage(update: TelegramUpdate): Promise<void> {
  const msg = update.message as TgMessage | undefined;
  if (!msg?.text || !msg.chat?.id) return;

  await db.taskIncomingMessage
    .upsert({
      where: { chatId_messageId: { chatId: BigInt(msg.chat.id), messageId: msg.message_id } },
      create: {
        chatId: BigInt(msg.chat.id),
        messageId: msg.message_id,
        fromId: msg.from?.id ? BigInt(msg.from.id) : undefined,
        fromName: msg.from?.first_name ?? msg.from?.username,
        text: msg.text,
      },
      update: {},
    })
    .catch(() => {
      // ignore duplicate
    });
}
