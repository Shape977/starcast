import { describe, expect, it } from 'vitest';
import {
  matchesPeriodTitle,
  parseWeekRangeFromTitle,
  resolveAutoPeriods,
  titleMatchesBlogger,
} from '../src/core/periods.js';

describe('resolveAutoPeriods', () => {
  it('resolves week + year in late December', () => {
    expect(resolveAutoPeriods(new Date(2026, 11, 21))).toEqual(['week', 'year']);
  });

  it('resolves week + month + year in early January', () => {
    expect(resolveAutoPeriods(new Date(2027, 0, 3))).toEqual(['week', 'month', 'year']);
  });

  it('resolves week + month on days 1-10 of other months', () => {
    expect(resolveAutoPeriods(new Date(2026, 4, 5))).toEqual(['week', 'month']);
  });

  it('resolves week only mid-month', () => {
    expect(resolveAutoPeriods(new Date(2026, 2, 15))).toEqual(['week']);
  });
});

describe('parseWeekRangeFromTitle', () => {
  it('handles normal same-year week ranges', () => {
    const r = parseWeekRangeFromTitle('Alex大叔十二星座本周运势（12.21-12.27）', new Date(2026, 11, 21));
    expect(r).toEqual({
      start: '2026-12-21',
      end: '2026-12-27',
      dateRange: '12.21-12.27',
      periodKey: 'week:2026-12-21_12-27',
    });
  });

  it('handles Chinese month/day week ranges', () => {
    const r = parseWeekRangeFromTitle('本周运势（12月21日-12月27日）', new Date(2026, 11, 21));
    expect(r?.periodKey).toBe('week:2026-12-21_12-27');
  });

  it('handles cross-year week ranges queried on Dec 29 and Jan 2', () => {
    const onDec29 = parseWeekRangeFromTitle('一周星座运势（12.28-1.3）', new Date(2026, 11, 29));
    expect(onDec29).toEqual({
      start: '2026-12-28',
      end: '2027-01-03',
      dateRange: '12.28-1.3',
      periodKey: 'week:2026-12-28_01-03',
    });

    const onJan2 = parseWeekRangeFromTitle('一周星座运势（12.28-1.3）', new Date(2027, 0, 2));
    expect(onJan2).toEqual({
      start: '2026-12-28',
      end: '2027-01-03',
      dateRange: '12.28-1.3',
      periodKey: 'week:2026-12-28_01-03',
    });
  });
});

describe('matchesPeriodTitle', () => {
  const monDec21 = new Date(2026, 11, 21);

  it('matches Alex weekly and Mafada Thu-Wed weekly on Monday Dec 21', () => {
    expect(matchesPeriodTitle('Alex大叔十二星座本周运势（12.21-12.27）', 'week', monDec21)).toEqual({
      matched: true,
      periodKey: 'week:2026-12-21_12-27',
      dateRange: '12.21-12.27',
    });
    expect(matchesPeriodTitle('玛法达一周星座运势（12.17-12.23）', 'week', monDec21)).toEqual({
      matched: true,
      periodKey: 'week:2026-12-17_12-23',
      dateRange: '12.17-12.23',
    });
  });

  it('allows Pandora weekly tarot horoscope while excluding daily/love/zodiac-animal titles', () => {
    expect(
      matchesPeriodTitle('Pandora占星小巫一周星座塔罗运势（12.21-12.27）', 'week', monDec21).matched,
    ).toBe(true);
    expect(matchesPeriodTitle('蓝蓝占星十二星座一周感情运势（12.19-12.25）', 'week', monDec21).matched).toBe(false);
    expect(matchesPeriodTitle('星座女神每日星座运势2026年12月21日', 'week', monDec21).matched).toBe(false);
    expect(matchesPeriodTitle('熊神进12生肖一周运势（12.21-12.27）', 'week', monDec21).matched).toBe(false);
    expect(matchesPeriodTitle('Alex大叔十二星座本周运势（12.14-12.20）', 'week', monDec21).matched).toBe(false);
  });

  it('matches monthly horoscopes and supports --next', () => {
    expect(matchesPeriodTitle('苏珊米勒2026年12月星座运势', 'month', monDec21)).toEqual({
      matched: true,
      periodKey: 'month:2026-12',
      dateRange: '2026年12月',
    });
    expect(matchesPeriodTitle('Alex大叔2027年1月星座运势', 'month', monDec21, { next: true })).toEqual({
      matched: true,
      periodKey: 'month:2027-01',
      dateRange: '2027年1月',
    });
    expect(matchesPeriodTitle('新月许愿指导：2026年12月9日射手座新月指导说明', 'month', monDec21).matched).toBe(false);
  });

  it('matches annual horoscopes defaulting to next year in Nov/Dec', () => {
    expect(matchesPeriodTitle('Alex大叔2027年十二星座年度运势', 'year', monDec21)).toEqual({
      matched: true,
      periodKey: 'year:2027',
      dateRange: '2027年',
    });
    expect(
      matchesPeriodTitle('2027红羊年能量指南：十二星座专属开运小技巧', 'year', monDec21).matched,
    ).toBe(true);
    expect(matchesPeriodTitle('2027年十二生肖运势大剧透！', 'year', monDec21).matched).toBe(false);
    expect(matchesPeriodTitle('苏珊米勒2026年12月星座运势', 'year', monDec21, { year: 2026 }).matched).toBe(false);
  });

  it('matches blogger aliases case-insensitively', () => {
    expect(titleMatchesBlogger('星座女神：本周星座运势（12.21-12.27）', ['星座女神', '莫小奇'])).toBe(true);
    expect(titleMatchesBlogger('alex大叔2026年12月星座运势', ['Alex大叔', 'Alex'])).toBe(true);
  });
});
