import { db } from '@tg-team-assistant/shared';
import { config } from './config';

export type AIProvider = 'anthropic' | 'openai';

export interface RuntimeSettings {
  wsDomain: string;
  wsAdminKey: string;
  wsManagerRoles: string[];  // WS role values that map to bot MANAGER
  aiProvider: AIProvider;
  aiModel: string;
  aiApiKey: string;
  scanCronExpr: string;
  timezone: string;
}

type UpdatePayload = Partial<
  Omit<RuntimeSettings, 'aiProvider' | 'wsManagerRoles'> & {
    aiProvider?: string;
    wsManagerRoles?: string[];
  }
>;

function resolveAI(dbProvider: string | null | undefined, dbKey: string | null | undefined): { provider: AIProvider; key: string; model: string } {
  // DB wins when it has both provider and key
  if (dbProvider && dbKey) {
    const p = dbProvider as AIProvider;
    return { provider: p, key: dbKey, model: p === 'openai' ? config.openaiModel : config.claudeModel };
  }
  // Env fallback: prefer AI_PROVIDER, then whichever key is present
  const preferred = config.aiProvider;
  const preferredKey = preferred === 'openai' ? config.openaiApiKey : config.anthropicApiKey;
  if (preferredKey) {
    return { provider: preferred, key: preferredKey, model: preferred === 'openai' ? config.openaiModel : config.claudeModel };
  }
  const fallback: AIProvider = preferred === 'openai' ? 'anthropic' : 'openai';
  const fallbackKey = fallback === 'openai' ? config.openaiApiKey : config.anthropicApiKey;
  return { provider: fallback, key: fallbackKey, model: fallback === 'openai' ? config.openaiModel : config.claudeModel };
}

export async function getSettings(): Promise<RuntimeSettings> {
  const s = await db.botSettings.findUnique({ where: { id: 1 } }).catch(() => null);
  const ai = resolveAI(s?.aiProvider, s?.aiApiKey);

  return {
    wsDomain: s?.wsDomain || config.wsDomain,
    wsAdminKey: s?.wsAdminKey || config.wsAdminKey,
    wsManagerRoles: s?.wsManagerRoles ? JSON.parse(s.wsManagerRoles) as string[] : [],
    aiProvider: ai.provider,
    aiModel: s?.aiModel || ai.model,
    aiApiKey: ai.key,
    scanCronExpr: s?.scanCronExpr || '0 20 * * *',
    timezone: s?.timezone || config.timezone,
  };
}

export async function updateSettings(data: UpdatePayload): Promise<void> {
  const { wsManagerRoles, ...rest } = data;
  const dbData = {
    ...rest,
    ...(wsManagerRoles !== undefined ? { wsManagerRoles: JSON.stringify(wsManagerRoles) } : {}),
  };
  await db.botSettings.upsert({
    where: { id: 1 },
    update: dbData,
    create: { id: 1, ...dbData },
  });
}
