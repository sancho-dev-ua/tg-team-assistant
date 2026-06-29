import 'dotenv/config';
import Fastify from 'fastify';
import { eventsRoutes } from './routes/events';
import { apiRoutes } from './routes/api';
import { startNightlyScanner } from './schedulers/nightly-scan';
import { db } from '@tg-team-assistant/shared';

const PORT = Number(process.env.PORT ?? 3001);

const app = Fastify({ logger: true });

app.get('/health', async () => ({ status: 'ok' }));
app.register(eventsRoutes, { prefix: '/events' });
app.register(apiRoutes, { prefix: '/api' });

app.listen({ port: PORT, host: '0.0.0.0' }, async (err) => {
  if (err) {
    app.log.error(err);
    process.exit(1);
  }

  // Start nightly scheduler (cron from DB settings or env default)
  try {
    const settings = await db.botSettings.findUnique({ where: { id: 1 } });
    startNightlyScanner(settings?.scanCronExpr ?? '0 20 * * *');
  } catch {
    startNightlyScanner('0 20 * * *');
  }
});
