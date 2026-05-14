import cron from 'node-cron';
import { db } from '@tg-team-assistant/shared';
import { config } from './config';
import { getSettings } from './settings';
import { extractTasksBatch } from './ai';
import { sendApprovalCard, getAdminLang } from './approval';
import { sendMessage } from './telegram';
import { refreshCache } from './worksection';
import { t } from './i18n';

const DEFAULT_CRON = '0 20 * * *';

// ── Nightly scan ──────────────────────────────────────────────────────────────

export async function runNightlyScan(): Promise<void> {
  console.log('[scheduler] Starting nightly scan');

  try {
    await refreshCache();
  } catch (err) {
    console.error('[scheduler] WS cache refresh failed:', err);
  }

  const chats = await db.sharedChat.findMany({ where: { isObserved: true } });
  if (chats.length === 0) {
    console.log('[scheduler] No observed chats, skipping');
    return;
  }

  let totalTasks = 0;

  for (const chat of chats) {
    const messages = await db.taskIncomingMessage.findMany({
      where: { chatId: chat.telegramChatId, processed: false },
      orderBy: { receivedAt: 'asc' },
      take: 200,
    });

    if (messages.length === 0) {
      await db.sharedChat.update({ where: { id: chat.id }, data: { lastScannedAt: new Date() } });
      continue;
    }

    let tasks;
    try {
      tasks = await extractTasksBatch(
        messages.map((m) => ({ text: m.text, fromName: m.fromName ?? undefined })),
      );
    } catch (err) {
      console.error(`[scheduler] AI batch failed for chat ${chat.telegramChatId}:`, err);
      continue;
    }

    for (const task of tasks) {
      if (!task.isTask || task.confidence < 0.5) continue;

      const sourceMsg = messages.find((m) =>
        task.sourceText ? m.text.includes(task.sourceText.slice(0, 30)) : false,
      );

      const approval = await db.taskApproval.create({
        data: {
          title: task.title,
          description: task.description,
          wsProjectId: task.projectId,
          wsProjectName: task.projectName,
          wsAssigneeEmail: task.assigneeEmail,
          wsAssigneeName: task.assigneeName,
          dateEnd: task.dateEnd,
          priority: task.priority,
          sourceType: 'NIGHTLY_SCAN',
          sourceChatId: chat.telegramChatId,
          sourceMessageId: sourceMsg?.messageId,
          sourceText: (task.sourceText ?? task.title).slice(0, 1000),
          aiConfidence: task.confidence,
        },
      });

      try {
        await sendApprovalCard(approval);
        totalTasks++;
      } catch (err) {
        console.error('[scheduler] Failed to send approval card:', err);
      }
    }

    await db.taskIncomingMessage.updateMany({
      where: { id: { in: messages.map((m) => m.id) } },
      data: { processed: true },
    });

    await db.sharedChat.update({ where: { id: chat.id }, data: { lastScannedAt: new Date() } });
  }

  if (totalTasks > 0) {
    const lang = await getAdminLang();
    await sendMessage(
      config.adminTelegramId,
      t('scan.complete', lang, { count: totalTasks, chats: chats.length }),
    ).catch(console.error);
  }

  console.log(`[scheduler] Scan complete — ${totalTasks} tasks queued`);
}

// ── Cron lifecycle ────────────────────────────────────────────────────────────

let currentTask: cron.ScheduledTask | null = null;

function scheduleScan(cronExpr: string, timezone: string): void {
  if (currentTask) {
    currentTask.stop();
    currentTask = null;
  }
  currentTask = cron.schedule(
    cronExpr,
    () => { runNightlyScan().catch((err) => console.error('[scheduler] Scan error:', err)); },
    { timezone },
  );
  console.log(`[scheduler] Scheduled: ${cronExpr} (${timezone})`);
}

export async function startScheduler(): Promise<void> {
  const settings = await getSettings();
  let cronExpr = settings.scanCronExpr || DEFAULT_CRON;

  if (!cron.validate(cronExpr)) {
    console.warn(`[scheduler] Invalid cron "${cronExpr}", using default`);
    cronExpr = DEFAULT_CRON;
  }

  scheduleScan(cronExpr, settings.timezone);
}

export function restartScheduler(cronExpr: string, timezone: string): void {
  if (!cron.validate(cronExpr)) throw new Error(`Invalid cron expression: "${cronExpr}"`);
  scheduleScan(cronExpr, timezone);
}
