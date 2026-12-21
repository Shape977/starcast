import { describe, expect, it } from 'vitest';
import {
  calculateBirthSigns,
  calculateSunLongitude,
  julianDay,
  localWallTimeToUtc,
  lookupCity,
} from '../src/core/astronomy.js';
import { StarcastError } from '../src/core/errors.js';

describe('astronomy', () => {
  it('computes Vernal Equinox 2000-03-20 07:35 UTC near 0° Aries', () => {
    const jd = julianDay(new Date('2000-03-20T07:35:00Z'));
    const lon = calculateSunLongitude(jd);
    const distFromZero = Math.min(lon, 360 - lon);
    expect(distFromZero).toBeLessThan(0.1);
  });

  it('computes Summer Solstice 2000-06-21 01:48 UTC near 90° Cancer', () => {
    const jd = julianDay(new Date('2000-06-21T01:48:00Z'));
    const lon = calculateSunLongitude(jd);
    expect(Math.abs(lon - 90)).toBeLessThan(0.1);
  });

  it('resolves cusp dates accurately when exact time is supplied', () => {
    const earlyLibra = calculateBirthSigns({ birth: '1995-10-23 02:00', city: '上海' });
    expect(earlyLibra.sun).toBe('天秤座');

    const lateScorpio = calculateBirthSigns({ birth: '1995-10-24 22:00', city: '上海' });
    expect(lateScorpio.sun).toBe('天蝎座');
  });

  it('places Ascendant near Aries at sunrise on the Vernal Equinox in Shanghai', () => {
    // 2000-03-20 06:00 CST is ~3 minutes before exact sunrise (Asc ≈ 358.85° Pisces, near cusp)
    const pre = calculateBirthSigns({ birth: '2000-03-20 06:00', city: '上海' });
    expect(pre.rising).toBe('双鱼座');
    expect(pre.rising_near_cusp).toBe(true);

    // 2000-03-21 06:05 CST is just after sunrise on the day after equinox: Sun & Rising both Aries!
    const res = calculateBirthSigns({ birth: '2000-03-21 06:05', city: '上海' });
    expect(res.sun).toBe('白羊座');
    expect(res.rising).toBe('白羊座');
    expect(res.location_used).toBe('上海');
    expect(res.tz_used).toBe('Asia/Shanghai');
  });

  it('respects China historical DST (1986-1991 UTC+9)', () => {
    const utc = localWallTimeToUtc(1988, 6, 15, 12, 0, 'Asia/Shanghai');
    expect(utc.toISOString()).toBe('1988-06-15T03:00:00.000Z');
  });

  it('looks up cities with aliases and rejects unknown cities cleanly', () => {
    expect(lookupCity('上海市')?.name).toBe('上海');
    expect(lookupCity('shanghai')?.name).toBe('上海');
    expect(lookupCity('New York')?.tz).toBe('America/New_York');

    try {
      calculateBirthSigns({ birth: '1995-11-05 14:30', city: '不存在的小城' });
      expect.unreachable('expected unknown city to throw');
    } catch (e) {
      expect(e).toBeInstanceOf(StarcastError);
      expect((e as StarcastError).code).toBe('INVALID_SIGN');
    }
  });

  it('supports explicit lat/lng/tz coordinates', () => {
    const res = calculateBirthSigns({
      birth: '2000-03-21 06:05',
      lat: 31.23,
      lng: 121.47,
      tz: '+08:00',
    });
    expect(res.rising).toBe('白羊座');
    expect(res.location_used).toBe('31.23, 121.47');
  });

  it('handles date-only birth strings by falling back to sun-only calculation', () => {
    const res = calculateBirthSigns({ birth: '1995-11-05' });
    expect(res.sun).toBe('天蝎座');
    expect(res.rising).toBeNull();

    expect(() => calculateBirthSigns({ birth: '1995-10-23' })).toThrowError(StarcastError);
  });
});
