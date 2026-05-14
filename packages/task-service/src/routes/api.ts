import { FastifyInstance } from 'fastify';

const API_SECRET = process.env.API_SECRET ?? '';
const API_ENABLED = process.env.API_ENABLED === 'true';

export async function apiRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', async (req, reply) => {
    if (!API_ENABLED) {
      reply.code(404).send({ error: 'Not found' });
      return;
    }
    const auth = (req.headers['authorization'] as string) ?? '';
    if (auth !== `Bearer ${API_SECRET}`) {
      reply.code(401).send({ error: 'Unauthorized' });
    }
  });

  // POST /api/tasks/submit
  app.post('/tasks/submit', async (_req, reply) => {
    // TODO: implement
    reply.send({ ok: true });
  });

  // GET /api/tasks/pending
  app.get('/tasks/pending', async (_req, reply) => {
    // TODO: implement
    reply.send({ tasks: [] });
  });

  // PATCH /api/tasks/:id
  app.patch('/tasks/:id', async (_req, reply) => {
    // TODO: implement
    reply.send({ ok: true });
  });
}
