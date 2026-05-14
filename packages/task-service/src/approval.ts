import type { TaskApproval } from '@prisma/client';
import { db } from '@tg-team-assistant/shared';
import type { Lang } from '@tg-team-assistant/shared';
import { config } from './config';
import { sendMessage, editMessageText, answerCallbackQuery } from './telegram';
import { createTask } from './worksection';
import { t } from './i18n';

// ── Language helper ───────────────────────────────────────────────────────────

export async function getAdminLang(): Promise<Lang> {
  const admin = await db.sharedUser.findUnique({ where: { telegramId: config.adminTelegramId } });
  return (admin?.language as Lang | undefined) ?? 'uk';
}

// ── Approval card ─────────────────────────────────────────────────────────────

function buildCardText(task: TaskApproval, lang: Lang = 'uk'): string {
  const sourceKey = `approval.source.${task.sourceType.toLowerCase()}`;
  const lines = [
    `<b>${t('approval.new_task', lang)} #${task.id}</b>`,
    `<i>${t(sourceKey, lang)}</i>`,
    '',
    `<b>${t('approval.title', lang)}:</b> ${task.title}`,
  ];
  if (task.wsProjectName) lines.push(`<b>${t('approval.project', lang)}:</b> ${task.wsProjectName}`);
  if (task.wsAssigneeName) lines.push(`<b>${t('approval.assignee', lang)}:</b> ${task.wsAssigneeName}`);
  if (task.dateEnd) lines.push(`<b>${t('approval.due_date', lang)}:</b> ${task.dateEnd}`);
  if (task.description) lines.push(`\n<b>${t('approval.description', lang)}:</b>\n${task.description}`);
  if (task.aiConfidence != null) {
    lines.push(`\n<i>AI: ${Math.round(task.aiConfidence * 100)}%</i>`);
  }
  return lines.join('\n');
}

function buildKeyboard(taskId: number, lang: Lang = 'uk') {
  return {
    inline_keyboard: [
      [
        { text: t('approval.btn_approve', lang), callback_data: `task:approve:${taskId}` },
        { text: t('approval.btn_edit', lang), callback_data: `task:edit:${taskId}` },
        { text: t('approval.btn_reject', lang), callback_data: `task:reject:${taskId}` },
      ],
    ],
  };
}

export async function sendApprovalCard(task: TaskApproval): Promise<void> {
  const lang = await getAdminLang();
  const result = await sendMessage(config.adminTelegramId, buildCardText(task, lang), {
    reply_markup: buildKeyboard(task.id, lang),
  });
  await db.taskApproval.update({
    where: { id: task.id },
    data: { approvalMsgId: result.message_id },
  });
}

// ── Pending edits (in-memory, single-admin setup) ────────────────────────────

// adminChatId (number) → taskApproval.id
export const pendingEdits = new Map<number, number>();

// ── Callback handlers ─────────────────────────────────────────────────────────

export async function handleApprovalCallback(
  callbackQueryId: string,
  data: string,
  fromId: bigint,
): Promise<void> {
  const lang = await getAdminLang();
  const [, action, idStr] = data.split(':');
  const taskId = Number(idStr);

  const task = await db.taskApproval.findUnique({ where: { id: taskId } });
  if (!task) {
    await answerCallbackQuery(callbackQueryId, t('approval.not_found', lang));
    return;
  }
  if (task.status !== 'PENDING') {
    await answerCallbackQuery(callbackQueryId, t('approval.already_processed', lang));
    return;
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
      if (task.approvalMsgId) {
        await editMessageText(
          config.adminTelegramId,
          task.approvalMsgId,
          buildCardText(task, lang) + t('approval.approved_label', lang),
        );
      }
      await answerCallbackQuery(callbackQueryId, t('approval.approved_toast', lang));
    } catch (err) {
      await answerCallbackQuery(callbackQueryId, t('approval.ws_error', lang));
      throw err;
    }
  } else if (action === 'reject') {
    await db.taskApproval.update({
      where: { id: taskId },
      data: { status: 'REJECTED', reviewedBy: reviewer?.id, reviewedAt: new Date() },
    });
    if (task.approvalMsgId) {
      await editMessageText(
        config.adminTelegramId,
        task.approvalMsgId,
        buildCardText(task, lang) + t('approval.rejected_label', lang),
      );
    }
    await answerCallbackQuery(callbackQueryId, t('approval.rejected_toast', lang));
  } else if (action === 'edit') {
    pendingEdits.set(Number(config.adminTelegramId), taskId);
    await sendMessage(
      config.adminTelegramId,
      t('approval.edit_prompt', lang, { id: taskId }),
      { reply_markup: { force_reply: true, selective: true } },
    );
    await answerCallbackQuery(callbackQueryId);
  }
}

export async function applyEdit(adminChatId: bigint, text: string): Promise<boolean> {
  const taskId = pendingEdits.get(Number(adminChatId));
  if (taskId == null) return false;

  pendingEdits.delete(Number(adminChatId));

  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const newTitle = lines[0];
  if (!newTitle) return false;

  const updateData: Record<string, unknown> = {
    title: newTitle,
    description: lines[1] ?? null,
  };

  if (lines[2]) {
    const proj = await db.taskWsProjectCache.findUnique({ where: { wsId: lines[2] } });
    if (proj) {
      updateData.wsProjectId = proj.wsId;
      updateData.wsProjectName = proj.name;
    }
  }

  const lang = await getAdminLang();
  const updated = await db.taskApproval.update({ where: { id: taskId }, data: updateData });

  if (updated.approvalMsgId) {
    await editMessageText(
      config.adminTelegramId,
      updated.approvalMsgId,
      buildCardText(updated, lang),
      { reply_markup: buildKeyboard(updated.id, lang) },
    );
  }

  return true;
}
