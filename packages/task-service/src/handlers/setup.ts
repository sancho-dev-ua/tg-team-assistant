import { db } from '@tg-team-assistant/shared';
import type { Lang } from '@tg-team-assistant/shared';
import { config } from '../config';
import { getSettings, updateSettings } from '../settings';
import { getProjects, getMembers } from '../worksection';
import { restartScheduler } from '../scheduler';
import { sendMessage, deleteMessage, answerCallbackQuery } from '../telegram';
import { getAdminLang } from '../approval';
import { t } from '../i18n';
import cron from 'node-cron';

// ── Pending setup state ───────────────────────────────────────────────────────

type SetupStep =
  | { step: 'ws_domain' }
  | { step: 'ws_key'; domain: string }
  | { step: 'ai_key'; provider: string }
  | { step: 'ai_model'; provider: string; apiKey: string }
  | { step: 'scan_cron' };

// adminChatId → current step
export const pendingSetup = new Map<number, SetupStep>();

// ── /setup menu ───────────────────────────────────────────────────────────────

export async function sendSetupMenu(chatId: bigint | number, lang: Lang): Promise<void> {
  const settings = await getSettings();

  const wsLine = settings.wsDomain
    ? t('setup.ws_ok', lang, { domain: settings.wsDomain })
    : t('setup.ws_none', lang);

  const aiLine = t('setup.ai_status', lang, {
    provider: settings.aiProvider,
    model: settings.aiModel,
  });

  const scanLine = t('setup.scan_status', lang, {
    cron: settings.scanCronExpr,
    tz: settings.timezone,
  });

  const text = t('setup.title', lang, { lines: [wsLine, aiLine, scanLine].join('\n') });

  await sendMessage(chatId, text, {
    reply_markup: {
      inline_keyboard: [
        [
          { text: t('setup.btn_ws', lang), callback_data: 'task:setup:ws' },
          { text: t('setup.btn_ai', lang), callback_data: 'task:setup:ai' },
        ],
        [
          { text: t('setup.btn_scan', lang), callback_data: 'task:setup:scan' },
          { text: t('setup.btn_testws', lang), callback_data: 'task:setup:testws' },
        ],
        [
          { text: t('setup.btn_manager_roles', lang), callback_data: 'task:setup:mgrroles' },
        ],
      ],
    },
  });
}

// ── Callback dispatcher ───────────────────────────────────────────────────────

export async function handleSetupCallback(callbackQueryId: string, data: string): Promise<void> {
  const lang = await getAdminLang();
  const adminId = config.adminTelegramId;

  // task:setup:ws — start WS domain prompt
  if (data === 'task:setup:ws') {
    pendingSetup.set(Number(adminId), { step: 'ws_domain' });
    await sendMessage(adminId, t('setup.ws_ask_domain', lang), {
      reply_markup: { force_reply: true, selective: true },
    });
    await answerCallbackQuery(callbackQueryId);
    return;
  }

  // task:setup:ai — show provider selection
  if (data === 'task:setup:ai') {
    await sendMessage(adminId, t('setup.ai_choose', lang), {
      reply_markup: {
        inline_keyboard: [
          [
            { text: t('setup.ai_btn_anthropic', lang), callback_data: 'task:setup:ai:anthropic' },
            { text: t('setup.ai_btn_openai', lang), callback_data: 'task:setup:ai:openai' },
          ],
        ],
      },
    });
    await answerCallbackQuery(callbackQueryId);
    return;
  }

  // task:setup:ai:{provider}
  if (data === 'task:setup:ai:anthropic' || data === 'task:setup:ai:openai') {
    const provider = data.split(':')[3];
    pendingSetup.set(Number(adminId), { step: 'ai_key', provider });
    await sendMessage(adminId, t('setup.ai_ask_key', lang, { provider }), {
      reply_markup: { force_reply: true, selective: true },
    });
    await answerCallbackQuery(callbackQueryId);
    return;
  }

  // task:setup:scan — start cron prompt
  if (data === 'task:setup:scan') {
    const settings = await getSettings();
    pendingSetup.set(Number(adminId), { step: 'scan_cron' });
    await sendMessage(adminId, t('setup.scan_ask_cron', lang, { cron: settings.scanCronExpr }), {
      reply_markup: { force_reply: true, selective: true },
    });
    await answerCallbackQuery(callbackQueryId);
    return;
  }

  // task:setup:mgrroles — show WS roles for manager assignment
  if (data === 'task:setup:mgrroles') {
    const wsRoles = await db.taskWsUserCache.findMany({
      where: { wsRole: { not: null } },
      select: { wsRole: true },
      distinct: ['wsRole'],
      orderBy: { wsRole: 'asc' },
    });
    if (wsRoles.length === 0) {
      await answerCallbackQuery(callbackQueryId, t('setup.mgrrole_no_roles', lang));
      return;
    }
    const settings = await getSettings();
    const currentRoles = new Set(settings.wsManagerRoles);
    const keyboard = wsRoles.map((r) => {
      const role = r.wsRole as string;
      return [{ text: `${currentRoles.has(role) ? '✅' : '☐'} ${role}`, callback_data: `task:setup:togglemgrrole:${role}` }];
    });
    await sendMessage(adminId, t('setup.mgrrole_choose', lang), {
      reply_markup: { inline_keyboard: keyboard },
    });
    await answerCallbackQuery(callbackQueryId);
    return;
  }

  // task:setup:testws — test current WS connection
  if (data === 'task:setup:testws') {
    await answerCallbackQuery(callbackQueryId);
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

  // ── WS domain step ────────────────────────────────────────────────────────
  if (state.step === 'ws_domain') {
    const domain = text.trim().replace(/^https?:\/\//, '').replace(/\/$/, '');
    pendingSetup.set(Number(adminChatId), { step: 'ws_key', domain });
    try {
      await sendMessage(adminChatId, t('setup.ws_ask_key', lang, { domain }, true), {
        reply_markup: { force_reply: true, selective: true },
      });
    } catch {
      pendingSetup.delete(Number(adminChatId));
    }
    return true;
  }

  // ── WS key step ──────────────────────────────────────────────────────────
  if (state.step === 'ws_key') {
    const apiKey = text.trim();
    // Delete the message containing the key for security
    await deleteMessage(adminChatId, messageId);
    pendingSetup.delete(Number(adminChatId));

    try {
      await updateSettings({ wsDomain: state.domain, wsAdminKey: apiKey });
      const [projects, members] = await Promise.all([getProjects(), getMembers()]);
      await sendMessage(
        adminChatId,
        t('setup.ws_saved', lang, {
          domain: state.domain,
          projects: projects.length,
          users: members.length,
        }, true),
      );
    } catch (err) {
      await sendMessage(adminChatId, t('setup.ws_error', lang, { error: String(err) }, true));
    }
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
      { reply_markup: { force_reply: true, selective: true } },
    );
    return true;
  }

  // ── AI model step ────────────────────────────────────────────────────────
  if (state.step === 'ai_model') {
    const currentSettings = await getSettings();
    const defaultModel =
      state.provider === 'openai' ? config.openaiModel : config.claudeModel;
    const model = text.trim() === '/skip' ? (currentSettings.aiModel || defaultModel) : text.trim();

    pendingSetup.delete(Number(adminChatId));

    await updateSettings({ aiProvider: state.provider, aiApiKey: state.apiKey, aiModel: model });
    await sendMessage(
      adminChatId,
      t('setup.ai_saved', lang, { provider: state.provider, model }, true),
    );
    return true;
  }

  // ── Scan cron step ───────────────────────────────────────────────────────
  if (state.step === 'scan_cron') {
    if (text.trim() === '/skip') {
      pendingSetup.delete(Number(adminChatId));
      await sendSetupMenu(adminChatId, lang);
      return true;
    }

    const cronExpr = text.trim();
    if (!cron.validate(cronExpr)) {
      await sendMessage(adminChatId, t('setup.scan_invalid', lang));
      // Keep pending — let admin retry
      return true;
    }

    pendingSetup.delete(Number(adminChatId));
    const currentSettings = await getSettings();
    await updateSettings({ scanCronExpr: cronExpr });
    restartScheduler(cronExpr, currentSettings.timezone);
    await sendMessage(adminChatId, t('setup.scan_saved', lang, { cron: cronExpr }, true));
    return true;
  }

  return false;
}
