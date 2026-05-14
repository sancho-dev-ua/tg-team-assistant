import { uk } from './uk';
import { en } from './en';

type Lang = 'uk' | 'en';

const strings: Record<Lang, Record<string, string>> = { uk, en };

export function escapeHtml(s: string | number): string {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function t(
  key: string,
  lang: Lang = 'uk',
  vars: Record<string, string | number> = {},
  escapeVars = false,
): string {
  let str = strings[lang]?.[key] ?? strings['en']?.[key] ?? key;
  for (const [k, v] of Object.entries(vars)) {
    str = str.replaceAll(`{${k}}`, escapeVars ? escapeHtml(v) : String(v));
  }
  return str;
}
