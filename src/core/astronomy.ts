import rawCities from '../data/cities.json' with { type: 'json' };
import { StarcastError } from './errors.js';
import type { ZodiacSign } from './types.js';
import { signFromBirthday, ZODIAC_LIST } from './zodiac.js';

export interface CityMeta {
  name: string;
  aliases: string[];
  lat: number;
  lng: number;
  tz: string;
}

export const CITIES: readonly CityMeta[] = rawCities as CityMeta[];

export interface ParsedBirthDateTime {
  year: number;
  month: number;
  day: number;
  hour?: number;
  minute?: number;
}

export interface BirthSignCalculation {
  sun: ZodiacSign;
  sun_degree: number | null;
  sun_near_cusp: boolean;
  rising: ZodiacSign | null;
  rising_degree: number | null;
  rising_near_cusp: boolean;
  location_used: string | null;
  tz_used: string | null;
  utc_time: string | null;
}

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

function mod360(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

export function lookupCity(query: string): CityMeta | null {
  const cleaned = query.trim().toLowerCase();
  if (!cleaned) return null;
  const stripped = cleaned.replace(/(?:特别行政区|市|省)$/, '');
  for (const c of CITIES) {
    if (c.name.toLowerCase() === cleaned || c.name.toLowerCase() === stripped) {
      return c;
    }
    if (c.aliases.some((a) => a.toLowerCase() === cleaned || a.toLowerCase() === stripped)) {
      return c;
    }
  }
  return null;
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const d = new Date(Date.UTC(year, month - 1, day));
  return d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day;
}

export function parseBirthDateTime(input: string): ParsedBirthDateTime {
  const s = input.trim();
  const full = s.match(
    /^(\d{4})[-/年](\d{1,2})[-/月](\d{1,2})日?(?:[\sT]+(\d{1,2})(?::|时|点)(\d{1,2})分?)?$/,
  );
  if (!full) {
    throw new StarcastError(
      'INVALID_SIGN',
      `无法解析出生日期时间: "${input}"。请使用 "YYYY-MM-DD HH:mm"、"YYYY年M月D日 H点M分" 或 "YYYY-MM-DD" 格式。`,
      { input },
    );
  }
  const year = Number(full[1]);
  const month = Number(full[2]);
  const day = Number(full[3]);
  if (!isValidCalendarDate(year, month, day)) {
    throw new StarcastError('INVALID_SIGN', `无效的阳历日期: ${year}-${month}-${day}。`, { input });
  }
  if (full[4] === undefined) {
    return { year, month, day };
  }
  const hour = Number(full[4]);
  const minute = Number(full[5]);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) {
    throw new StarcastError('INVALID_SIGN', `无效的出生时间: ${full[4]}:${full[5]}。`, { input });
  }
  return { year, month, day, hour, minute };
}

function parseFixedOffsetMinutes(tz: string): number | null {
  const s = tz.trim().toUpperCase();
  if (s === 'Z' || s === 'UTC' || s === 'GMT') return 0;
  const m = s.match(/^(?:UTC|GMT)?([+-])(\d{1,2})(?::?(\d{2}))?$/);
  if (!m) return null;
  const sign = m[1] === '-' ? -1 : 1;
  const hours = Number(m[2]);
  const mins = Number(m[3] ?? '0');
  if (hours > 14 || mins > 59) return null;
  return sign * (hours * 60 + mins);
}

function getIanaOffsetMinutes(ianaTz: string, utcDate: Date): number {
  let formatter: Intl.DateTimeFormat;
  try {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: ianaTz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });
  } catch {
    throw new StarcastError('INVALID_SIGN', `无法识别的时区: "${ianaTz}"。`, { tz: ianaTz });
  }
  const parts = formatter.formatToParts(utcDate);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? '0');
  const h = get('hour') === 24 ? 0 : get('hour');
  const asUtcMs = Date.UTC(get('year'), get('month') - 1, get('day'), h, get('minute'), get('second'));
  return Math.round((asUtcMs - utcDate.getTime()) / 60_000);
}

export function localWallTimeToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  tz: string,
): Date {
  const wallMs = Date.UTC(year, month - 1, day, hour, minute, 0);
  const fixedOffset = parseFixedOffsetMinutes(tz);
  if (fixedOffset !== null) {
    return new Date(wallMs - fixedOffset * 60_000);
  }
  // 2-pass fixed-point resolution handles historical DST transitions accurately (e.g. China 1986-1991 UTC+9)
  const off1 = getIanaOffsetMinutes(tz, new Date(wallMs));
  const guess1 = new Date(wallMs - off1 * 60_000);
  const off2 = getIanaOffsetMinutes(tz, guess1);
  return new Date(wallMs - off2 * 60_000);
}

export function julianDay(utc: Date): number {
  let y = utc.getUTCFullYear();
  let m = utc.getUTCMonth() + 1;
  const d =
    utc.getUTCDate() +
    utc.getUTCHours() / 24 +
    utc.getUTCMinutes() / 1440 +
    utc.getUTCSeconds() / 86400;
  if (m <= 2) {
    y -= 1;
    m += 12;
  }
  const a = Math.floor(y / 100);
  const b = 2 - a + Math.floor(a / 4);
  return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + d + b - 1524.5;
}

/** Apparent solar ecliptic longitude in degrees [0, 360) per Meeus Ch. 25. */
export function calculateSunLongitude(jd: number): number {
  const t = (jd - 2451545.0) / 36525.0;
  const l0 = mod360(280.46646 + 36000.76983 * t + 0.0003032 * t * t);
  const m = mod360(357.52911 + 35999.05029 * t - 0.0001537 * t * t);
  const mRad = m * DEG2RAD;
  const c =
    (1.914602 - 0.004817 * t - 0.000014 * t * t) * Math.sin(mRad) +
    (0.019993 - 0.000101 * t) * Math.sin(2 * mRad) +
    0.000289 * Math.sin(3 * mRad);
  const trueLong = l0 + c;
  const omega = 125.04 - 1934.136 * t;
  const apparentLong = trueLong - 0.00569 - 0.00478 * Math.sin(omega * DEG2RAD);
  return mod360(apparentLong);
}

/** Ascendant (rising sign) ecliptic longitude in degrees [0, 360). East longitude positive. */
export function calculateAscendantLongitude(jd: number, latDeg: number, lngDeg: number): number {
  const t = (jd - 2451545.0) / 36525.0;
  const epsDeg = 23.4392911 - 0.0130042 * t - 1.64e-7 * t * t + 5.04e-7 * t * t * t;
  const gmst = mod360(
    280.46061837 +
      360.98564736629 * (jd - 2451545.0) +
      0.000387933 * t * t -
      (t * t * t) / 38710000,
  );
  const lstRad = mod360(gmst + lngDeg) * DEG2RAD;
  const epsRad = epsDeg * DEG2RAD;
  const latRad = latDeg * DEG2RAD;

  const y = Math.cos(lstRad);
  const x = -(Math.sin(lstRad) * Math.cos(epsRad) + Math.tan(latRad) * Math.sin(epsRad));
  return mod360(Math.atan2(y, x) * RAD2DEG);
}

export function longitudeToSign(deg: number): {
  sign: ZodiacSign;
  degreeInSign: number;
  nearCusp: boolean;
} {
  const norm = mod360(deg);
  const idx = Math.floor(norm / 30) % 12;
  const degreeInSign = Number((norm % 30).toFixed(2));
  const nearCusp = degreeInSign < 1.5 || degreeInSign > 28.5;
  return {
    sign: ZODIAC_LIST[idx].name,
    degreeInSign,
    nearCusp,
  };
}

export function calculateBirthSigns(opts: {
  birth: string;
  city?: string;
  lat?: number;
  lng?: number;
  tz?: string;
}): BirthSignCalculation {
  const parsed = parseBirthDateTime(opts.birth);

  // Resolve location & timezone
  let lat: number | undefined;
  let lng: number | undefined;
  let tz: string = opts.tz?.trim() || 'Asia/Shanghai';
  let locationUsed: string | null = null;

  const hasExplicitCoords = opts.lat !== undefined || opts.lng !== undefined;
  if (hasExplicitCoords) {
    if (opts.lat === undefined || opts.lng === undefined) {
      throw new StarcastError('INVALID_SIGN', '指定经纬度时必须同时提供 --lat 和 --lng。');
    }
    if (!Number.isFinite(opts.lat) || opts.lat < -66 || opts.lat > 66) {
      throw new StarcastError('INVALID_SIGN', `纬度超出计算范围 (-66..66): ${opts.lat}`);
    }
    if (!Number.isFinite(opts.lng) || opts.lng < -180 || opts.lng > 180) {
      throw new StarcastError('INVALID_SIGN', `经度超出有效范围 (-180..180): ${opts.lng}`);
    }
    lat = opts.lat;
    lng = opts.lng;
    locationUsed = `${opts.lat}, ${opts.lng}`;
  } else if (opts.city && opts.city.trim()) {
    const city = lookupCity(opts.city);
    if (!city) {
      throw new StarcastError(
        'INVALID_SIGN',
        `未内置城市 "${opts.city}" 的坐标。请传邻近大城市，或使用 --lat --lng --tz 指定经纬度与时区。`,
        { city: opts.city },
      );
    }
    lat = city.lat;
    lng = city.lng;
    if (!opts.tz?.trim()) tz = city.tz;
    locationUsed = city.name;
  }

  // Date-only fallback: cannot calculate rising sign; cusp dates raise AMBIGUOUS_BIRTHDAY
  if (parsed.hour === undefined || parsed.minute === undefined) {
    const mmdd = `${String(parsed.month).padStart(2, '0')}-${String(parsed.day).padStart(2, '0')}`;
    const sun = signFromBirthday(mmdd);
    return {
      sun,
      sun_degree: null,
      sun_near_cusp: false,
      rising: null,
      rising_degree: null,
      rising_near_cusp: false,
      location_used: locationUsed,
      tz_used: null,
      utc_time: null,
    };
  }

  const utc = localWallTimeToUtc(
    parsed.year,
    parsed.month,
    parsed.day,
    parsed.hour,
    parsed.minute,
    tz,
  );
  const jd = julianDay(utc);
  const sunRes = longitudeToSign(calculateSunLongitude(jd));

  let rising: ZodiacSign | null = null;
  let risingDegree: number | null = null;
  let risingNearCusp = false;

  if (lat !== undefined && lng !== undefined) {
    const ascRes = longitudeToSign(calculateAscendantLongitude(jd, lat, lng));
    rising = ascRes.sign;
    risingDegree = ascRes.degreeInSign;
    risingNearCusp = ascRes.nearCusp;
  }

  return {
    sun: sunRes.sign,
    sun_degree: sunRes.degreeInSign,
    sun_near_cusp: sunRes.nearCusp,
    rising,
    rising_degree: risingDegree,
    rising_near_cusp: risingNearCusp,
    location_used: locationUsed,
    tz_used: tz,
    utc_time: utc.toISOString(),
  };
}
