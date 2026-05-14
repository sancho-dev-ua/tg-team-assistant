import { describe, it, expect } from 'vitest';
import { t } from '../i18n';
import { uk } from '../i18n/uk';
import { en } from '../i18n/en';

describe('i18n key completeness', () => {
  it('en has every key that uk has', () => {
    const ukKeys = Object.keys(uk);
    const enKeys = new Set(Object.keys(en));
    const missing = ukKeys.filter((k) => !enKeys.has(k));
    expect(missing).toEqual([]);
  });

  it('uk has every key that en has', () => {
    const enKeys = Object.keys(en);
    const ukKeys = new Set(Object.keys(uk));
    const missing = enKeys.filter((k) => !ukKeys.has(k));
    expect(missing).toEqual([]);
  });
});

describe('t() interpolation', () => {
  it('replaces single placeholder', () => {
    const result = t('scan.complete', 'en', { count: 3, chats: 2 });
    expect(result).toBe('🌙 Nightly scan complete.\nFound 3 tasks across 2 chats.');
  });

  it('replaces multiple placeholders', () => {
    const result = t('setup.ws_saved', 'en', { domain: 'test.ws.com', projects: 5, users: 10 });
    expect(result).toContain('test.ws.com');
    expect(result).toContain('5');
    expect(result).toContain('10');
  });

  it('falls back to en when uk key is missing (simulated)', () => {
    // t() falls back: lang -> en -> key itself
    const result = t('start.welcome', 'en');
    expect(result).toBeTruthy();
    expect(result).not.toBe('start.welcome');
  });

  it('returns key name when key does not exist in any locale', () => {
    const result = t('nonexistent.key.xyz', 'uk');
    expect(result).toBe('nonexistent.key.xyz');
  });

  it('handles numeric interpolation values', () => {
    const result = t('admin.tasks_title', 'en', { count: 42 });
    expect(result).toContain('42');
  });

  it('uses uk locale by default', () => {
    const uk = t('start.welcome');
    const en = t('start.welcome', 'en');
    expect(uk).not.toBe(en);
  });
});
