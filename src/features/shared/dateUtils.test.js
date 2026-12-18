import { describe, expect, it } from 'vitest';
import { getCalendarDateKey, getCalendarToday } from './dateUtils';

describe('Asia/Kolkata calendar dates', () => {
  it('uses the configured timezone rather than the browser timezone at day boundaries', () => {
    expect(getCalendarDateKey(new Date('2026-03-01T20:00:00.000Z'))).toBe('2026-03-02');
    expect(getCalendarDateKey(new Date('2026-03-01T17:59:59.000Z'))).toBe('2026-03-01');
  });

  it('returns a local-noon date object to keep date-only arithmetic stable', () => {
    const date = getCalendarToday(new Date('2026-02-28T20:00:00.000Z'));
    expect(date.getFullYear()).toBe(2026);
    expect(date.getMonth()).toBe(2);
    expect(date.getDate()).toBe(1);
    expect(date.getHours()).toBe(12);
  });
});
