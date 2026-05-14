import 'dotenv/config';
import Fastify from 'fastify';
import { eventsRoutes } from './routes/events';
import { apiRoutes } from './routes/api';
import { startScheduler } from './scheduler';
import { getMe } from './telegram';
import { setBotInfo } from './handlers/message';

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

  // Start nightly scan scheduler
  await startScheduler();

  await app.listen({ port: PORT, host: '0.0.0.0' });
}

boot().catch((err) => {
  console.error('Fatal startup error:', err);
  process.exit(1);
});
