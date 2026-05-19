import type { TaskApproval } from '@prisma/client';
import { db } from '@tg-team-assistant/shared';
import type { Lang } from '@tg-team-assistant/shared';
import { config } from './config';
import { sendMessage, editMessageText, editMessageReplyMarkup, answerCallbackQuery } from './telegram';
import { createTask } from './worksection';
import { t } from './i18n';

// ── Role helpers ──────────────────────────────────────────────────────────────

export async function getAdminLang(): Promise<Lang> {
  const admin = await db.sharedUser.findUnique({ where: { telegramId: config.adminTelegramId } });
  return (admin?.language as Lang | undefined) ?? 'uk';
}

/** Returns true for the hardcoded ADMIN_TELEGRAM_ID or any DB user with ADMIN/MANAGER role. */
export async function isApprover(telegramId: bigint): Promise<boolean> {
  if (telegramId === config.adminTelegramId) return true;
  const user = await db.sharedUser.findUnique({ where: { telegramId } });
  return user?.role === 'ADMIN' || user?.role === 'MANAGER';
}

/** Collect all Telegram IDs that should receive approval cards. */
async function getApproverIds(): Promise<bigint[]> {
  const dbApprovers = await db.sharedUser.findMany({
    where: { role: { in: ['ADMIN', 'MANAGER'] } },
    select: { telegramId: true },
  });
  const ids = new Map<string, bigint>();
  ids.set(String(config.adminTelegramId), config.adminTelegramId);
  for (const a of dbApprovers) ids.set(String(a.telegramId), a.telegramId);
  return [...ids.values()];
}

// ── Approval card builder ─────────────────────────────────────────────────────

export function buildCardText(task: TaskApproval, lang: Lang = 'uk'): string {
  const sourceKey = `approval.source.${task.sourceType.toLowerCase()}`;
  const sourceLine = task.sourceType === 'FORWARD' && task.sourceForwardFrom
    ? `${t(sourceKey, lang)} <b>${task.sourceForwardFrom}</b>`
    : t(sourceKey, lang);
  const lines = [
    `<b>${t('approval.new_task', lang)} #${task.id}</b>`,
    `<i>${sourceLine}</i>`,
    '',
    `<b>${t('approval.title', lang)}:</b> ${task.title}`,
  ];
  if (task.wsProjectName) lines.push(`<b>${t('approval.project', lang)}:</b> ${task.wsProjectName}`);
  if (task.wsAssigneeName) lines.push(`<b>${t('approval.assignee', lang)}:</b> ${task.wsAssigneeName}`);
  if (task.dateEnd) lines.push(`<b>${t('approval.due_date', lang)}:</b> ${task.dateEnd}`);
  if (task.description) lines.push(`\n<b>${t('approval.description', lang)}:</b>\n${task.description}`);
  if (task.aiConfidence != null) lines.push(`\n<i>AI: ${Math.round(task.aiConfidence * 100)}%</i>`);
  return lines.join('\n');
}

export function buildKeyboard(taskId: number, lang: Lang = 'uk', hasProject = false, hasAssignee = false) {
  return {
    inline_keyboard: [
      [
        { text: t('approval.btn_approve', lang), callback_data: `task:approve:${taskId}` },
        { text: t('approval.btn_edit', lang), callback_data: `task:edit:${taskId}` },
        { text: t('approval.btn_reject', lang), callback_data: `task:reject:${taskId}` },
      ],
      [
        {
          text: t(hasProject ? 'approval.btn_change_project' : 'approval.btn_select_project', lang),
          callback_data: `task:pickproject:${taskId}`,
        },
        {
          text: t(hasAssignee ? 'approval.btn_change_assignee' : 'approval.btn_select_assignee', lang),
          callback_data: `task:pickassignee:${taskId}`,
        },
      ],
    ],
  };
}

export function buildProjectKeyboard(
  taskId: number,
  projects: { wsId: string; name: string }[],
  lang: Lang = 'uk',
) {
  const rows = projects.map((p) => [
    { text: p.name, callback_data: `task:setproject:${taskId}:${p.wsId}` },
  ]);
  rows.push([{ text: t('approval.btn_back', lang), callback_data: `task:card:${taskId}` }]);
  return { inline_keyboard: rows };
}

export function buildAssigneeKeyboard(
  taskId: number,
  users: { email: string; name: string }[],
  lang: Lang = 'uk',
) {
  const rows: { text: string; callback_data: string }[][] = [
    [{ text: t('approval.btn_no_assignee', lang), callback_data: `task:setassignee:${taskId}:-` }],
  ];
  for (const u of users) {
    const cb = `task:setassignee:${taskId}:${u.email}`;
    if (cb.length <= 64) rows.push([{ text: u.name, callback_data: cb }]);
  }
  rows.push([{ text: t('approval.btn_back', lang), callback_data: `task:card:${taskId}` }]);
  return { inline_keyboard: rows };
}

// ── Send card to all approvers ────────────────────────────────────────────────

export async function sendApprovalCard(task: TaskApproval): Promise<void> {
  const lang = await getAdminLang();
  const text = buildCardText(task, lang);
  const keyboard = buildKeyboard(task.id, lang, !!task.wsProjectId, !!task.wsAssigneeEmail);
  const recipientIds = await getApproverIds();

  for (const recipientId of recipientIds) {
    try {
      const result = await sendMessage(recipientId, text, { reply_markup: keyboard });
      await db.taskApprovalNotification.upsert({
        where: {
          approvalId_recipientTelegramId: {
            approvalId: task.id,
            recipientTelegramId: recipientId,
          },
        },
        update: { messageId: result.message_id },
        create: { approvalId: task.id, recipientTelegramId: recipientId, messageId: result.message_id },
      });
    } catch (err) {
      console.error(`[approval] Failed to send card to ${recipientId}:`, err);
    }
  }

  // Keep approvalMsgId pointing at primary admin's message for backward compat
  const adminNote = await db.taskApprovalNotification.findUnique({
    where: {
      approvalId_recipientTelegramId: {
        approvalId: task.id,
        recipientTelegramId: config.adminTelegramId,
      },
    },
  });
  if (adminNote) {
    await db.taskApproval.update({
      where: { id: task.id },
      data: { approvalMsgId: adminNote.messageId },
    });
  }
}

/** Edit every already-sent card for this approval (e.g. after approve/reject). */
async function updateAllCards(taskId: number, text: string): Promise<void> {
  const notifications = await db.taskApprovalNotification.findMany({
    where: { approvalId: taskId },
  });
  await Promise.allSettled(
    notifications.map((n) =>
      editMessageText(n.recipientTelegramId, n.messageId, text),
    ),
  );
}

// ── Action helpers (usable without a callback query) ─────────────────────────

export async function performApprove(
  taskId: number,
  fromId: bigint,
  lang: Lang,
): Promise<'ok' | 'no_project' | 'not_found' | 'already_processed' | 'ws_error'> {
  const task = await db.taskApproval.findUnique({ where: { id: taskId } });
  if (!task) return 'not_found';
  if (task.status !== 'PENDING') return 'already_processed';
  if (!task.wsProjectId) return 'no_project';
  const reviewer = await db.sharedUser.findUnique({ where: { telegramId: fromId } });
  try {
    await createTask({
      projectId: task.wsProjectId,
      title: task.title,
      description: task.description ?? undefined,
      assigneeEmail: task.wsAssigneeEmail ?? undefined,
      dateStart: task.dateStart ?? undefined,
      dateEnd: task.dateEnd ?? undefined,
      priority: task.priority ?? undefined,
    });
    await db.taskApproval.update({
      where: { id: taskId },
      data: { status: 'APPROVED', reviewedBy: reviewer?.id, reviewedAt: new Date() },
    });
    await updateAllCards(taskId, buildCardText(task, lang) + t('approval.approved_label', lang));
    await notifyAuthor(task, 'approved', lang);
    return 'ok';
  } catch (err) {
    console.error('[approval] performApprove failed:', err);
    return 'ws_error';
  }
}

export async function performReject(
  taskId: number,
  fromId: bigint,
  lang: Lang,
): Promise<'ok' | 'not_found' | 'already_processed'> {
  const task = await db.taskApproval.findUnique({ where: { id: taskId } });
  if (!task) return 'not_found';
  if (task.status !== 'PENDING') return 'already_processed';
  const reviewer = await db.sharedUser.findUnique({ where: { telegramId: fromId } });
  await db.taskApproval.update({
    where: { id: taskId },
    data: { status: 'REJECTED', reviewedBy: reviewer?.id, reviewedAt: new Date() },
  });
  await updateAllCards(taskId, buildCardText(task, lang) + t('approval.rejected_label', lang));
  await notifyAuthor(task, 'rejected', lang);
  return 'ok';
}

// ── Picker state (Reply Keyboard pickers) ─────────────────────────────────────

export const pendingProjectPick = new Map<bigint, { taskId: number; projects: { wsId: string; name: string }[] }>();
export const pendingAssigneePick = new Map<bigint, { taskId: number; users: { email: string; name: string }[] }>();

export function buildProjectReplyKeyboard(projects: { wsId: string; name: string }[], lang: Lang): Record<string, unknown> {
  return {
    keyboard: [
      ...projects.map((p) => [{ text: p.name }]),
      [{ text: t('nav.btn_back', lang) }],
    ],
    resize_keyboard: true,
  };
}

export function buildAssigneeReplyKeyboard(users: { email: string; name: string }[], lang: Lang): Record<string, unknown> {
  return {
    keyboard: [
      [{ text: t('approval.btn_no_assignee', lang) }],
      ...users.map((u) => [{ text: u.name }]),
      [{ text: t('nav.btn_back', lang) }],
    ],
    resize_keyboard: true,
  };
}

export async function performSetProject(
  taskId: number,
  wsId: string,
  lang: Lang,
): Promise<TaskApproval> {
  const proj = await db.taskWsProjectCache.findUnique({ where: { wsId } });
  const updated = await db.taskApproval.update({
    where: { id: taskId },
    data: { wsProjectId: proj?.wsId ?? null, wsProjectName: proj?.name ?? null },
  });
  await Promise.allSettled(
    (await db.taskApprovalNotification.findMany({ where: { approvalId: taskId } })).map((n) =>
      editMessageText(n.recipientTelegramId, n.messageId, buildCardText(updated, lang), {
        reply_markup: buildKeyboard(updated.id, lang, !!updated.wsProjectId, !!updated.wsAssigneeEmail),
      }),
    ),
  );
  return updated;
}

export async function performSetAssignee(
  taskId: number,
  assigneeEmail: string | null,
  assigneeName: string | null,
  lang: Lang,
): Promise<TaskApproval> {
  const updated = await db.taskApproval.update({
    where: { id: taskId },
    data: { wsAssigneeEmail: assigneeEmail, wsAssigneeName: assigneeName },
  });
  await Promise.allSettled(
    (await db.taskApprovalNotification.findMany({ where: { approvalId: taskId } })).map((n) =>
      editMessageText(n.recipientTelegramId, n.messageId, buildCardText(updated, lang), {
        reply_markup: buildKeyboard(updated.id, lang, !!updated.wsProjectId, !!updated.wsAssigneeEmail),
      }),
    ),
  );
  return updated;
}

export async function performPickProject(
  taskId: number,
  recipientId: bigint,
  lang: Lang,
): Promise<void> {
  const projects = await db.taskWsProjectCache.findMany({
    where: { status: 'active' },
    orderBy: { name: 'asc' },
  });
  if (projects.length === 0) {
    await sendMessage(recipientId, t('approval.no_projects', lang));
    return;
  }
  pendingProjectPick.set(recipientId, { taskId, projects });
  await sendMessage(recipientId, t('approval.select_project', lang), {
    reply_markup: buildProjectReplyKeyboard(projects, lang),
  });
}

export async function performPickAssignee(
  taskId: number,
  recipientId: bigint,
  lang: Lang,
): Promise<void> {
  const users = await db.taskWsUserCache.findMany({
    where: { isClient: false },
    orderBy: { name: 'asc' },
  });
  if (users.length === 0) {
    await sendMessage(recipientId, t('approval.no_assignees', lang));
    return;
  }
  pendingAssigneePick.set(recipientId, { taskId, users });
  await sendMessage(recipientId, t('approval.select_assignee', lang), {
    reply_markup: buildAssigneeReplyKeyboard(users, lang),
  });
}

// ── Verification card (author stage) ─────────────────────────────────────────

export function buildVerificationText(task: TaskApproval, lang: Lang = 'uk'): string {
  const lines = [
    `<b>${t('verify.card_title', lang)} #${task.id}</b>`,
    '',
    `<b>${t('approval.title', lang)}:</b> ${task.title}`,
  ];
  if (task.wsProjectName) lines.push(`<b>${t('approval.project', lang)}:</b> ${task.wsProjectName}`);
  if (task.wsAssigneeName) lines.push(`<b>${t('approval.assignee', lang)}:</b> ${task.wsAssigneeName}`);
  if (task.dateEnd) lines.push(`<b>${t('approval.due_date', lang)}:</b> ${task.dateEnd}`);
  if (task.description) lines.push(`\n<b>${t('approval.description', lang)}:</b>\n${task.description}`);
  if (task.aiConfidence != null) lines.push(`\n<i>AI: ${Math.round(task.aiConfidence * 100)}%</i>`);
  return lines.join('\n');
}

export function buildVerificationKeyboard(
  taskId: number,
  lang: Lang = 'uk',
  task?: { wsProjectId?: string | null; wsAssigneeEmail?: string | null },
) {
  return {
    inline_keyboard: [
      [
        { text: t('verify.btn_submit', lang), callback_data: `task:submit:${taskId}` },
        { text: t('approval.btn_edit', lang), callback_data: `task:vedit:${taskId}` },
        { text: t('verify.btn_cancel', lang), callback_data: `task:cancel:${taskId}` },
      ],
      [
        {
          text: t(task?.wsProjectId ? 'approval.btn_change_project' : 'approval.btn_select_project', lang),
          callback_data: `task:vpickproject:${taskId}`,
        },
        {
          text: t(task?.wsAssigneeEmail ? 'approval.btn_change_assignee' : 'approval.btn_select_assignee', lang),
          callback_data: `task:vpickassignee:${taskId}`,
        },
      ],
    ],
  };
}

export async function sendVerificationCard(
  task: TaskApproval,
  chatId: bigint,
  lang: Lang,
): Promise<void> {
  const text = buildVerificationText(task, lang);
  const keyboard = buildVerificationKeyboard(task.id, lang, task);
  const result = await sendMessage(chatId, text, { reply_markup: keyboard });
  await db.taskApproval.update({
    where: { id: task.id },
    data: { verificationMsgId: result.message_id },
  });
}

export async function handleVerificationCallback(
  callbackQueryId: string,
  data: string,
  fromId: bigint,
): Promise<void> {
  const parts = data.split(':');
  const action = parts[1];
  const taskId = Number(parts[2]);

  const task = await db.taskApproval.findUnique({ where: { id: taskId } });
  const user = await db.sharedUser.findUnique({ where: { telegramId: fromId } });
  const lang = (user?.language as Lang | undefined) ?? 'uk';

  if (!task) {
    await answerCallbackQuery(callbackQueryId, t('verify.already_processed', lang));
    return;
  }
  if (task.status !== 'DRAFT') {
    await answerCallbackQuery(callbackQueryId, t('verify.already_processed', lang));
    return;
  }
  if (task.authorTelegramId !== fromId) {
    await answerCallbackQuery(callbackQueryId, t('verify.not_author', lang));
    return;
  }

  if (action === 'submit') {
    const updated = await db.taskApproval.update({
      where: { id: taskId },
      data: { status: 'PENDING' },
    });
    // Remove verification buttons
    if (task.sourceChatId && task.verificationMsgId) {
      await editMessageText(
        task.sourceChatId,
        task.verificationMsgId,
        buildVerificationText(task, lang) + `\n\n<i>${t('verify.submitted', lang)}</i>`,
      ).catch(() => undefined);
    }
    // Send to all managers
    await sendApprovalCard(updated);
    await answerCallbackQuery(callbackQueryId, t('verify.submitted', lang));
  } else if (action === 'cancel') {
    await db.taskApproval.update({
      where: { id: taskId },
      data: { status: 'REJECTED' },
    });
    if (task.sourceChatId && task.verificationMsgId) {
      await editMessageText(
        task.sourceChatId,
        task.verificationMsgId,
        buildVerificationText(task, lang) + `\n\n<i>${t('verify.cancelled', lang)}</i>`,
      ).catch(() => undefined);
    }
    await answerCallbackQuery(callbackQueryId, t('verify.cancelled', lang));
  } else if (action === 'vedit') {
    pendingFieldEdits.set(fromId, { mode: 'menu', taskId });
    const sent = await sendMessage(fromId, t('approval.edit_menu_title', lang, { id: taskId }), {
      reply_markup: buildEditSubmenuKeyboard(lang),
    }).catch(() => null);
    if (!sent) {
      pendingFieldEdits.delete(fromId);
      await answerCallbackQuery(callbackQueryId, t('error.generic', lang));
      return;
    }
    await answerCallbackQuery(callbackQueryId);
  } else if (action === 'vpickproject') {
    const projects = await db.taskWsProjectCache.findMany({ where: { status: 'active' }, orderBy: { name: 'asc' } });
    if (!projects.length) {
      await answerCallbackQuery(callbackQueryId, t('approval.no_projects', lang));
      return;
    }
    const rows = projects
      .map((p) => {
        const cb = `task:vsetproject:${taskId}:${p.wsId}`;
        return cb.length <= 64 ? [{ text: p.name, callback_data: cb }] : null;
      })
      .filter((r): r is { text: string; callback_data: string }[] => r !== null);
    rows.push([{ text: t('approval.btn_back', lang), callback_data: `task:vcard:${taskId}` }]);
    if (task.sourceChatId && task.verificationMsgId) {
      await editMessageText(
        task.sourceChatId, task.verificationMsgId,
        t('approval.select_project', lang),
        { reply_markup: { inline_keyboard: rows } },
      ).catch(() => undefined);
    }
    await answerCallbackQuery(callbackQueryId);
  } else if (action === 'vsetproject') {
    const wsId = parts[3];
    const proj = await db.taskWsProjectCache.findUnique({ where: { wsId } });
    const updatedTask = await db.taskApproval.update({
      where: { id: taskId },
      data: { wsProjectId: proj?.wsId ?? null, wsProjectName: proj?.name ?? null },
    });
    if (updatedTask.sourceChatId && updatedTask.verificationMsgId) {
      await editMessageText(
        updatedTask.sourceChatId, updatedTask.verificationMsgId,
        buildVerificationText(updatedTask, lang),
        { reply_markup: buildVerificationKeyboard(updatedTask.id, lang, updatedTask) },
      ).catch(() => undefined);
    }
    await answerCallbackQuery(callbackQueryId, t('approval.project_set', lang));
  } else if (action === 'vpickassignee') {
    const users = await db.taskWsUserCache.findMany({ where: { isClient: false }, orderBy: { name: 'asc' } });
    if (!users.length) {
      await answerCallbackQuery(callbackQueryId, t('approval.no_assignees', lang));
      return;
    }
    const rows: { text: string; callback_data: string }[][] = [
      [{ text: t('approval.btn_no_assignee', lang), callback_data: `task:vsetassignee:${taskId}:-` }],
    ];
    for (const u of users) {
      const cb = `task:vsetassignee:${taskId}:${u.email}`;
      if (cb.length <= 64) rows.push([{ text: u.name, callback_data: cb }]);
    }
    rows.push([{ text: t('approval.btn_back', lang), callback_data: `task:vcard:${taskId}` }]);
    if (task.sourceChatId && task.verificationMsgId) {
      await editMessageText(
        task.sourceChatId, task.verificationMsgId,
        t('approval.select_assignee', lang),
        { reply_markup: { inline_keyboard: rows } },
      ).catch(() => undefined);
    }
    await answerCallbackQuery(callbackQueryId);
  } else if (action === 'vsetassignee') {
    const assigneeKey = parts[3];
    let assigneeEmail: string | null = null;
    let assigneeName: string | null = null;
    if (assigneeKey !== '-') {
      const u = await db.taskWsUserCache.findFirst({ where: { email: assigneeKey } });
      if (u) { assigneeEmail = u.email; assigneeName = u.name; }
    }
    const updatedTask = await db.taskApproval.update({
      where: { id: taskId },
      data: { wsAssigneeEmail: assigneeEmail, wsAssigneeName: assigneeName },
    });
    if (updatedTask.sourceChatId && updatedTask.verificationMsgId) {
      await editMessageText(
        updatedTask.sourceChatId, updatedTask.verificationMsgId,
        buildVerificationText(updatedTask, lang),
        { reply_markup: buildVerificationKeyboard(updatedTask.id, lang, updatedTask) },
      ).catch(() => undefined);
    }
    await answerCallbackQuery(callbackQueryId, t('approval.assignee_set', lang));
  } else if (action === 'vcard') {
    if (task.sourceChatId && task.verificationMsgId) {
      await editMessageText(
        task.sourceChatId, task.verificationMsgId,
        buildVerificationText(task, lang),
        { reply_markup: buildVerificationKeyboard(task.id, lang, task) },
      ).catch(() => undefined);
    }
    await answerCallbackQuery(callbackQueryId);
  }
}

/** Notify the task author when a manager approves or rejects their task. */
async function notifyAuthor(
  task: TaskApproval,
  outcome: 'approved' | 'rejected',
  managerLang: Lang,
): Promise<void> {
  if (!task.authorTelegramId) return;
  // Skip if the author is a manager/admin (they already see the card)
  const author = await db.sharedUser.findUnique({ where: { telegramId: task.authorTelegramId } });
  if (author?.role === 'MANAGER' || author?.role === 'ADMIN') return;

  const lang = (author?.language as Lang | undefined) ?? managerLang;
  const key = outcome === 'approved' ? 'verify.approved_notice' : 'verify.rejected_notice';
  const chatId = task.sourceChatId ?? task.authorTelegramId;
  await sendMessage(chatId, t(key, lang, { title: task.title })).catch(() => undefined);
}

// ── Task view context (userId → taskId for Reply Keyboard actions) ────────────

export const taskViewContext = new Map<bigint, number>();

export function buildTaskActionsReplyKeyboard(
  task: { wsProjectId: string | null; wsAssigneeEmail: string | null },
  lang: Lang,
): Record<string, unknown> {
  return {
    keyboard: [
      [
        { text: t('approval.btn_approve', lang) },
        { text: t('approval.btn_edit', lang) },
        { text: t('approval.btn_reject', lang) },
      ],
      [
        { text: t(task.wsProjectId ? 'approval.btn_change_project' : 'approval.btn_select_project', lang) },
        { text: t(task.wsAssigneeEmail ? 'approval.btn_change_assignee' : 'approval.btn_select_assignee', lang) },
      ],
      [{ text: t('menu.btn_tasks', lang) }],
    ],
    resize_keyboard: true,
  };
}

// ── Field-by-field edit state ─────────────────────────────────────────────────

type FieldEditState =
  | { mode: 'menu'; taskId: number }
  | { mode: 'input'; taskId: number; field: 'title' | 'description' | 'dateEnd' };

export const pendingFieldEdits = new Map<bigint, FieldEditState>();

export function buildEditSubmenuKeyboard(lang: Lang): Record<string, unknown> {
  return {
    keyboard: [
      [{ text: t('approval.btn_edit_title', lang) }, { text: t('approval.btn_edit_desc', lang) }],
      [{ text: t('approval.btn_edit_date', lang) }],
      [{ text: t('nav.btn_back', lang) }],
    ],
    resize_keyboard: true,
  };
}

function parseDate(input: string): string | null {
  if (/^\d{4}-\d{2}-\d{2}$/.test(input)) {
    const d = new Date(input);
    return isNaN(d.getTime()) ? null : input;
  }
  const m = input.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
  if (m) {
    const iso = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    const d = new Date(iso);
    return isNaN(d.getTime()) ? null : iso;
  }
  return null;
}

export async function applyFieldEdit(
  taskId: number,
  field: 'title' | 'description' | 'dateEnd',
  value: string,
  lang: Lang,
): Promise<boolean> {
  const trimmed = value.trim();
  let updateData: Record<string, string | null>;

  if (field === 'title') {
    if (!trimmed) return false;
    updateData = { title: trimmed };
  } else if (field === 'description') {
    updateData = { description: trimmed === '-' ? null : trimmed };
  } else {
    if (trimmed === '-') {
      updateData = { dateEnd: null };
    } else {
      const date = parseDate(trimmed);
      if (!date) return false;
      updateData = { dateEnd: date };
    }
  }

  const updated = await db.taskApproval.update({ where: { id: taskId }, data: updateData });
  await Promise.allSettled(
    (await db.taskApprovalNotification.findMany({ where: { approvalId: taskId } })).map((n) =>
      editMessageText(n.recipientTelegramId, n.messageId, buildCardText(updated, lang), {
        reply_markup: buildKeyboard(updated.id, lang, !!updated.wsProjectId, !!updated.wsAssigneeEmail),
      }),
    ),
  );
  return true;
}

// ── Callback handlers ─────────────────────────────────────────────────────────

export async function handleApprovalCallback(
  callbackQueryId: string,
  data: string,
  fromId: bigint,
): Promise<void> {
  const lang = await getAdminLang();
  const parts = data.split(':');
  const action = parts[1];
  const taskId = Number(parts[2]);

  const task = await db.taskApproval.findUnique({ where: { id: taskId } });
  if (!task) {
    await answerCallbackQuery(callbackQueryId, t('approval.not_found', lang));
    return;
  }
  if (task.status !== 'PENDING') {
    if (
      task.status === 'DRAFT' &&
      task.authorTelegramId === fromId &&
      (action === 'editcancel' || action === 'editclear')
    ) {
      // DRAFT task author editing — fall through
    } else {
      await answerCallbackQuery(callbackQueryId, t('approval.already_processed', lang));
      return;
    }
  }

  const reviewer = await db.sharedUser.findUnique({ where: { telegramId: fromId } });

  if (action === 'approve') {
    if (!task.wsProjectId) {
      await answerCallbackQuery(callbackQueryId, t('approval.no_project', lang));
      return;
    }
    try {
      await createTask({
        projectId: task.wsProjectId,
        title: task.title,
        description: task.description ?? undefined,
        assigneeEmail: task.wsAssigneeEmail ?? undefined,
        dateStart: task.dateStart ?? undefined,
        dateEnd: task.dateEnd ?? undefined,
        priority: task.priority ?? undefined,
      });
      await db.taskApproval.update({
        where: { id: taskId },
        data: { status: 'APPROVED', reviewedBy: reviewer?.id, reviewedAt: new Date() },
      });
      await updateAllCards(taskId, buildCardText(task, lang) + t('approval.approved_label', lang));
      await answerCallbackQuery(callbackQueryId, t('approval.approved_toast', lang));
      await notifyAuthor(task, 'approved', lang);
    } catch (err) {
      await answerCallbackQuery(callbackQueryId, t('approval.ws_error', lang));
      throw err;
    }
  } else if (action === 'reject') {
    await db.taskApproval.update({
      where: { id: taskId },
      data: { status: 'REJECTED', reviewedBy: reviewer?.id, reviewedAt: new Date() },
    });
    await updateAllCards(taskId, buildCardText(task, lang) + t('approval.rejected_label', lang));
    await answerCallbackQuery(callbackQueryId, t('approval.rejected_toast', lang));
    await notifyAuthor(task, 'rejected', lang);
  } else if (action === 'edit') {
    pendingFieldEdits.set(fromId, { mode: 'menu', taskId });
    await sendMessage(fromId, t('approval.edit_menu_title', lang, { id: taskId }), {
      reply_markup: buildEditSubmenuKeyboard(lang),
    });
    await answerCallbackQuery(callbackQueryId);
  } else if (action === 'editcancel') {
    pendingFieldEdits.set(fromId, { mode: 'menu', taskId });
    await sendMessage(fromId, t('approval.edit_menu_title', lang, { id: taskId }), {
      reply_markup: buildEditSubmenuKeyboard(lang),
    });
    await answerCallbackQuery(callbackQueryId);
  } else if (action === 'editclear') {
    const field = parts[3] as 'description' | 'dateEnd';
    pendingFieldEdits.delete(fromId);
    await applyFieldEdit(taskId, field, '-', lang);
    const clearedTask = await db.taskApproval.findUnique({ where: { id: taskId } });
    if (clearedTask) {
      if (clearedTask.status === 'DRAFT') {
        if (clearedTask.sourceChatId && clearedTask.verificationMsgId) {
          await editMessageText(
            clearedTask.sourceChatId,
            clearedTask.verificationMsgId,
            buildVerificationText(clearedTask, lang),
            { reply_markup: buildVerificationKeyboard(clearedTask.id, lang, clearedTask) },
          ).catch(() => undefined);
        }
        await sendMessage(fromId, t('approval.field_cleared', lang), {
          reply_markup: { remove_keyboard: true },
        }).catch(() => undefined);
      } else {
        const result = await sendMessage(fromId, buildCardText(clearedTask, lang), {
          reply_markup: buildTaskActionsReplyKeyboard(clearedTask, lang),
        });
        taskViewContext.set(fromId, taskId);
        await db.taskApprovalNotification.upsert({
          where: { approvalId_recipientTelegramId: { approvalId: taskId, recipientTelegramId: fromId } },
          update: { messageId: result.message_id },
          create: { approvalId: taskId, recipientTelegramId: fromId, messageId: result.message_id },
        });
      }
    }
    await answerCallbackQuery(callbackQueryId, t('approval.field_cleared', lang));
  } else if (action === 'pickproject') {
    await performPickProject(taskId, fromId, lang);
    await answerCallbackQuery(callbackQueryId);
  } else if (action === 'pickassignee') {
    await performPickAssignee(taskId, fromId, lang);
    await answerCallbackQuery(callbackQueryId);
  } else if (action === 'card') {
    const notification = await db.taskApprovalNotification.findUnique({
      where: { approvalId_recipientTelegramId: { approvalId: taskId, recipientTelegramId: fromId } },
    });
    if (notification) {
      await editMessageReplyMarkup(
        fromId,
        notification.messageId,
        buildKeyboard(taskId, lang, !!task.wsProjectId, !!task.wsAssigneeEmail),
      );
    }
    await answerCallbackQuery(callbackQueryId);
  }
}

