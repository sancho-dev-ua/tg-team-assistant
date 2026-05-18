import type { Lang } from '@tg-team-assistant/shared';
import { t } from '../i18n';

export type EditCtx = { messageId: number; chatId: bigint | number };

export function navRow(lang: Lang) {
  return [
    { text: t('nav.btn_back', lang), callback_data: 'menu:home' },
    { text: t('nav.btn_menu', lang), callback_data: 'menu:home' },
  ];
}

export function navKeyboard(lang: Lang) {
  return { inline_keyboard: [navRow(lang)] };
}

/** Reply Keyboard with a single "back to main menu" button. */
export function backReplyKeyboard(lang: Lang): Record<string, unknown> {
  return {
    keyboard: [[{ text: t('nav.btn_menu', lang) }]],
    resize_keyboard: true,
  };
}
