import type { Update, Message } from 'grammy/types';
import { db } from '@tg-team-assistant/shared';
import type { Lang } from '@tg-team-assistant/shared';
import { config } from '../config';
import { sendMessage, sendPhoto, editMessageText } from '../telegram';
import { extractTask } from '../ai';
import { sendVerificationCard, sendApprovalCard, buildCardText, buildVerificationText, buildVerificationKeyboard, performApprove, performReject, performPickProject, performPickAssignee, pendingFieldEdits, buildEditSubmenuKeyboard, applyFieldEdit, taskViewContext, buildTaskActionsReplyKeyboard, pendingProjectPick, pendingAssigneePick, performSetProject, performSetAssignee } from '../approval';
import { sendSetupMenu, sendWsSubmenu, sendAiSubmenu, sendApproversTeamsMenu, sendApproversMembersMenu, handleSetupCallback, applySetupInput, pendingSetup, pendingApprovers, pendingApproverLabels } from './setup';
import { handleTeam, handleTasks, handleChats, handlePending, handleSync, teamMemberLabels } from './admin';
import { computeRoleFromWs } from './admin';
import { handleMyTasks, handleMemberTasks } from './tasks';

import { t } from '../i18n';

// Set at startup via setBotInfo()
export let botUsername = '';
export let botId = 0;
export function setBotInfo(username: string, id: number): void {
  botUsername = username;
  botId = id;
}

// ── User registration ─────────────────────────────────────────────────────────

async function upsertUser(from: NonNullable<Message['from']>) {
  const telegramId = BigInt(from.id);
  const isHardcodedAdmin = telegramId === config.adminTelegramId;

  // Hardcoded admin always gets ADMIN role, silently
  if (isHardcodedAdmin) {
    const user = await db.sharedUser.upsert({
      where: { telegramId },
      update: { username: from.username, firstName: from.first_name, role: 'ADMIN' },
      create: { telegramId, username: from.username, firstName: from.first_name, role: 'ADMIN' },
    });
    return { user, roleJustAssigned: false };
  }

  const existing = await db.sharedUser.findUnique({ where: { telegramId } });

  // Already has a meaningful role — just refresh contact info
  if (existing && existing.role !== 'UNASSIGNED') {
    const user = await db.sharedUser.update({
      where: { id: existing.id },
      data: { username: from.username, firstName: from.first_name },
    });
    return { user, roleJustAssigned: false };
  }

  // New user or still UNASSIGNED — try to assign from WS cache
  const role = await computeRoleFromWs(from.username);
  const roleJustAssigned = role !== 'UNASSIGNED';

  const user = await db.sharedUser.upsert({
    where: { telegramId },
    update: { username: from.username, firstName: from.first_name, role },
    create: { telegramId, username: from.username, firstName: from.first_name, role },
  });

  return { user, roleJustAssigned };
}

// ── Role helpers ──────────────────────────────────────────────────────────────

function isManagerLevel(role: string, isAdmin: boolean): boolean {
  return isAdmin || role === 'ADMIN' || role === 'MANAGER';
}

async function sendRoleNotification(chatId: number | bigint, role: string, lang: Lang): Promise<void> {
  const key =
    role === 'MANAGER' ? 'user.role_promoted_manager' :
    role === 'CLIENT_MEMBER' ? 'user.role_assigned_client' :
    'user.role_assigned_team';
  await sendMessage(chatId, t(key, lang)).catch(() => undefined);
}

// ── Reply keyboard button → action map (built at module load) ─────────────────

const MENU_BTN_MAP: Record<string, string> = {};
for (const lang of ['uk', 'en'] as const) {
  MENU_BTN_MAP[t('menu.btn_tasks', lang)] = 'tasks';
  MENU_BTN_MAP[t('menu.btn_team', lang)] = 'team';
  MENU_BTN_MAP[t('menu.btn_chats', lang)] = 'chats';
  MENU_BTN_MAP[t('menu.btn_pending', lang)] = 'pending';
  MENU_BTN_MAP[t('menu.btn_sync', lang)] = 'sync';
  MENU_BTN_MAP[t('menu.btn_setup', lang)] = 'setup';
  MENU_BTN_MAP[t('nav.btn_menu', lang)] = 'home';
  MENU_BTN_MAP[t('nav.btn_back', lang)] = 'setup';
  MENU_BTN_MAP[t('approval.btn_approve', lang)] = 'task:approve';
  MENU_BTN_MAP[t('approval.btn_edit', lang)] = 'task:edit';
  MENU_BTN_MAP[t('approval.btn_reject', lang)] = 'task:reject';
  MENU_BTN_MAP[t('approval.btn_select_project', lang)] = 'task:pickproject';
  MENU_BTN_MAP[t('approval.btn_change_project', lang)] = 'task:pickproject';
  MENU_BTN_MAP[t('approval.btn_select_assignee', lang)] = 'task:pickassignee';
  MENU_BTN_MAP[t('approval.btn_change_assignee', lang)] = 'task:pickassignee';
  MENU_BTN_MAP[t('setup.btn_ws', lang)] = 'setup:ws';
  MENU_BTN_MAP[t('setup.btn_ai', lang)] = 'setup:ai';
  MENU_BTN_MAP[t('setup.btn_scan', lang)] = 'setup:scan';
  MENU_BTN_MAP[t('setup.btn_testws', lang)] = 'setup:testws';
  MENU_BTN_MAP[t('setup.btn_approvers', lang)] = 'setup:approvers';
  MENU_BTN_MAP[t('menu.btn_my_tasks', lang)] = 'my_tasks';
  MENU_BTN_MAP[t('setup.approvers_save', lang)] = 'setup:saveapprovers';
  MENU_BTN_MAP[t('setup.approvers_cancel', lang)] = 'setup:cancelapprovers';
  MENU_BTN_MAP[t('setup.ws_btn_domain', lang)] = 'setup:ws:domain';
  MENU_BTN_MAP[t('setup.ws_btn_key', lang)] = 'setup:ws:key';
  MENU_BTN_MAP[t('setup.ai_btn_anthropic', lang)] = 'setup:ai:anthropic';
  MENU_BTN_MAP[t('setup.ai_btn_openai', lang)] = 'setup:ai:openai';
}


// ── Reply keyboard (persistent panel below text input) ────────────────────────

export async function sendReplyKeyboard(
  chatId: bigint | number,
  role: string,
  isAdmin: boolean,
  lang: Lang,
): Promise<void> {
  if (role === 'UNASSIGNED') return;

  const rows: { text: string }[][] = [];

  if (isManagerLevel(role, isAdmin)) {
    rows.push([
      { text: t('menu.btn_tasks', lang) },
      { text: t('menu.btn_team', lang) },
      { text: t('menu.btn_chats', lang) },
    ]);
    rows.push([
      { text: t('menu.btn_pending', lang) },
      { text: t('menu.btn_sync', lang) },
      ...(isAdmin ? [{ text: t('menu.btn_setup', lang) }] : []),
    ]);
  }

  rows.push([{ text: t('menu.btn_my_tasks', lang) }]);

  await sendMessage(chatId, t('menu.title', lang), {
    reply_markup: { keyboard: rows, resize_keyboard: true, persistent: true },
  });
}

// ── Welcome card (logo + help text, no keyboard) ──────────────────────────────

export async function sendMenuCard(
  chatId: bigint | number,
  role: string,
  isAdmin: boolean,
  lang: Lang,
): Promise<void> {
  const mgr = isManagerLevel(role, isAdmin);
  const caption = `${t(mgr ? 'start.welcome' : 'start.welcome_member', lang)}\n\n${t(mgr ? 'start.help' : 'start.help_member', lang)}`;

  if (config.logoUrl) {
    await sendPhoto(chatId, config.logoUrl, { caption });
  } else {
    await sendMessage(chatId, caption);
  }
}

// ── Notify managers about an unassigned user ──────────────────────────────────

async function notifyManagerAboutUnassignedUser(from: NonNullable<Message['from']>): Promise<void> {
  const managers = await db.sharedUser.findMany({
    where: { role: { in: ['ADMIN', 'MANAGER'] } },
    select: { telegramId: true },
  });
  const mention = from.username ? `@${from.username} ` : '';
  const text = t('user.unassigned_manager', 'uk', { mention, name: from.first_name });
  const recipientIds = new Set<bigint>([config.adminTelegramId, ...managers.map((m) => m.telegramId)]);
  for (const id of recipientIds) {
    await sendMessage(id, text).catch(() => undefined);
  }
}

// ── Forward source name ───────────────────────────────────────────────────────

function forwardSourceName(msg: Message): string | undefined {
  const origin = (msg as unknown as Record<string, unknown>).forward_origin as
    | Record<string, unknown>
    | undefined;
  if (!origin) return undefined;
  switch (origin.type) {
    case 'user': {
      const u = origin.sender_user as { first_name: string; last_name?: string };
      return u.last_name ? `${u.first_name} ${u.last_name}` : u.first_name;
    }
    case 'hidden_user':
      return origin.sender_user_name as string;
    case 'chat':
      return (origin.sender_chat as { title: string }).title;
    case 'channel':
      return (origin.chat as { title: string }).title;
    default:
      return (msg as unknown as Record<string, unknown>).forward_sender_name as string | undefined;
  }
}

// ── Main dispatcher ───────────────────────────────────────────────────────────

export async function handleMessage(update: Update): Promise<void> {
  const msg = update.message;
  if (!msg) return;
  const text = msg.text || (msg as unknown as Record<string, unknown>).caption as string | undefined;
  if (!text) return;
  const from = msg.from;
  if (!from) return;

  const isPrivate = msg.chat.type === 'private';
  const fromId = BigInt(from.id);
  const isAdmin = fromId === config.adminTelegramId;

  // ── /start ────────────────────────────────────────────────────────────────
  if (text.startsWith('/start')) {
    const { user, roleJustAssigned } = await upsertUser(from);
    const lang = user.language as Lang;

    if (roleJustAssigned) {
      await sendRoleNotification(msg.chat.id, user.role, lang);
    }

    if (user.role === 'UNASSIGNED') {
      await sendMessage(msg.chat.id, t('start.welcome_pending', lang));
      await notifyManagerAboutUnassignedUser(from);
      return;
    }

    await sendMenuCard(msg.chat.id, user.role, isAdmin, lang);
    await sendReplyKeyboard(msg.chat.id, user.role, isAdmin, lang);
    return;
  }

  // ── /help ─────────────────────────────────────────────────────────────────
  if (text.startsWith('/help')) {
    const { user } = await upsertUser(from);
    const lang = user.language as Lang;

    if (user.role === 'UNASSIGNED') {
      await sendMessage(msg.chat.id, t('start.welcome_pending', lang));
      return;
    }

    const mgr = isManagerLevel(user.role, isAdmin);
    await sendMessage(msg.chat.id, t(mgr ? 'start.help' : 'start.help_member', lang));
    return;
  }

  // ── /menu ─────────────────────────────────────────────────────────────────
  if (text.startsWith('/menu')) {
    const { user, roleJustAssigned } = await upsertUser(from);
    const lang = user.language as Lang;

    if (roleJustAssigned) {
      await sendRoleNotification(msg.chat.id, user.role, lang);
    }

    if (user.role === 'UNASSIGNED') {
      await sendMessage(msg.chat.id, t('start.welcome_pending', lang));
      return;
    }

    await sendReplyKeyboard(msg.chat.id, user.role, isAdmin, lang);
    return;
  }

  // ── /language ─────────────────────────────────────────────────────────────
  if (text.startsWith('/language')) {
    const { user } = await upsertUser(from);
    const lang = user.language as Lang;
    const arg = text.split(/\s+/)[1]?.toLowerCase();
    if (!arg) {
      await sendMessage(msg.chat.id, t('language.usage', lang));
      return;
    }
    if (arg !== 'uk' && arg !== 'en') {
      await sendMessage(msg.chat.id, t('language.invalid', lang));
      return;
    }
    await db.sharedUser.update({ where: { telegramId: fromId }, data: { language: arg } });
    await sendMessage(msg.chat.id, t('language.set', arg));
    return;
  }

  // ── /setup — admin only ───────────────────────────────────────────────────
  if (text.startsWith('/setup')) {
    if (!isAdmin) {
      await sendMessage(msg.chat.id, t('setup.admin_only', 'uk'));
      return;
    }
    await upsertUser(from);
    const user = await db.sharedUser.findUnique({ where: { telegramId: fromId } });
    await sendSetupMenu(msg.chat.id, (user?.language ?? 'uk') as Lang);
    return;
  }

  // ── Manager commands ──────────────────────────────────────────────────────
  const MANAGER_CMDS = ['/team', '/tasks', '/chats', '/pending', '/sync'];
  if (MANAGER_CMDS.some((p) => text.startsWith(p))) {
    const { user } = await upsertUser(from);
    const lang = user.language as Lang;

    if (!isManagerLevel(user.role, isAdmin)) {
      await sendMessage(msg.chat.id, t('admin.only', lang));
      return;
    }

    const chatId = BigInt(msg.chat.id);
    if (text.startsWith('/team'))         { await handleTeam(chatId, lang, fromId, isManagerLevel(user.role, isAdmin)); }
    else if (text.startsWith('/tasks'))   { await handleTasks(chatId, lang); }
    else if (text.startsWith('/chats'))   { await handleChats(chatId, lang); }
    else if (text.startsWith('/pending')) { await handlePending(chatId, lang); }
    else if (text.startsWith('/sync'))    { await handleSync(chatId, lang); }
    return;
  }

  // Admin pending-setup input (highest priority before task extraction)
  if (isAdmin && isPrivate && pendingSetup.has(Number(config.adminTelegramId))) {
    const handled = await applySetupInput(config.adminTelegramId, text, msg.message_id);
    if (handled) return;
  }

  // ── Project picker intercept ──────────────────────────────────────────────
  if (isPrivate && pendingProjectPick.has(fromId)) {
    const { taskId, projects } = pendingProjectPick.get(fromId)!;
    const { user } = await upsertUser(from);
    const lang = (user.language ?? 'uk') as Lang;
    const chatId = BigInt(msg.chat.id);

    // Back — check both languages to survive keyboard/user-lang mismatch
    if (text === t('nav.btn_back', 'uk') || text === t('nav.btn_back', 'en')) {
      pendingProjectPick.delete(fromId);
      const task = await db.taskApproval.findUnique({ where: { id: taskId } });
      if (task) {
        const result = await sendMessage(chatId, buildCardText(task, lang), {
          reply_markup: buildTaskActionsReplyKeyboard(task, lang),
        });
        taskViewContext.set(fromId, taskId);
        await db.taskApprovalNotification.upsert({
          where: { approvalId_recipientTelegramId: { approvalId: taskId, recipientTelegramId: fromId } },
          update: { messageId: result.message_id },
          create: { approvalId: taskId, recipientTelegramId: fromId, messageId: result.message_id },
        });
      }
      return;
    }

    const matchedProject = projects.find((p) => p.name === text);
    if (matchedProject) {
      pendingProjectPick.delete(fromId);
      const updated = await performSetProject(taskId, matchedProject.wsId, lang);
      const result = await sendMessage(chatId, buildCardText(updated, lang), {
        reply_markup: buildTaskActionsReplyKeyboard(updated, lang),
      });
      taskViewContext.set(fromId, taskId);
      await db.taskApprovalNotification.upsert({
        where: { approvalId_recipientTelegramId: { approvalId: taskId, recipientTelegramId: fromId } },
        update: { messageId: result.message_id },
        create: { approvalId: taskId, recipientTelegramId: fromId, messageId: result.message_id },
      });
      return;
    }

    // Unknown text: if it's a main menu button exit picker and fall through; otherwise stay in picker
    if (!MENU_BTN_MAP[text]) return;
    pendingProjectPick.delete(fromId);
  }

  // ── Assignee picker intercept ─────────────────────────────────────────────
  if (isPrivate && pendingAssigneePick.has(fromId)) {
    const { taskId, users } = pendingAssigneePick.get(fromId)!;
    const { user } = await upsertUser(from);
    const lang = (user.language ?? 'uk') as Lang;
    const chatId = BigInt(msg.chat.id);

    // Back — check both languages
    if (text === t('nav.btn_back', 'uk') || text === t('nav.btn_back', 'en')) {
      pendingAssigneePick.delete(fromId);
      const task = await db.taskApproval.findUnique({ where: { id: taskId } });
      if (task) {
        const result = await sendMessage(chatId, buildCardText(task, lang), {
          reply_markup: buildTaskActionsReplyKeyboard(task, lang),
        });
        taskViewContext.set(fromId, taskId);
        await db.taskApprovalNotification.upsert({
          where: { approvalId_recipientTelegramId: { approvalId: taskId, recipientTelegramId: fromId } },
          update: { messageId: result.message_id },
          create: { approvalId: taskId, recipientTelegramId: fromId, messageId: result.message_id },
        });
      }
      return;
    }

    // "No assignee" — check both languages
    if (text === t('approval.btn_no_assignee', 'uk') || text === t('approval.btn_no_assignee', 'en')) {
      pendingAssigneePick.delete(fromId);
      const updated = await performSetAssignee(taskId, null, null, lang);
      const result = await sendMessage(chatId, buildCardText(updated, lang), {
        reply_markup: buildTaskActionsReplyKeyboard(updated, lang),
      });
      taskViewContext.set(fromId, taskId);
      await db.taskApprovalNotification.upsert({
        where: { approvalId_recipientTelegramId: { approvalId: taskId, recipientTelegramId: fromId } },
        update: { messageId: result.message_id },
        create: { approvalId: taskId, recipientTelegramId: fromId, messageId: result.message_id },
      });
      return;
    }

    const matchedUser = users.find((u) => u.name === text);
    if (matchedUser) {
      pendingAssigneePick.delete(fromId);
      const updated = await performSetAssignee(taskId, matchedUser.email, matchedUser.name, lang);
      const result = await sendMessage(chatId, buildCardText(updated, lang), {
        reply_markup: buildTaskActionsReplyKeyboard(updated, lang),
      });
      taskViewContext.set(fromId, taskId);
      await db.taskApprovalNotification.upsert({
        where: { approvalId_recipientTelegramId: { approvalId: taskId, recipientTelegramId: fromId } },
        update: { messageId: result.message_id },
        create: { approvalId: taskId, recipientTelegramId: fromId, messageId: result.message_id },
      });
      return;
    }

    // Unknown text: if it's a main menu button exit picker and fall through; otherwise stay in picker
    if (!MENU_BTN_MAP[text]) return;
    pendingAssigneePick.delete(fromId);
  }

  // ── Field edit intercept (runs before MENU_BTN_MAP to capture nav.btn_back contextually) ──
  if (isPrivate && pendingFieldEdits.has(fromId)) {
    const fieldState = pendingFieldEdits.get(fromId)!;
    const { taskId } = fieldState;
    const { user } = await upsertUser(from);
    const lang = user.language as Lang;
    const chatId = BigInt(msg.chat.id);

    if (fieldState.mode === 'menu') {
      if (text === t('approval.btn_edit_title', lang)) {
        pendingFieldEdits.set(fromId, { mode: 'input', taskId, field: 'title' });
        await sendMessage(chatId, t('approval.edit_ask_title', lang), {
          reply_markup: { inline_keyboard: [[
            { text: t('setup.btn_cancel_input', lang), callback_data: `task:editcancel:${taskId}` },
          ]] },
        });
      } else if (text === t('approval.btn_edit_desc', lang)) {
        pendingFieldEdits.set(fromId, { mode: 'input', taskId, field: 'description' });
        await sendMessage(chatId, t('approval.edit_ask_desc', lang), {
          reply_markup: { inline_keyboard: [[
            { text: t('approval.btn_clear_field', lang), callback_data: `task:editclear:${taskId}:description` },
            { text: t('setup.btn_cancel_input', lang), callback_data: `task:editcancel:${taskId}` },
          ]] },
        });
      } else if (text === t('approval.btn_edit_date', lang)) {
        pendingFieldEdits.set(fromId, { mode: 'input', taskId, field: 'dateEnd' });
        await sendMessage(chatId, t('approval.edit_ask_date', lang), {
          reply_markup: { inline_keyboard: [[
            { text: t('approval.btn_clear_field', lang), callback_data: `task:editclear:${taskId}:dateEnd` },
            { text: t('setup.btn_cancel_input', lang), callback_data: `task:editcancel:${taskId}` },
          ]] },
        });
      } else if (text === t('nav.btn_back', lang)) {
        pendingFieldEdits.delete(fromId);
        const task = await db.taskApproval.findUnique({ where: { id: taskId } });
        if (task) {
          if (task.status === 'DRAFT') {
            if (task.sourceChatId && task.verificationMsgId) {
              await editMessageText(
                task.sourceChatId,
                task.verificationMsgId,
                buildVerificationText(task, lang),
                { reply_markup: buildVerificationKeyboard(task.id, lang, task) },
              ).catch(() => undefined);
            }
            await sendMessage(chatId, buildVerificationText(task, lang), {
              reply_markup: { remove_keyboard: true },
            }).catch(() => undefined);
          } else {
            const result = await sendMessage(chatId, buildCardText(task, lang), {
              reply_markup: buildTaskActionsReplyKeyboard(task, lang),
            });
            taskViewContext.set(fromId, taskId);
            await db.taskApprovalNotification.upsert({
              where: { approvalId_recipientTelegramId: { approvalId: taskId, recipientTelegramId: fromId } },
              update: { messageId: result.message_id },
              create: { approvalId: taskId, recipientTelegramId: fromId, messageId: result.message_id },
            });
          }
        }
      }
      return;
    }

    if (fieldState.mode === 'input') {
      // Edit submenu buttons pressed while in input mode — switch field or go back
      if (text === t('nav.btn_back', lang) || text === t('setup.btn_cancel_input', lang)) {
        pendingFieldEdits.set(fromId, { mode: 'menu', taskId });
        await sendMessage(chatId, t('approval.edit_menu_title', lang, { id: taskId }), {
          reply_markup: buildEditSubmenuKeyboard(lang),
        });
        return;
      }
      if (text === t('approval.btn_edit_title', lang)) {
        pendingFieldEdits.set(fromId, { mode: 'input', taskId, field: 'title' });
        await sendMessage(chatId, t('approval.edit_ask_title', lang), {
          reply_markup: { inline_keyboard: [[
            { text: t('setup.btn_cancel_input', lang), callback_data: `task:editcancel:${taskId}` },
          ]] },
        });
        return;
      }
      if (text === t('approval.btn_edit_desc', lang)) {
        pendingFieldEdits.set(fromId, { mode: 'input', taskId, field: 'description' });
        await sendMessage(chatId, t('approval.edit_ask_desc', lang), {
          reply_markup: { inline_keyboard: [[
            { text: t('approval.btn_clear_field', lang), callback_data: `task:editclear:${taskId}:description` },
            { text: t('setup.btn_cancel_input', lang), callback_data: `task:editcancel:${taskId}` },
          ]] },
        });
        return;
      }
      if (text === t('approval.btn_edit_date', lang)) {
        pendingFieldEdits.set(fromId, { mode: 'input', taskId, field: 'dateEnd' });
        await sendMessage(chatId, t('approval.edit_ask_date', lang), {
          reply_markup: { inline_keyboard: [[
            { text: t('approval.btn_clear_field', lang), callback_data: `task:editclear:${taskId}:dateEnd` },
            { text: t('setup.btn_cancel_input', lang), callback_data: `task:editcancel:${taskId}` },
          ]] },
        });
        return;
      }

      // Treat as field value
      const ok = await applyFieldEdit(taskId, fieldState.field, text, lang);
      if (ok) {
        pendingFieldEdits.delete(fromId);
        const task = await db.taskApproval.findUnique({ where: { id: taskId } });
        if (task) {
          if (task.status === 'DRAFT') {
            if (task.sourceChatId && task.verificationMsgId) {
              await editMessageText(
                task.sourceChatId,
                task.verificationMsgId,
                buildVerificationText(task, lang),
                { reply_markup: buildVerificationKeyboard(task.id, lang, task) },
              ).catch(() => undefined);
            }
            await sendMessage(chatId, t('approval.field_saved', lang), {
              reply_markup: { remove_keyboard: true },
            }).catch(() => undefined);
          } else {
            const result = await sendMessage(chatId, buildCardText(task, lang), {
              reply_markup: buildTaskActionsReplyKeyboard(task, lang),
            });
            taskViewContext.set(fromId, taskId);
            await db.taskApprovalNotification.upsert({
              where: { approvalId_recipientTelegramId: { approvalId: taskId, recipientTelegramId: fromId } },
              update: { messageId: result.message_id },
              create: { approvalId: taskId, recipientTelegramId: fromId, messageId: result.message_id },
            });
          }
        }
      } else if (fieldState.field === 'dateEnd') {
        await sendMessage(chatId, t('approval.edit_invalid_date', lang));
      }
      return;
    }
  }

  // ── Reply keyboard menu button ────────────────────────────────────────────
  if (isPrivate) {
    // Approver menu button handler when approvers keyboard is active
    if (isAdmin && pendingApprovers.has(Number(config.adminTelegramId))) {
      const adminKey = Number(config.adminTelegramId);
      const labels = pendingApproverLabels.get(adminKey);
      const entry = labels?.get(text);
      if (entry) {
        const { user } = await upsertUser(from);
        const lang = user.language as Lang;
        const chatId = BigInt(msg.chat.id);
        const state = pendingApprovers.get(adminKey)!;

        if (entry.type === 'back') {
          if (state.step === 'members' && state.totalTeams > 1) {
            await sendApproversTeamsMenu(chatId, lang);
          } else {
            pendingApprovers.delete(adminKey);
            pendingApproverLabels.delete(adminKey);
            await sendSetupMenu(chatId, lang);
          }
        } else if (entry.type === 'team') {
          await sendApproversMembersMenu(chatId, entry.wsGroupId, lang);
        } else if (entry.type === 'member') {
          const { wsGroupId, wsUserId } = entry;
          const groupSet = state.selected.get(wsGroupId) ?? new Set<string>();
          if (groupSet.has(wsUserId)) groupSet.delete(wsUserId);
          else groupSet.add(wsUserId);
          state.selected.set(wsGroupId, groupSet);
          await sendApproversMembersMenu(chatId, wsGroupId, lang);
        }
        return;
      }
    }

    // ── Team member button intercept (manager viewing team task list) ─────────
    if (teamMemberLabels.has(fromId)) {
      const labels = teamMemberLabels.get(fromId)!;
      const email = labels.get(text);
      if (email) {
        const { user } = await upsertUser(from);
        const lang = user.language as Lang;
        await handleMemberTasks(BigInt(msg.chat.id), email, text, lang);
        return;
      }
      if (!MENU_BTN_MAP[text]) teamMemberLabels.delete(fromId);
    }

    const menuAction = MENU_BTN_MAP[text];
    if (menuAction) {
      const { user } = await upsertUser(from);
      const lang = user.language as Lang;
      if (isManagerLevel(user.role, isAdmin)) {
        const chatId = BigInt(msg.chat.id);
        if (menuAction === 'tasks')        { await handleTasks(chatId, lang); }
        else if (menuAction === 'team')    { await handleTeam(chatId, lang, fromId, isManagerLevel(user.role, isAdmin)); }
        else if (menuAction === 'chats')   { await handleChats(chatId, lang); }
        else if (menuAction === 'pending') { await handlePending(chatId, lang); }
        else if (menuAction === 'sync')    { await handleSync(chatId, lang); await sendReplyKeyboard(chatId, user.role, isAdmin, lang); }
        else if (menuAction === 'setup' && isAdmin)             { await sendSetupMenu(chatId, lang); }
        else if (menuAction === 'setup:ws' && isAdmin)          { await sendWsSubmenu(chatId, lang); }
        else if (menuAction === 'setup:ws:domain' && isAdmin)   { await handleSetupCallback(undefined, 'task:setup:ws:domain'); }
        else if (menuAction === 'setup:ws:key' && isAdmin)      { await handleSetupCallback(undefined, 'task:setup:ws:key'); }
        else if (menuAction === 'setup:ai' && isAdmin)          { await sendAiSubmenu(chatId, lang); }
        else if (menuAction === 'setup:ai:anthropic' && isAdmin){ await handleSetupCallback(undefined, 'task:setup:ai:anthropic'); }
        else if (menuAction === 'setup:ai:openai' && isAdmin)   { await handleSetupCallback(undefined, 'task:setup:ai:openai'); }
        else if (menuAction === 'setup:scan' && isAdmin)        { await handleSetupCallback(undefined, 'task:setup:scan'); }
        else if (menuAction === 'setup:testws' && isAdmin)      { await handleSetupCallback(undefined, 'task:setup:testws'); }
        else if (menuAction === 'setup:approvers' && isAdmin)       { await handleSetupCallback(undefined, 'task:setup:approvers'); }
        else if (menuAction === 'setup:saveapprovers' && isAdmin)   { await handleSetupCallback(undefined, 'task:setup:saveapprovers'); }
        else if (menuAction === 'setup:cancelapprovers' && isAdmin) { await handleSetupCallback(undefined, 'task:setup:cancelapprovers'); }
        else if (menuAction === 'home')    { taskViewContext.delete(fromId); teamMemberLabels.delete(fromId); await sendReplyKeyboard(chatId, user.role, isAdmin, lang); }
        else if (menuAction === 'task:approve') {
          const taskId = taskViewContext.get(fromId);
          if (taskId) {
            const status = await performApprove(taskId, fromId, lang);
            if (status === 'no_project') {
              await sendMessage(chatId, t('approval.no_project', lang));
            } else {
              taskViewContext.delete(fromId);
              await handleTasks(chatId, lang);
            }
          }
        }
        else if (menuAction === 'task:reject') {
          const taskId = taskViewContext.get(fromId);
          if (taskId) {
            await performReject(taskId, fromId, lang);
            taskViewContext.delete(fromId);
            await handleTasks(chatId, lang);
          }
        }
        else if (menuAction === 'task:edit' && isAdmin) {
          const taskId = taskViewContext.get(fromId);
          if (taskId) {
            pendingFieldEdits.set(fromId, { mode: 'menu', taskId });
            await sendMessage(chatId, t('approval.edit_menu_title', lang, { id: taskId }), {
              reply_markup: buildEditSubmenuKeyboard(lang),
            });
          }
        }
        else if (menuAction === 'task:pickproject') {
          const taskId = taskViewContext.get(fromId);
          if (taskId) { await performPickProject(taskId, fromId, lang); }
        }
        else if (menuAction === 'task:pickassignee') {
          const taskId = taskViewContext.get(fromId);
          if (taskId) { await performPickAssignee(taskId, fromId, lang); }
        }
      }
      if (menuAction === 'my_tasks') {
        const { user } = await upsertUser(from);
        const lang = user.language as Lang;
        await handleMyTasks(BigInt(msg.chat.id), fromId, lang);
      }
      return;
    }

    // ── Task keyboard button: "#id title" ──────────────────────────────────
    const taskBtnMatch = text.match(/^#(\d+)\s/);
    if (taskBtnMatch) {
      const taskId = Number(taskBtnMatch[1]);
      const { user } = await upsertUser(from);
      const lang = user.language as Lang;
      if (isManagerLevel(user.role, isAdmin)) {
        const task = await db.taskApproval.findUnique({ where: { id: taskId } });
        if (task) {
          const result = await sendMessage(BigInt(msg.chat.id), buildCardText(task, lang), {
            reply_markup: buildTaskActionsReplyKeyboard(task, lang),
          });
          taskViewContext.set(fromId, taskId);
          await db.taskApprovalNotification.upsert({
            where: { approvalId_recipientTelegramId: { approvalId: taskId, recipientTelegramId: fromId } },
            update: { messageId: result.message_id },
            create: { approvalId: taskId, recipientTelegramId: fromId, messageId: result.message_id },
          });
        } else {
          await sendMessage(BigInt(msg.chat.id), t('approval.not_found', lang));
        }
      }
      return;
    }
  }

  if (!isPrivate) {
    if (!isBotMentioned(msg)) {
      await storeGroupMessage(msg);
      return;
    }
    const cleanText = text.replace(new RegExp(`@${botUsername}`, 'gi'), '').trim();
    if (!cleanText) return;
    await processTaskMessage(cleanText, msg, 'MENTION', from);
    return;
  }

  const msgRecord = msg as unknown as Record<string, unknown>;
  const isForward =
    !!msgRecord.forward_origin || !!msgRecord.forward_from || !!msgRecord.forward_from_chat;

  if (isForward) {
    await processTaskMessage(text, msg, 'FORWARD', from, forwardSourceName(msg));
  } else {
    await processTaskMessage(text, msg, 'DM', from);
  }
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function isBotMentioned(msg: Message): boolean {
  if (!botUsername) return false;
  const msgRecord = msg as unknown as Record<string, unknown>;
  const fullText = msg.text || msgRecord.caption as string | undefined;
  const entities = [
    ...(msg.entities ?? []),
    ...((msgRecord.caption_entities as typeof msg.entities) ?? []),
  ];
  const botMention = `@${botUsername}`.toLowerCase();
  return entities.some((e) => {
    if (e.type === 'mention' && fullText) {
      return fullText.slice(e.offset, e.offset + e.length).toLowerCase() === botMention;
    }
    if (e.type === 'text_mention') {
      const user = (e as unknown as Record<string, unknown>).user as { id: number } | undefined;
      return user?.id === botId;
    }
    return false;
  });
}

async function storeGroupMessage(msg: Message): Promise<void> {
  const text = msg.text || (msg as unknown as Record<string, unknown>).caption as string | undefined;
  if (!text) return;
  try {
    await db.taskIncomingMessage.upsert({
      where: { chatId_messageId: { chatId: BigInt(msg.chat.id), messageId: msg.message_id } },
      update: {},
      create: {
        chatId: BigInt(msg.chat.id),
        messageId: msg.message_id,
        fromId: msg.from ? BigInt(msg.from.id) : null,
        fromName: msg.from?.first_name,
        text,
      },
    });
  } catch {
    // duplicate — ignore
  }
}

async function processTaskMessage(
  text: string,
  msg: Message,
  sourceType: 'DM' | 'FORWARD' | 'MENTION',
  from: NonNullable<Message['from']>,
  forwardFrom?: string,
): Promise<void> {
  const { user, roleJustAssigned } = await upsertUser(from);
  const lang = user.language as Lang;

  if (roleJustAssigned) {
    await sendRoleNotification(msg.chat.id, user.role, lang);
  }

  if (user.role === 'UNASSIGNED') {
    await sendMessage(msg.chat.id, t('user.unassigned', lang)).catch(() => undefined);
    await notifyManagerAboutUnassignedUser(from);
    return;
  }

  let extracted;
  try {
    extracted = await extractTask(text, { forwardFrom });
  } catch (err) {
    await sendMessage(msg.chat.id, t('error.generic', lang));
    throw err;
  }

  if (!extracted.isTask || extracted.confidence < 0.4) {
    if (msg.chat.type === 'private') {
      await sendMessage(msg.chat.id, t('message.not_a_task', lang));
    } else if (sourceType === 'MENTION') {
      await sendMessage(msg.chat.id, t('message.not_a_task', lang), {
        reply_parameters: { message_id: msg.message_id },
      }).catch(() => undefined);
    }
    return;
  }

  const isManagerAuthor = isManagerLevel(user.role, BigInt(from.id) === config.adminTelegramId);

  const approval = await db.taskApproval.create({
    data: {
      title: extracted.title,
      description: extracted.description,
      wsProjectId: extracted.projectId,
      wsProjectName: extracted.projectName,
      wsAssigneeEmail: extracted.assigneeEmail,
      wsAssigneeName: extracted.assigneeName,
      dateEnd: extracted.dateEnd,
      priority: extracted.priority,
      sourceType,
      sourceForwardFrom: forwardFrom ?? null,
      sourceChatId: BigInt(msg.chat.id),
      sourceMessageId: msg.message_id,
      sourceText: text.slice(0, 1000),
      aiConfidence: extracted.confidence,
      status: isManagerAuthor ? 'PENDING' : 'DRAFT',
      authorTelegramId: BigInt(from.id),
    },
  });

  if (isManagerAuthor) {
    await sendApprovalCard(approval);
    if (sourceType !== 'DM') {
      await sendMessage(msg.chat.id, t('message.task_submitted', lang), {
        reply_parameters: { message_id: msg.message_id },
      }).catch(() => undefined);
    }
  } else {
    await sendVerificationCard(approval, BigInt(msg.chat.id), lang);
  }
}
