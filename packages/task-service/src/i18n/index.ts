import { uk } from './uk';
import { en } from './en';
import type { Lang } from '@tg-team-assistant/shared';

const strings: Record<Lang, Record<string, string>> = { uk, en };

export function t(key: string, lang: Lang = 'uk'): string {
  return strings[lang]?.[key] ?? strings['en']?.[key] ?? key;
}
