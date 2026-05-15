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

export async function getSettings(): Promise<RuntimeSettings> {
  const s = await db.botSettings.findUnique({ where: { id: 1 } }).catch(() => null);
  const provider = (s?.aiProvider ?? config.aiProvider) as AIProvider;

  return {
    wsDomain: s?.wsDomain || config.wsDomain,
    wsAdminKey: s?.wsAdminKey || config.wsAdminKey,
    wsManagerRoles: s?.wsManagerRoles ? JSON.parse(s.wsManagerRoles) as string[] : [],
    aiProvider: provider,
    aiModel: s?.aiModel || (provider === 'openai' ? config.openaiModel : config.claudeModel),
    aiApiKey: s?.aiApiKey || (provider === 'openai' ? config.openaiApiKey : config.anthropicApiKey),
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
