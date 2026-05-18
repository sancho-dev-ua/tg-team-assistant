import { config } from './config';

const BASE = `https://api.telegram.org/bot${config.telegramToken}`;

async function call(method: string, body: Record<string, unknown>): Promise<unknown> {
  const res = await fetch(`${BASE}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = (await res.json()) as { ok: boolean; result: unknown; description?: string };
  if (!data.ok) throw new Error(`Telegram ${method} failed: ${data.description ?? JSON.stringify(data)}`);
  return data.result;
}

export function sendMessage(
  chatId: bigint | number,
  text: string,
  extra: Record<string, unknown> = {},
): Promise<{ message_id: number }> {
  return call('sendMessage', {
    chat_id: Number(chatId),
    text,
    parse_mode: 'HTML',
    ...extra,
  }) as Promise<{ message_id: number }>;
}

export function editMessageText(
  chatId: bigint | number,
  messageId: number,
  text: string,
  extra: Record<string, unknown> = {},
): Promise<unknown> {
  return call('editMessageText', {
    chat_id: Number(chatId),
    message_id: messageId,
    text,
    parse_mode: 'HTML',
    ...extra,
  });
}

export function editMessageReplyMarkup(
  chatId: bigint | number,
  messageId: number,
  replyMarkup: Record<string, unknown>,
): Promise<unknown> {
  return call('editMessageReplyMarkup', {
    chat_id: Number(chatId),
    message_id: messageId,
    reply_markup: replyMarkup,
  });
}

export function answerCallbackQuery(callbackQueryId: string, text?: string): Promise<unknown> {
  return call('answerCallbackQuery', {
    callback_query_id: callbackQueryId,
    ...(text ? { text } : {}),
  });
}

export function getMe(): Promise<{ id: number; username: string; first_name: string }> {
  return call('getMe', {}) as Promise<{ id: number; username: string; first_name: string }>;
}

export async function deleteMessage(chatId: bigint | number, messageId: number): Promise<void> {
  await call('deleteMessage', { chat_id: Number(chatId), message_id: messageId }).catch(() => undefined);
}

export async function setMyCommands(
  commands: { command: string; description: string }[],
  scope: Record<string, unknown> = { type: 'default' },
): Promise<void> {
  await call('setMyCommands', { commands, scope });
}

export function sendPhoto(
  chatId: bigint | number,
  photo: string,
  extra: Record<string, unknown> = {},
): Promise<{ message_id: number }> {
  return call('sendPhoto', {
    chat_id: Number(chatId),
    photo,
    parse_mode: 'HTML',
    ...extra,
  }) as Promise<{ message_id: number }>;
}

export function setChatMenuButton(
  chatId?: number | bigint,
  menuButton: Record<string, unknown> = { type: 'commands' },
): Promise<unknown> {
  return call('setChatMenuButton', {
    ...(chatId !== undefined ? { chat_id: Number(chatId) } : {}),
    menu_button: menuButton,
  });
}
