import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import type { Update } from 'grammy/types';
import { handleMessage } from '../handlers/message';
import { handleCallback } from '../handlers/callback';
import { handleChatMember } from '../handlers/chat-member';

const INTERNAL_SECRET = process.env.INTERNAL_SECRET ?? '';

type EventBody = { update: Update };

export async function eventsRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', async (req: FastifyRequest, reply: FastifyReply) => {
    if (req.headers['x-internal-secret'] !== INTERNAL_SECRET) {
      await reply.code(401).send({ error: 'Unauthorized' });
    }
  });

  app.post('/message', async (req: FastifyRequest<{ Body: EventBody }>, reply: FastifyReply) => {
    handleMessage(req.body.update).catch((err) => app.log.error({ err }, 'handleMessage error'));
    await reply.send({ ok: true });
  });

  app.post('/callback', async (req: FastifyRequest<{ Body: EventBody }>, reply: FastifyReply) => {
    handleCallback(req.body.update).catch((err) => app.log.error({ err }, 'handleCallback error'));
    await reply.send({ ok: true });
  });

  app.post('/chat_member', async (req: FastifyRequest<{ Body: EventBody }>, reply: FastifyReply) => {
    handleChatMember(req.body.update).catch((err) => app.log.error({ err }, 'handleChatMember error'));
    await reply.send({ ok: true });
  });
}
