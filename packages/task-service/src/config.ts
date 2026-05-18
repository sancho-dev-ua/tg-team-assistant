export const config = {
  telegramToken: process.env.TELEGRAM_BOT_TOKEN ?? '',
  adminTelegramId: BigInt(process.env.ADMIN_TELEGRAM_ID ?? '0'),
  internalSecret: process.env.INTERNAL_SECRET ?? '',
  // AI provider
  aiProvider: (process.env.AI_PROVIDER ?? 'anthropic') as 'anthropic' | 'openai',
  // Anthropic
  anthropicApiKey: process.env.ANTHROPIC_API_KEY ?? '',
  claudeModel: process.env.CLAUDE_MODEL ?? 'claude-haiku-4-5-20251001',
  // OpenAI
  openaiApiKey: process.env.OPENAI_API_KEY ?? '',
  openaiModel: process.env.OPENAI_MODEL ?? 'gpt-4o-mini',
  // Worksection
  wsDomain: process.env.WS_DOMAIN ?? '',
  wsAdminKey: process.env.WS_ADMIN_KEY ?? '',
  port: Number(process.env.PORT ?? 3001),
  apiEnabled: process.env.API_ENABLED === 'true',
  apiSecret: process.env.API_SECRET ?? '',
  timezone: process.env.TZ ?? 'Europe/Kyiv',
  logoUrl: process.env.BOT_LOGO_URL ?? '',
} as const;
