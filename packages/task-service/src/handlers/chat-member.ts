import { db } from '@tg-team-assistant/shared';
import type { TelegramUpdate } from '@tg-team-assistant/shared';
import { sendMessage } from '../services/approval';
import { config } from '../config';

type TgChatMember = {
  chat: { id: number; title?: string; type: string };
  new_chat_member: { status: string; user: { id: number } };
};

export async function handleChatMember(update: TelegramUpdate): Promise<void> {
  const ev = update.my_chat_member as TgChatMember | undefined;
  if (!ev) return;

  const { chat, new_chat_member } = ev;
  const isBotJoining =
    new_chat_member.user.id === Number(config.adminTelegramId) ||
    new_chat_member.status === 'member';

  if (!isBotJoining) return;

  // Upsert the chat record
  await db.sharedChat.upsert({
    where: { telegramChatId: BigInt(chat.id) },
    create: {
      telegramChatId: BigInt(chat.id),
      title: chat.title,
      type: chat.type,
      isObserved: false,
    },
    update: { title: chat.title },
  });

  // Notify admin
  const msg =
    `Бот доданий до чату *${chat.title ?? chat.id}*.\n` +
    `Спостерігати за цим чатом для пошуку завдань? ` +
    `Відповідайте /observe_${Math.abs(chat.id)} або /skip_${Math.abs(chat.id)}`;

  await sendMessage(config.adminTelegramId, msg);
}
