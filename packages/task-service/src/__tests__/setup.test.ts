import { describe, it, expect } from 'vitest';
import { cronToTime } from '../handlers/setup';

describe('cronToTime()', () => {
  it('converts a valid daily cron to HH:MM', () => {
    expect(cronToTime('0 20 * * *')).toBe('20:00');
    expect(cronToTime('30 9 * * *')).toBe('09:30');
    expect(cronToTime('5 0 * * *')).toBe('00:05');
  });

  it('zero-pads hours and minutes', () => {
    expect(cronToTime('5 8 * * *')).toBe('08:05');
    expect(cronToTime('0 0 * * *')).toBe('00:00');
  });

  it('returns null for non-daily cron (dom/mon/dow set)', () => {
    expect(cronToTime('0 20 1 * *')).toBeNull();
    expect(cronToTime('0 20 * 6 *')).toBeNull();
    expect(cronToTime('0 20 * * 1')).toBeNull();
  });

  it('returns null for invalid hour', () => {
    expect(cronToTime('0 24 * * *')).toBeNull();
    expect(cronToTime('0 99 * * *')).toBeNull();
  });

  it('returns null for invalid minute', () => {
    expect(cronToTime('60 20 * * *')).toBeNull();
  });

  it('returns null for wrong number of parts', () => {
    expect(cronToTime('0 20 * *')).toBeNull();
    expect(cronToTime('0 20 * * * *')).toBeNull();
    expect(cronToTime('')).toBeNull();
  });

  it('returns null for non-numeric fields', () => {
    expect(cronToTime('x 20 * * *')).toBeNull();
    expect(cronToTime('0 xx * * *')).toBeNull();
  });
});
