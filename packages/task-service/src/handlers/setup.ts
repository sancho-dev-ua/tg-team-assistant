import { db } from '@tg-team-assistant/shared';
import type { Lang } from '@tg-team-assistant/shared';
import { config } from '../config';
import { getSettings, updateSettings } from '../settings';
import { getProjects, getMembers, getGroups } from '../worksection';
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

// ── Pending approver selection (in-memory until Save) ─────────────────────────

interface ApproverPendingState {
  step: 'teams' | 'members';
  currentGroupId?: string;
  totalTeams: number;
  selected: Map<string, Set<string>>;           // wsGroupId → Set<wsUserId>
  groups: Array<{ id: number; title: string }>;
  membersByGroup: Map<string, Array<{ id: number; name: string }>>;
}

type ApproverLabelEntry =
  | { type: 'team'; wsGroupId: string }
  | { type: 'member'; wsGroupId: string; wsUserId: string }
  | { type: 'back' };

export const pendingApprovers = new Map<number, ApproverPendingState>();
export const pendingApproverLabels = new Map<number, Map<string, ApproverLabelEntry>>();

export async function sendApproversTeamsMenu(chatId: bigint | number, lang: Lang): Promise<void> {
  const adminKey = Number(config.adminTelegramId);
  const state = pendingApprovers.get(adminKey)!;
  const labels = new Map<string, ApproverLabelEntry>();
  const rows: { text: string }[][] = [];

  for (const grp of state.groups) {
    const groupIdStr = String(grp.id);
    const count = state.selected.get(groupIdStr)?.size ?? 0;
    const label = count > 0 ? `${grp.title} (${count})` : grp.title;
    labels.set(label, { type: 'team', wsGroupId: groupIdStr });
    rows.push([{ text: label }]);
  }
  labels.set(t('nav.btn_back', lang), { type: 'back' });
  rows.push([{ text: t('nav.btn_back', lang) }]);

  state.step = 'teams';
  state.currentGroupId = undefined;
  pendingApproverLabels.set(adminKey, labels);

  let text = t('setup.approvers_title', lang);
  if (config.managerPresets.length > 0) text += '\n\n' + t('setup.approvers_env_note', lang);
  await sendMessage(chatId, text, { reply_markup: { keyboard: rows, resize_keyboard: true } });
}

export async function sendApproversMembersMenu(chatId: bigint | number, groupId: string, lang: Lang): Promise<void> {
  const adminKey = Number(config.adminTelegramId);
  const state = pendingApprovers.get(adminKey)!;
  const labels = new Map<string, ApproverLabelEntry>();
  const rows: { text: string }[][] = [];

  const members = state.membersByGroup.get(groupId) ?? [];
  const groupSelected = state.selected.get(groupId) ?? new Set<string>();

  for (const m of members) {
    const wsUserId = String(m.id);
    const isSelected = groupSelected.has(wsUserId);
    const label = `${isSelected ? '✅' : '☐'} ${m.name}`;
    labels.set(label, { type: 'member', wsGroupId: groupId, wsUserId });
    rows.push([{ text: label }]);
  }

  labels.set(t('nav.btn_back', lang), { type: 'back' });
  rows.push([
    { text: t('setup.approvers_save', lang) },
    { text: t('nav.btn_back', lang) },
  ]);

  state.step = 'members';
  state.currentGroupId = groupId;
  pendingApproverLabels.set(adminKey, labels);

  const grp = state.groups.find((g) => String(g.id) === groupId);
  const text = grp
    ? t('setup.approvers_team_section', lang, { team: grp.title })
    : t('setup.approvers_title', lang);
  await sendMessage(chatId, text, { reply_markup: { keyboard: rows, resize_keyboard: true } });
}

// ── Pending setup state ───────────────────────────────────────────────────────

type SetupStep =
  | { step: 'ws_domain'; pendingInput?: string }
  | { step: 'ws_key'; domain: string; pendingInput?: string }
  | { step: 'ai_key'; provider: string; pendingInput?: string }
  | { step: 'ai_model'; provider: string; apiKey: string; pendingInput?: string }
  | { step: 'scan_cron'; pendingInput?: string };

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

// ── Input keyboard (shown during text-input prompts) ──────────────────────────

function inputKeyboard(lang: Lang): Record<string, unknown> {
  return {
    keyboard: [[
      { text: t('setup.btn_save_input', lang) },
      { text: t('setup.btn_cancel_input', lang) },
    ]],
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
          { text: t('setup.btn_approvers', lang) },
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
      reply_markup: inputKeyboard(lang),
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
      reply_markup: inputKeyboard(lang),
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
      reply_markup: inputKeyboard(lang),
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
      reply_markup: inputKeyboard(lang),
    });
    if (callbackQueryId) await answerCallbackQuery(callbackQueryId);
    return;
  }

  // task:setup:approvers — open per-team approver selection
  if (data === 'task:setup:approvers') {
    if (callbackQueryId) await answerCallbackQuery(callbackQueryId);
    const settings = await getSettings();
    if (!settings.wsDomain) {
      await sendMessage(adminId, t('setup.approvers_no_ws', lang));
      return;
    }
    try {
      const [groups, members] = await Promise.all([getGroups(), getMembers()]);

      const groupTitleToId = new Map(groups.map((g) => [g.title.toLowerCase(), g.id]));
      const membersByGroup = new Map<string, Array<{ id: number; name: string }>>();
      for (const g of groups) membersByGroup.set(String(g.id), []);
      for (const m of members) {
        const gId = m.group ? groupTitleToId.get(m.group.toLowerCase()) : undefined;
        if (gId != null) {
          const list = membersByGroup.get(String(gId)) ?? [];
          list.push({ id: m.id, name: m.name });
          membersByGroup.set(String(gId), list);
        }
      }

      const dbApprovers = await db.teamApprover.findMany();
      const selected = new Map<string, Set<string>>();
      for (const a of dbApprovers) {
        const set = selected.get(a.wsGroupId) ?? new Set<string>();
        set.add(a.wsUserId);
        selected.set(a.wsGroupId, set);
      }

      const nonEmptyGroups = groups.filter((g) => (membersByGroup.get(String(g.id)) ?? []).length > 0);

      const adminKey = Number(adminId);
      pendingApprovers.set(adminKey, {
        step: 'teams',
        totalTeams: nonEmptyGroups.length,
        selected,
        groups: nonEmptyGroups.map((g) => ({ id: g.id, title: g.title })),
        membersByGroup,
      });

      if (groups.length === 1) {
        await sendApproversMembersMenu(adminId, String(groups[0].id), lang);
      } else {
        await sendApproversTeamsMenu(adminId, lang);
      }
    } catch (err) {
      await sendMessage(adminId, t('setup.approvers_fetch_error', lang, { error: String(err) }, true));
    }
    return;
  }

  // task:setup:saveapprovers — commit pending selection to DB
  if (data === 'task:setup:saveapprovers') {
    const adminKey = Number(adminId);
    const pending = pendingApprovers.get(adminKey);
    pendingApprovers.delete(adminKey);
    pendingApproverLabels.delete(adminKey);
    if (pending) {
      await db.teamApprover.deleteMany();
      const creates: { wsGroupId: string; wsUserId: string }[] = [];
      for (const [wsGroupId, wsUserIds] of pending.selected) {
        for (const wsUserId of wsUserIds) creates.push({ wsGroupId, wsUserId });
      }
      if (creates.length > 0) await db.teamApprover.createMany({ data: creates });
    }
    if (callbackQueryId) await answerCallbackQuery(callbackQueryId, t('setup.approvers_saved', lang));
    else await sendMessage(adminId, t('setup.approvers_saved', lang));
    await sendSetupMenu(adminId, lang);
    return;
  }

  // task:setup:cancelapprovers — discard pending selection
  if (data === 'task:setup:cancelapprovers') {
    pendingApprovers.delete(Number(adminId));
    pendingApproverLabels.delete(Number(adminId));
    if (callbackQueryId) await answerCallbackQuery(callbackQueryId, t('setup.approvers_cancelled', lang));
    else await sendMessage(adminId, t('setup.approvers_cancelled', lang));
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

  // ── Save (commit staged input) ────────────────────────────────────────────
  if (text === t('setup.btn_save_input', lang)) {
    if (state.step === 'ws_domain') {
      const domain = state.pendingInput;
      pendingSetup.delete(Number(adminChatId));
      if (domain) {
        await updateSettings({ wsDomain: domain });
        await sendMessage(adminChatId, t('setup.ws_domain_saved', lang, { domain }, true));
      }
      await sendWsSubmenu(adminChatId, lang);
    } else if (state.step === 'ws_key') {
      const { domain, pendingInput: apiKey } = state;
      pendingSetup.delete(Number(adminChatId));
      if (apiKey) {
        try {
          await updateSettings({ wsDomain: domain, wsAdminKey: apiKey });
          const [projects, members] = await Promise.all([getProjects(), getMembers()]);
          await sendMessage(
            adminChatId,
            t('setup.ws_saved', lang, { domain, projects: projects.length, users: members.length }, true),
          );
        } catch (err) {
          await sendMessage(adminChatId, t('setup.ws_error', lang, { error: String(err) }, true));
        }
      }
      await sendSetupMenu(adminChatId, lang);
    } else if (state.step === 'ai_key') {
      const { provider, pendingInput: apiKey } = state;
      if (apiKey) {
        pendingSetup.set(Number(adminChatId), { step: 'ai_model', provider, apiKey });
        await sendMessage(adminChatId, t('setup.ai_ask_model', lang, { provider }), {
          reply_markup: inputKeyboard(lang),
        });
      } else {
        pendingSetup.delete(Number(adminChatId));
        await sendAiSubmenu(adminChatId, lang);
      }
    } else if (state.step === 'ai_model') {
      const { provider, apiKey } = state;
      const currentSettings = await getSettings();
      const defaultModel = provider === 'openai' ? config.openaiModel : config.claudeModel;
      const model = state.pendingInput ?? currentSettings.aiModel ?? defaultModel;
      pendingSetup.delete(Number(adminChatId));
      await updateSettings({ aiProvider: provider, aiApiKey: apiKey, aiModel: model });
      await sendMessage(adminChatId, t('setup.ai_saved', lang, { provider, model }, true));
      await sendSetupMenu(adminChatId, lang);
    } else {
      // scan_cron
      const pendingTime = state.pendingInput;
      pendingSetup.delete(Number(adminChatId));
      if (pendingTime) {
        const cronExpr = timeToCron(pendingTime);
        if (cronExpr) {
          const currentSettings = await getSettings();
          await updateSettings({ scanCronExpr: cronExpr });
          restartScheduler(cronExpr, currentSettings.timezone);
          const timeDisplay = cronToTime(cronExpr)!;
          await sendMessage(adminChatId, t('setup.scan_saved', lang, { time: timeDisplay, tz: currentSettings.timezone }, true));
        } else {
          pendingSetup.set(Number(adminChatId), { step: 'scan_cron' });
          await sendMessage(adminChatId, t('setup.scan_invalid', lang));
          return true;
        }
      }
      await sendSetupMenu(adminChatId, lang);
    }
    return true;
  }

  // ── Cancel (discard staged input, go back) ────────────────────────────────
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

  // ── Stage typed input ─────────────────────────────────────────────────────

  if (state.step === 'ws_domain') {
    const domain = text.trim().replace(/^https?:\/\//, '').replace(/\/$/, '');
    pendingSetup.set(Number(adminChatId), { step: 'ws_domain', pendingInput: domain });
    return true;
  }

  if (state.step === 'ws_key') {
    await deleteMessage(adminChatId, messageId);
    pendingSetup.set(Number(adminChatId), { step: 'ws_key', domain: state.domain, pendingInput: text.trim() });
    await sendMessage(adminChatId, t('setup.input_staged', lang), { reply_markup: inputKeyboard(lang) });
    return true;
  }

  if (state.step === 'ai_key') {
    await deleteMessage(adminChatId, messageId);
    pendingSetup.set(Number(adminChatId), { step: 'ai_key', provider: state.provider, pendingInput: text.trim() });
    await sendMessage(adminChatId, t('setup.input_staged', lang), { reply_markup: inputKeyboard(lang) });
    return true;
  }

  if (state.step === 'ai_model') {
    pendingSetup.set(Number(adminChatId), { step: 'ai_model', provider: state.provider, apiKey: state.apiKey, pendingInput: text.trim() });
    return true;
  }

  if (state.step === 'scan_cron') {
    const cronExpr = timeToCron(text.trim());
    if (!cronExpr) {
      await sendMessage(adminChatId, t('setup.scan_invalid', lang));
      return true;
    }
    pendingSetup.set(Number(adminChatId), { step: 'scan_cron', pendingInput: text.trim() });
    return true;
  }

  return false;
}
