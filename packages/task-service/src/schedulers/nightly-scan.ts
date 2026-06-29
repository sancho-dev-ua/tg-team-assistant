import cron from 'node-cron';
import { db } from '@tg-team-assistant/shared';
import { extractTasksFromBatch } from '../services/ai';
import { sendApprovalMessage } from '../services/approval';
import { getProjectTasks } from '../services/worksection';

async function runScan(): Promise<void> {
  const observedChats = await db.sharedChat.findMany({ where: { isObserved: true } });
  if (!observedChats.length) return;

  let totalTasks = 0;

  for (const chat of observedChats) {
    const since = chat.lastScannedAt ?? new Date(Date.now() - 24 * 60 * 60 * 1000);

    const messages = await db.taskIncomingMessage.findMany({
      where: {
        chatId: chat.telegramChatId,
        receivedAt: { gte: since },
        processed: false,
      },
      orderBy: { receivedAt: 'asc' },
      take: 200,
    });

    if (!messages.length) continue;

    const tasks = await extractTasksFromBatch(
      messages.map((m: { text: string; fromName: string | null }) => ({
        text: m.text,
        fromName: m.fromName ?? undefined,
      })),
    );

    // Dedup: fetch existing WS task titles for this project
    let existingTitles: string[] = [];
    if (chat.wsProjectId) {
      existingTitles = await getProjectTasks(chat.wsProjectId).catch(() => []);
    }
    const existingLower = new Set(existingTitles.map((t) => t.toLowerCase()));

    for (const task of tasks) {
      if (existingLower.has(task.title.toLowerCase())) continue;

      const approval = await db.taskApproval.create({
        data: {
          title: task.title,
          description: task.description,
          dateEnd: task.dateEnd,
          priority: task.priority,
          aiConfidence: task.confidence,
          sourceType: 'NIGHTLY_SCAN',
          sourceChatId: chat.telegramChatId,
          sourceText: messages.map((m: { text: string }) => m.text).join(' ').slice(0, 500),
          wsProjectId: chat.wsProjectId ?? undefined,
          wsProjectName: chat.wsProjectName ?? undefined,
        },
      });

      await sendApprovalMessage(approval.id);
      totalTasks++;
    }

    // Mark messages processed and update lastScannedAt
    await db.taskIncomingMessage.updateMany({
      where: { id: { in: messages.map((m: { id: number; text: string }) => m.id) } },
      data: { processed: true },
    });

    await db.sharedChat.update({
      where: { id: chat.id },
      data: { lastScannedAt: new Date() },
    });
  }

  console.log(`Nightly scan complete: ${totalTasks} tasks proposed across ${observedChats.length} chats`);
}

export function startNightlyScanner(cronExpr = '0 20 * * *'): void {
  cron.schedule(cronExpr, () => {
    runScan().catch((err) => console.error('Nightly scan error:', err));
  });
  console.log(`Nightly scanner scheduled: ${cronExpr}`);
}
