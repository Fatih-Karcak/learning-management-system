import { describe, expect, it } from 'vitest';
import { fromLocalInput, relativeTime, serverDate, toLocalInput } from './api';

const istanbul = Intl.DateTimeFormat().resolvedOptions().timeZone === 'Europe/Istanbul';

describe('server dates', () => {
  it('reads zone-less legacy timestamps as UTC, like zoned ones', () => {
    expect(serverDate('2026-03-01T09:00:00').toISOString()).toBe('2026-03-01T09:00:00.000Z');
    expect(serverDate('2026-03-01 09:00:00.123').toISOString()).toBe('2026-03-01T09:00:00.123Z');
    expect(serverDate('2026-03-01T09:00:00Z').toISOString()).toBe('2026-03-01T09:00:00.000Z');
    expect(serverDate('2026-03-01T12:00:00+03:00').toISOString()).toBe('2026-03-01T09:00:00.000Z');
  });

  it('round-trips a deadline through the datetime-local input without drifting', () => {
    for (const iso of ['2026-03-01T09:00:00.000Z', '2026-10-25T21:30:00.000Z']) {
      expect(fromLocalInput(toLocalInput(iso))).toBe(iso);
    }
    expect(toLocalInput(null)).toBe('');
    expect(fromLocalInput('')).toBeNull();
    expect(fromLocalInput('not a date')).toBeNull();
  });

  it.runIf(istanbul)('shows Istanbul wall-clock time (UTC+3) in the input', () => {
    expect(toLocalInput('2026-03-01T09:00:00Z')).toBe('2026-03-01T12:00');
    expect(toLocalInput('2026-03-01T22:30:00')).toBe('2026-03-02T01:30');
    expect(fromLocalInput('2026-03-01T12:00')).toBe('2026-03-01T09:00:00.000Z');
  });

  it('describes relative times in whole units', () => {
    const now = Date.parse('2026-03-01T09:00:00Z');
    expect(relativeTime('2026-03-04T09:00:00Z', now)).toMatch(/3/);
    expect(relativeTime('2026-03-01T07:00:00Z', now)).toMatch(/2/);
    expect(relativeTime('2026-03-01T09:00:00Z', now)).not.toBe('');
  });
});
