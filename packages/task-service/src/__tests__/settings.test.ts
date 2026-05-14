import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock the shared db before importing settings
vi.mock('@tg-team-assistant/shared', () => ({
  db: {
    botSettings: {
      findUnique: vi.fn(),
    },
  },
}));

// Mock config
vi.mock('../config', () => ({
  config: {
    wsDomain: 'env.worksection.com',
    wsAdminKey: 'env-ws-key',
    aiProvider: 'anthropic',
    anthropicApiKey: 'env-anthropic-key',
    claudeModel: 'claude-haiku-4-5-20251001',
    openaiApiKey: 'env-openai-key',
    openaiModel: 'gpt-4o-mini',
    timezone: 'Europe/Kyiv',
    adminTelegramId: BigInt(12345),
    telegramToken: 'token',
    internalSecret: 'secret',
    port: 3001,
    apiEnabled: false,
    apiSecret: '',
  },
}));

import { getSettings } from '../settings';
import { db } from '@tg-team-assistant/shared';

const mockFindUnique = vi.mocked(db.botSettings.findUnique);

beforeEach(() => {
  mockFindUnique.mockReset();
});

describe('getSettings() fallback logic', () => {
  it('falls back to env vars when DB returns null', async () => {
    mockFindUnique.mockResolvedValue(null);
    const s = await getSettings();
    expect(s.wsDomain).toBe('env.worksection.com');
    expect(s.wsAdminKey).toBe('env-ws-key');
    expect(s.aiProvider).toBe('anthropic');
    expect(s.aiModel).toBe('claude-haiku-4-5-20251001');
    expect(s.aiApiKey).toBe('env-anthropic-key');
    expect(s.scanCronExpr).toBe('0 20 * * *');
    expect(s.timezone).toBe('Europe/Kyiv');
  });

  it('DB values override env vars when present', async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    mockFindUnique.mockResolvedValue({
      id: 1,
      wsDomain: 'db.worksection.com',
      wsAdminKey: 'db-ws-key',
      aiProvider: 'anthropic',
      aiModel: 'claude-sonnet-4-6',
      aiApiKey: 'db-anthropic-key',
      scanCronExpr: '0 8 * * 1-5',
      timezone: 'UTC',
    } as any);
    const s = await getSettings();
    expect(s.wsDomain).toBe('db.worksection.com');
    expect(s.wsAdminKey).toBe('db-ws-key');
    expect(s.aiModel).toBe('claude-sonnet-4-6');
    expect(s.aiApiKey).toBe('db-anthropic-key');
    expect(s.scanCronExpr).toBe('0 8 * * 1-5');
    expect(s.timezone).toBe('UTC');
  });

  it('uses openai model from env when provider is openai and DB model is null', async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    mockFindUnique.mockResolvedValue({
      id: 1,
      wsDomain: null,
      wsAdminKey: null,
      aiProvider: 'openai',
      aiModel: null,
      aiApiKey: null,
      scanCronExpr: '0 20 * * *',
      timezone: 'Europe/Kyiv',
    } as any);
    const s = await getSettings();
    expect(s.aiProvider).toBe('openai');
    expect(s.aiModel).toBe('gpt-4o-mini');
    expect(s.aiApiKey).toBe('env-openai-key');
  });

  it('falls back gracefully when DB throws', async () => {
    mockFindUnique.mockRejectedValue(new Error('DB unreachable'));
    const s = await getSettings();
    expect(s.wsDomain).toBe('env.worksection.com');
  });
});
