export type Lang = 'uk' | 'en';

export type ServiceEvent = {
  update: TelegramUpdate;
};

// Minimal Telegram update shape — Grammy provides full types in each package
export type TelegramUpdate = {
  update_id: number;
  message?: Record<string, unknown>;
  callback_query?: Record<string, unknown>;
  my_chat_member?: Record<string, unknown>;
  [key: string]: unknown;
};
