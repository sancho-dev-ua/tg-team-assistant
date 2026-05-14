import type { Update } from 'grammy/types';
import { db } from '@tg-team-assistant/shared';
import { config } from '../config';
import { sendMessage } from '../telegram';
import { getAdminLang } from '../approval';
import { t } from '../i18n';

export async function handleChatMember(update: Update): Promise<void> {
  const event = update.my_chat_member;
  if (!event) return;

  const oldStatus = (event.old_chat_member as { status: string }).status;
  const newStatus = (event.new_chat_member as { status: string }).status;

  const botAdded =
    (oldStatus === 'left' || oldStatus === 'kicked') &&
    (newStatus === 'member' || newStatus === 'administrator');

  if (!botAdded) return;

  const chat = event.chat;
  const chatId = BigInt(chat.id);
  const chatTitle = (chat as { title?: string }).title ?? String(chat.id);

  await db.sharedChat.upsert({
    where: { telegramChatId: chatId },
    update: { title: chatTitle },
    create: { telegramChatId: chatId, title: chatTitle, type: chat.type, isObserved: false },
  });

  const lang = await getAdminLang();
  const observePrompt = t('chat.observe_prompt', lang);

  await sendMessage(
    config.adminTelegramId,
    t('chat.bot_added', lang, { title: chatTitle, observe_prompt: observePrompt }),
    {
      reply_markup: {
        inline_keyboard: [
          [
            { text: t('chat.btn_yes', lang), callback_data: `task:observe:${chat.id}:yes` },
            { text: t('chat.btn_no', lang), callback_data: `task:observe:${chat.id}:no` },
          ],
        ],
      },
    },
  );
}
