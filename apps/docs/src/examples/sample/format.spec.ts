import { describe, expect, it } from 'vitest';

import { STILL_EPOCH } from '../../still';
import {
  formatCompact,
  formatDate,
  formatMoney,
  formatMoneyCompact,
  formatMonth,
  formatPercent,
  formatRelative,
  formatShortDate,
  formatTime,
  formatWeekday
} from './format';

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** The strings an example shows, for fixed inputs, on any machine and in any time zone. */
describe('the sample formatters', () => {
  it('show money from cents', () => {
    expect(formatMoney(4800)).toBe('$48.00');
    expect(formatMoney(123456)).toBe('$1,234.56');
    expect(formatMoney(0)).toBe('$0.00');
    expect(formatMoneyCompact(1240000)).toBe('$12.4K');
  });

  it('show compact numbers and percentages', () => {
    expect(formatCompact(950)).toBe('950');
    expect(formatCompact(1240)).toBe('1.2K');
    expect(formatCompact(2400000)).toBe('2.4M');
    expect(formatPercent(0.423)).toBe('42%');
    expect(formatPercent(0.4231, 1)).toBe('42.3%');
  });

  it('show dates and times in UTC, with plain spaces', () => {
    expect(formatDate(STILL_EPOCH)).toBe('Sep 1, 2026');
    expect(formatShortDate(STILL_EPOCH)).toBe('Sep 1');
    expect(formatMonth(STILL_EPOCH)).toBe('Sep');
    expect(formatWeekday(STILL_EPOCH)).toBe('Tue');
    expect(formatTime(STILL_EPOCH)).toBe('12:00 PM');
    expect(formatTime(STILL_EPOCH + 6 * HOUR + 30 * MINUTE)).toBe('6:30 PM');
  });

  it('show relative time against the now they are given', () => {
    const now = STILL_EPOCH;
    expect(formatRelative(now - 20 * 1000, now)).toBe('just now');
    expect(formatRelative(now - 14 * MINUTE, now)).toBe('14 min ago');
    expect(formatRelative(now - 2 * HOUR - 5 * MINUTE, now)).toBe('2 h ago');
    expect(formatRelative(now - 3 * DAY, now)).toBe('3 d ago');
    expect(formatRelative(now - 10 * DAY, now)).toBe('Aug 22');
    expect(formatRelative(now + 2 * HOUR, now)).toBe('in 2 h');
  });
});
