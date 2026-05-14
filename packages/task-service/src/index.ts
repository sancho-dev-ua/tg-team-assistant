import 'dotenv/config';
import Fastify from 'fastify';
import { eventsRoutes } from './routes/events';
import { apiRoutes } from './routes/api';

const PORT = Number(process.env.PORT ?? 3001);

const app = Fastify({ logger: true });

app.get('/health', async () => ({ status: 'ok' }));
app.register(eventsRoutes, { prefix: '/events' });
app.register(apiRoutes, { prefix: '/api' });

app.listen({ port: PORT, host: '0.0.0.0' }, (err) => {
  if (err) {
    app.log.error(err);
    process.exit(1);
  }
});
