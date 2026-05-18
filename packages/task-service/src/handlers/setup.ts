import { db } from '@tg-team-assistant/shared';
import type { Lang } from '@tg-team-assistant/shared';
import { config } from '../config';
import { getSettings, updateSettings } from '../settings';
import { getProjects, getMembers } from '../worksection';
import { restartScheduler } from '../scheduler';
import { sendMessage, deleteMessage, answerCallbackQuery } from '../telegram';
import { getAdminLang } from '../approval';
import { t } from '../i18n';

// ── Schedule time helpers ─────────────────────────────────────────────────────

/** Parse a daily cron expression ("M H * * *") → "HH:MM", or null if not a simple daily schedule. */
export function cronToTime(cronExpr: string): string | null {
  const parts = cronExpr.trim().split(/\s+/);
  if (parts.length !== 5) return null;
  const [min, hour, dom, mon, dow] = parts;
  if (dom !== '*' || mon !== '*' || dow !== '*') return null;
  if (!/^\d+$/.test(min) || !/^\d+$/.test(hour)) return null;
  const h = parseInt(hour, 10);
  const m = parseInt(min, 10);
  if (h > 23 || m > 59) return null;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** Parse "HH:MM" (or "H:MM") → cron expression "M H * * *", or null if invalid. */
function timeToCron(input: string): string | null {
  const match = input.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const h = parseInt(match[1], 10);
  const m = parseInt(match[2], 10);
  if (h > 23 || m > 59) return null;
  return `${m} ${h} * * *`;
}

// ── Pending manager-role selection (in-memory until Save) ─────────────────────
// adminId → Set of toggled WS roles
export const pendingManagerRoles = new Map<number, Set<string>>();

export async function sendManagerRolesMenu(chatId: bigint | number, lang: Lang): Promise<boolean> {
  const wsRoleRows = await db.taskWsUserCache.findMany({
    where: { wsRole: { not: null } },
    select: { wsRole: true },
    distinct: ['wsRole'],
    orderBy: { wsRole: 'asc' },
  });
  if (wsRoleRows.length === 0) return false;
  const wsRoles = wsRoleRows.map((r) => r.wsRole as string);
  const selected = pendingManagerRoles.get(Number(config.adminTelegramId)) ?? new Set<string>();
  await sendMessage(chatId, t('setup.mgrrole_choose', lang), {
    reply_markup: {
      keyboard: [
        ...wsRoles.map((role) => [{ text: `${selected.has(role) ? '✅' : '☐'} ${role}` }]),
        [
          { text: t('setup.mgrrole_btn_save', lang) },
          { text: t('setup.mgrrole_btn_cancel', lang) },
        ],
      ],
      resize_keyboard: true,
    },
  });
  return true;
}

// ── Pending setup state ───────────────────────────────────────────────────────

type SetupStep =
  | { step: 'ws_domain' }
  | { step: 'ws_key'; domain: string }
  | { step: 'ai_key'; provider: string }
  | { step: 'ai_model'; provider: string; apiKey: string }
  | { step: 'scan_cron' };

// adminChatId → current step
export const pendingSetup = new Map<number, SetupStep>();

// ── Worksection submenu ───────────────────────────────────────────────────────

export async function sendWsSubmenu(chatId: bigint | number, lang: Lang): Promise<void> {
  const settings = await getSettings();
  const statusLine = settings.wsDomain
    ? t('setup.ws_ok', lang, { domain: settings.wsDomain })
    : t('setup.ws_none', lang);
  await sendMessage(chatId, statusLine, {
    reply_markup: {
      keyboard: [
        [
          { text: t('setup.ws_btn_domain', lang) },
          { text: t('setup.ws_btn_key', lang) },
        ],
        [{ text: t('nav.btn_back', lang) }],
      ],
      resize_keyboard: true,
    },
  });
}

// ── AI submenu ────────────────────────────────────────────────────────────────

export async function sendAiSubmenu(chatId: bigint | number, lang: Lang): Promise<void> {
  const settings = await getSettings();
  const statusLine = t('setup.ai_status', lang, { provider: settings.aiProvider, model: settings.aiModel });
  await sendMessage(chatId, statusLine, {
    reply_markup: {
      keyboard: [
        [
          { text: t('setup.ai_btn_anthropic', lang) },
          { text: t('setup.ai_btn_openai', lang) },
        ],
        [{ text: t('nav.btn_back', lang) }],
      ],
      resize_keyboard: true,
    },
  });
}

// ── Cancel keyboard (shown during text-input prompts) ─────────────────────────

function cancelKeyboard(lang: Lang): Record<string, unknown> {
  return {
    keyboard: [[{ text: t('setup.btn_cancel_input', lang) }]],
    resize_keyboard: true,
  };
}

// ── /setup menu ───────────────────────────────────────────────────────────────

export async function sendSetupMenu(chatId: bigint | number, lang: Lang): Promise<void> {
  const settings = await getSettings();
  const wsLine = settings.wsDomain
    ? t('setup.ws_ok', lang, { domain: settings.wsDomain })
    : t('setup.ws_none', lang);
  const aiLine = t('setup.ai_status', lang, { provider: settings.aiProvider, model: settings.aiModel });
  const timeDisplay = cronToTime(settings.scanCronExpr) ?? settings.scanCronExpr;
  const scanLine = t('setup.scan_status', lang, { time: timeDisplay, tz: settings.timezone });
  const text = t('setup.title', lang, { lines: [wsLine, aiLine, scanLine].join('\n') });
  await sendMessage(chatId, text, {
    reply_markup: {
      keyboard: [
        [
          { text: t('setup.btn_ws', lang) },
          { text: t('setup.btn_ai', lang) },
        ],
        [
          { text: t('setup.btn_scan', lang) },
          { text: t('setup.btn_testws', lang) },
        ],
        [
          { text: t('setup.btn_manager_roles', lang) },
        ],
        [
          { text: t('nav.btn_menu', lang) },
        ],
      ],
      resize_keyboard: true,
    },
  });
}

// ── Callback dispatcher ───────────────────────────────────────────────────────

export async function handleSetupCallback(
  callbackQueryId: string | undefined,
  data: string,
): Promise<void> {
  const lang = await getAdminLang();
  const adminId = config.adminTelegramId;

  // task:setup:ws — open WS submenu
  if (data === 'task:setup:ws') {
    if (callbackQueryId) await answerCallbackQuery(callbackQueryId);
    await sendWsSubmenu(adminId, lang);
    return;
  }

  // task:setup:ws:domain — prompt for domain
  if (data === 'task:setup:ws:domain') {
    pendingSetup.set(Number(adminId), { step: 'ws_domain' });
    await sendMessage(adminId, t('setup.ws_ask_domain', lang), {
      reply_markup: cancelKeyboard(lang),
    });
    if (callbackQueryId) await answerCallbackQuery(callbackQueryId);
    return;
  }

  // task:setup:ws:key — prompt for API key (requires domain already saved)
  if (data === 'task:setup:ws:key') {
    const settings = await getSettings();
    if (!settings.wsDomain) {
      if (callbackQueryId) await answerCallbackQuery(callbackQueryId);
      await sendMessage(adminId, t('setup.ws_no_domain', lang));
      return;
    }
    pendingSetup.set(Number(adminId), { step: 'ws_key', domain: settings.wsDomain });
    await sendMessage(adminId, t('setup.ws_ask_key', lang, { domain: settings.wsDomain }, true), {
      reply_markup: cancelKeyboard(lang),
    });
    if (callbackQueryId) await answerCallbackQuery(callbackQueryId);
    return;
  }

  // task:setup:ai — open AI submenu
  if (data === 'task:setup:ai') {
    if (callbackQueryId) await answerCallbackQuery(callbackQueryId);
    await sendAiSubmenu(adminId, lang);
    return;
  }

  // task:setup:ai:{provider}
  if (data === 'task:setup:ai:anthropic' || data === 'task:setup:ai:openai') {
    const provider = data.split(':')[3];
    pendingSetup.set(Number(adminId), { step: 'ai_key', provider });
    await sendMessage(adminId, t('setup.ai_ask_key', lang, { provider }), {
      reply_markup: cancelKeyboard(lang),
    });
    if (callbackQueryId) await answerCallbackQuery(callbackQueryId);
    return;
  }

  // task:setup:scan — start time prompt
  if (data === 'task:setup:scan') {
    const settings = await getSettings();
    const timeDisplay = cronToTime(settings.scanCronExpr) ?? settings.scanCronExpr;
    pendingSetup.set(Number(adminId), { step: 'scan_cron' });
    await sendMessage(adminId, t('setup.scan_ask_time', lang, { time: timeDisplay, tz: settings.timezone }), {
      reply_markup: cancelKeyboard(lang),
    });
    if (callbackQueryId) await answerCallbackQuery(callbackQueryId);
    return;
  }

  // task:setup:mgrroles — open WS role selection with pending state
  if (data === 'task:setup:mgrroles') {
    const settings = await getSettings();
    pendingManagerRoles.set(Number(adminId), new Set(settings.wsManagerRoles));
    const sent = await sendManagerRolesMenu(adminId, lang);
    if (!sent) {
      pendingManagerRoles.delete(Number(adminId));
      if (callbackQueryId) await answerCallbackQuery(callbackQueryId, t('setup.mgrrole_no_roles', lang));
      else await sendMessage(adminId, t('setup.mgrrole_no_roles', lang));
    } else if (callbackQueryId) {
      await answerCallbackQuery(callbackQueryId);
    }
    return;
  }

  // task:setup:savemgrroles — commit pending selection to DB and return to setup menu
  if (data === 'task:setup:savemgrroles') {
    const adminKey = Number(adminId);
    const selected = pendingManagerRoles.get(adminKey) ?? new Set<string>();
    pendingManagerRoles.delete(adminKey);
    await updateSettings({ wsManagerRoles: [...selected] });
    if (callbackQueryId) await answerCallbackQuery(callbackQueryId, t('setup.mgrrole_saved', lang));
    else await sendMessage(adminId, t('setup.mgrrole_saved', lang));
    await sendSetupMenu(adminId, lang);
    return;
  }

  // task:setup:cancelmgrroles — discard pending selection and return to setup menu
  if (data === 'task:setup:cancelmgrroles') {
    pendingManagerRoles.delete(Number(adminId));
    if (callbackQueryId) await answerCallbackQuery(callbackQueryId, t('setup.mgrrole_cancelled', lang));
    else await sendMessage(adminId, t('setup.mgrrole_cancelled', lang));
    await sendSetupMenu(adminId, lang);
    return;
  }

  // task:setup:testws — test current WS connection
  if (data === 'task:setup:testws') {
    if (callbackQueryId) await answerCallbackQuery(callbackQueryId);
    try {
      const [projects, members] = await Promise.all([getProjects(), getMembers()]);
      await sendMessage(
        adminId,
        t('setup.testws_ok', lang, { projects: projects.length, users: members.length }),
      );
    } catch (err) {
      await sendMessage(
        adminId,
        t('setup.testws_fail', lang, { error: String(err) }, true),
      );
    }
    return;
  }
}

// ── Text input handler (called from message handler) ─────────────────────────

export async function applySetupInput(
  adminChatId: bigint,
  text: string,
  messageId: number,
): Promise<boolean> {
  const state = pendingSetup.get(Number(adminChatId));
  if (!state) return false;

  const lang = await getAdminLang();

  // ── Cancel (from cancel keyboard button) ──────────────────────────────────
  if (text === t('setup.btn_cancel_input', lang)) {
    const step = state.step;
    pendingSetup.delete(Number(adminChatId));
    if (step === 'ws_domain' || step === 'ws_key') {
      await sendWsSubmenu(adminChatId, lang);
    } else if (step === 'ai_key' || step === 'ai_model') {
      await sendAiSubmenu(adminChatId, lang);
    } else {
      await sendSetupMenu(adminChatId, lang);
    }
    return true;
  }

  // ── WS domain step ────────────────────────────────────────────────────────
  if (state.step === 'ws_domain') {
    const domain = text.trim().replace(/^https?:\/\//, '').replace(/\/$/, '');
    pendingSetup.delete(Number(adminChatId));
    await updateSettings({ wsDomain: domain });
    await sendMessage(adminChatId, t('setup.ws_domain_saved', lang, { domain }, true));
    await sendWsSubmenu(adminChatId, lang);
    return true;
  }

  // ── WS key step ──────────────────────────────────────────────────────────
  if (state.step === 'ws_key') {
    const apiKey = text.trim();
    await deleteMessage(adminChatId, messageId);
    pendingSetup.delete(Number(adminChatId));
    try {
      await updateSettings({ wsDomain: state.domain, wsAdminKey: apiKey });
      const [projects, members] = await Promise.all([getProjects(), getMembers()]);
      await sendMessage(
        adminChatId,
        t('setup.ws_saved', lang, { domain: state.domain, projects: projects.length, users: members.length }, true),
      );
    } catch (err) {
      await sendMessage(adminChatId, t('setup.ws_error', lang, { error: String(err) }, true));
    }
    await sendSetupMenu(adminChatId, lang);
    return true;
  }

  // ── AI key step ──────────────────────────────────────────────────────────
  if (state.step === 'ai_key') {
    const apiKey = text.trim();
    await deleteMessage(adminChatId, messageId);
    pendingSetup.set(Number(adminChatId), { step: 'ai_model', provider: state.provider, apiKey });
    await sendMessage(
      adminChatId,
      t('setup.ai_ask_model', lang, { provider: state.provider }),
      { reply_markup: cancelKeyboard(lang) },
    );
    return true;
  }

  // ── AI model step ────────────────────────────────────────────────────────
  if (state.step === 'ai_model') {
    const currentSettings = await getSettings();
    const defaultModel = state.provider === 'openai' ? config.openaiModel : config.claudeModel;
    const model = text.trim() === '/skip' ? (currentSettings.aiModel || defaultModel) : text.trim();
    pendingSetup.delete(Number(adminChatId));
    await updateSettings({ aiProvider: state.provider, aiApiKey: state.apiKey, aiModel: model });
    await sendMessage(adminChatId, t('setup.ai_saved', lang, { provider: state.provider, model }, true));
    await sendSetupMenu(adminChatId, lang);
    return true;
  }

  // ── Scan time step ───────────────────────────────────────────────────────
  if (state.step === 'scan_cron') {
    const cronExpr = timeToCron(text.trim());
    if (!cronExpr) {
      await sendMessage(adminChatId, t('setup.scan_invalid', lang));
      return true;
    }
    pendingSetup.delete(Number(adminChatId));
    const currentSettings = await getSettings();
    await updateSettings({ scanCronExpr: cronExpr });
    restartScheduler(cronExpr, currentSettings.timezone);
    const timeDisplay = cronToTime(cronExpr)!;
    await sendMessage(adminChatId, t('setup.scan_saved', lang, { time: timeDisplay, tz: currentSettings.timezone }, true));
    await sendSetupMenu(adminChatId, lang);
    return true;
  }

  return false;
}
