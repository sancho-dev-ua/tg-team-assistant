import { FastifyInstance } from 'fastify';

const INTERNAL_SECRET = process.env.INTERNAL_SECRET ?? '';

function assertSecret(req: { headers: Record<string, unknown> }): boolean {
  return req.headers['x-internal-secret'] === INTERNAL_SECRET;
}

export async function eventsRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', async (req, reply) => {
    if (!assertSecret(req)) {
      reply.code(401).send({ error: 'Unauthorized' });
    }
  });

  app.post('/message', async (req, reply) => {
    // TODO: dispatch to dm / forward / mention / message-store handlers
    reply.send({ ok: true });
  });

  app.post('/callback', async (req, reply) => {
    // TODO: dispatch to approval handler
    reply.send({ ok: true });
  });

  app.post('/chat_member', async (req, reply) => {
    // TODO: dispatch to group-join handler
    reply.send({ ok: true });
  });
}
