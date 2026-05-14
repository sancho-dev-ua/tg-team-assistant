import cron from 'node-cron';
import { db } from '@tg-team-assistant/shared';
import { config } from './config';
import { extractTasksBatch } from './ai';
import { sendApprovalCard, getAdminLang } from './approval';
import { sendMessage } from './telegram';
import { refreshCache } from './worksection';
import { t } from './i18n';

const DEFAULT_CRON = '0 20 * * *';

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

export async function startScheduler(): Promise<void> {
  let cronExpr = DEFAULT_CRON;

  try {
    const settings = await db.botSettings.findUnique({ where: { id: 1 } });
    if (settings?.scanCronExpr) cronExpr = settings.scanCronExpr;
  } catch {
    // DB not ready yet — fall through to default
  }

  if (!cron.validate(cronExpr)) {
    console.warn(`[scheduler] Invalid cron "${cronExpr}", using default`);
    cronExpr = DEFAULT_CRON;
  }

  cron.schedule(
    cronExpr,
    () => { runNightlyScan().catch((err) => console.error('[scheduler] Scan error:', err)); },
    { timezone: config.timezone },
  );

  console.log(`[scheduler] Nightly scan scheduled: ${cronExpr} (${config.timezone})`);
}
