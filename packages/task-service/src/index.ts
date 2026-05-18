import 'dotenv/config';
import Fastify from 'fastify';
import { eventsRoutes } from './routes/events';
import { apiRoutes } from './routes/api';
import { startScheduler } from './scheduler';
import { getMe, setMyCommands, setChatMenuButton } from './telegram';
import { setBotInfo } from './handlers/message';
import { config } from './config';
import { getSettings } from './settings';
import { refreshCache } from './worksection';

const PORT = Number(process.env.PORT ?? 3001);

const app = Fastify({ logger: true });

app.get('/health', async () => ({ status: 'ok' }));
app.register(eventsRoutes, { prefix: '/events' });
app.register(apiRoutes, { prefix: '/api' });

async function boot() {
  // Resolve bot identity for mention detection
  try {
    const me = await getMe();
    setBotInfo(me.username, me.id);
    app.log.info(`Bot identity: @${me.username} (id=${me.id})`);
  } catch (err) {
    app.log.warn({ err }, 'Could not fetch bot info — mention detection disabled');
  }

  // Register bot command menu
  try {
    const publicCommands = [
      { command: 'start', description: 'Welcome / Menu' },
      { command: 'menu', description: 'Open menu' },
      { command: 'language', description: 'Switch language (uk / en)' },
    ];
    const managerCommands = [
      ...publicCommands,
      { command: 'tasks', description: 'Pending approval queue' },
      { command: 'team', description: 'Admins and managers' },
      { command: 'chats', description: 'Observed group chats' },
      { command: 'pending', description: 'Unassigned users' },
      { command: 'sync', description: 'Re-sync roles from Worksection' },
    ];
    const adminCommands = [
      ...managerCommands,
      { command: 'setup', description: 'Configure bot (WS, AI, schedule)' },
    ];

    await setMyCommands(publicCommands);
    await setMyCommands(adminCommands, { type: 'chat', chat_id: Number(config.adminTelegramId) });

    // Register manager commands for all MANAGER-role users
    const { db } = await import('@tg-team-assistant/shared');
    const managers = await db.sharedUser.findMany({
      where: { role: 'MANAGER' },
      select: { telegramId: true },
    });
    for (const m of managers) {
      await setMyCommands(managerCommands, { type: 'chat', chat_id: Number(m.telegramId) }).catch(() => undefined);
    }

    // Enable the menu button (shows command list when tapped)
    await setChatMenuButton(undefined, { type: 'commands' });

    app.log.info('Bot commands registered');
  } catch (err) {
    app.log.warn({ err }, 'Could not register bot commands');
  }

  // Warm up Worksection cache if credentials are available
  try {
    const settings = await getSettings();
    if (settings.wsDomain && settings.wsAdminKey) {
      await refreshCache();
      app.log.info('Worksection cache refreshed');
    }
  } catch (err) {
    app.log.warn({ err }, 'Could not refresh Worksection cache on startup');
  }

  // Start nightly scan scheduler
  await startScheduler();

  await app.listen({ port: PORT, host: '0.0.0.0' });
}

boot().catch((err) => {
  console.error('Fatal startup error:', err);
  process.exit(1);
});
