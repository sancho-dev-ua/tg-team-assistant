import { Composer, Context } from 'grammy';

const TASK_SERVICE_URL = process.env.TASK_SERVICE_URL ?? 'http://localhost:3001';
const INTERNAL_SECRET = process.env.INTERNAL_SECRET ?? '';

async function forward(path: string, update: unknown): Promise<void> {
  await fetch(`${TASK_SERVICE_URL}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Internal-Secret': INTERNAL_SECRET,
    },
    body: JSON.stringify({ update }),
  }).catch((err) => console.error(`Failed to forward to ${path}:`, err));
}

export const router = new Composer<Context>();

// Route callback_query by data prefix
router.on('callback_query', async (ctx) => {
  const data = ctx.callbackQuery.data ?? '';
  if (data.startsWith('task:')) {
    await forward('/events/callback', ctx.update);
  }
  // future: notify:, etc.
});

// Route all messages to task-service
router.on('message', async (ctx) => {
  await forward('/events/message', ctx.update);
});

// Route chat membership changes to task-service
router.on('my_chat_member', async (ctx) => {
  await forward('/events/chat_member', ctx.update);
});
