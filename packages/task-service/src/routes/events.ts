import { FastifyInstance } from 'fastify';
import type { TelegramUpdate } from '@tg-team-assistant/shared';
import { handleDm } from '../handlers/dm';
import { handleForward } from '../handlers/forward';
import { handleMention } from '../handlers/mention';
import { storeMessage } from '../handlers/message-store';
import { handleCallback } from '../handlers/callback';
import { handleChatMember } from '../handlers/chat-member';
import { config } from '../config';

const BOT_USERNAME_LOWER = (process.env.BOT_USERNAME ?? '').toLowerCase();

function isMention(update: TelegramUpdate): boolean {
  const msg = update.message as
    | { text?: string; entities?: Array<{ type: string }> }
    | undefined;
  return (
    !!msg?.entities?.some((e) => e.type === 'mention') &&
    !!(msg.text ?? '').toLowerCase().includes(BOT_USERNAME_LOWER)
  );
}

function isForward(update: TelegramUpdate): boolean {
  const msg = update.message as
    | { forward_from?: unknown; forward_from_chat?: unknown; forward_sender_name?: string }
    | undefined;
  return !!(msg?.forward_from ?? msg?.forward_from_chat ?? msg?.forward_sender_name);
}

function isDm(update: TelegramUpdate): boolean {
  const msg = update.message as { chat?: { type: string } } | undefined;
  return msg?.chat?.type === 'private';
}

function assertSecret(req: { headers: Record<string, unknown> }): boolean {
  return req.headers['x-internal-secret'] === config.internalSecret;
}

export async function eventsRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', async (req, reply) => {
    if (!assertSecret(req)) {
      reply.code(401).send({ error: 'Unauthorized' });
    }
  });

  app.post('/message', async (req, reply) => {
    const body = req.body as { update: TelegramUpdate };
    const update = body.update;

    // Always store group messages for nightly scan
    void storeMessage(update);

    if (isDm(update)) {
      void handleDm(update);
    } else if (isForward(update)) {
      void handleForward(update);
    } else if (isMention(update)) {
      void handleMention(update);
    }

    reply.send({ ok: true });
  });

  app.post('/callback', async (req, reply) => {
    const body = req.body as { update: TelegramUpdate };
    void handleCallback(body.update);
    reply.send({ ok: true });
  });

  app.post('/chat_member', async (req, reply) => {
    const body = req.body as { update: TelegramUpdate };
    void handleChatMember(body.update);
    reply.send({ ok: true });
  });
}
