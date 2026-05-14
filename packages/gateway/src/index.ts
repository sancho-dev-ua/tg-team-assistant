import 'dotenv/config';
import { Bot } from 'grammy';
import { router } from './router';

const token = process.env.TELEGRAM_BOT_TOKEN;
if (!token) throw new Error('TELEGRAM_BOT_TOKEN is required');

const bot = new Bot(token);

bot.use(router);

bot.catch((err) => {
  console.error('Gateway error:', err);
});

bot.start({ drop_pending_updates: true });
console.log('Gateway started');
