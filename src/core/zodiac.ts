import { StarcastError } from './errors.js';
import type { ZodiacSign } from './types.js';

export interface ZodiacMeta {
  name: ZodiacSign;
  short: string;
  en: string;
  pinyin: string;
  start: [number, number]; // [month, day] inclusive
  end: [number, number]; // [month, day] inclusive
}

export const ZODIAC_LIST: readonly ZodiacMeta[] = [
  { name: '白羊座', short: '白羊', en: 'aries', pinyin: 'baiyang', start: [3, 21], end: [4, 19] },
  { name: '金牛座', short: '金牛', en: 'taurus', pinyin: 'jinniu', start: [4, 20], end: [5, 20] },
  { name: '双子座', short: '双子', en: 'gemini', pinyin: 'shuangzi', start: [5, 21], end: [6, 21] },
  { name: '巨蟹座', short: '巨蟹', en: 'cancer', pinyin: 'juxie', start: [6, 22], end: [7, 22] },
  { name: '狮子座', short: '狮子', en: 'leo', pinyin: 'shizi', start: [7, 23], end: [8, 22] },
  { name: '处女座', short: '处女', en: 'virgo', pinyin: 'chunv', start: [8, 23], end: [9, 22] },
  { name: '天秤座', short: '天秤', en: 'libra', pinyin: 'tiancheng', start: [9, 23], end: [10, 23] },
  { name: '天蝎座', short: '天蝎', en: 'scorpio', pinyin: 'tianxie', start: [10, 24], end: [11, 22] },
  { name: '射手座', short: '射手', en: 'sagittarius', pinyin: 'sheshou', start: [11, 23], end: [12, 21] },
  { name: '摩羯座', short: '摩羯', en: 'capricorn', pinyin: 'mojie', start: [12, 22], end: [1, 19] },
  { name: '水瓶座', short: '水瓶', en: 'aquarius', pinyin: 'shuiping', start: [1, 20], end: [2, 18] },
  { name: '双鱼座', short: '双鱼', en: 'pisces', pinyin: 'shuangyu', start: [2, 19], end: [3, 20] },
] as const;

const ALIAS_MAP = new Map<string, ZodiacSign>();
for (const z of ZODIAC_LIST) {
  ALIAS_MAP.set(z.name, z.name);
  ALIAS_MAP.set(z.short, z.name);
  ALIAS_MAP.set(z.en, z.name);
  ALIAS_MAP.set(z.pinyin, z.name);
}
// Common alternate spellings / typos
ALIAS_MAP.set('天平', '天秤座');
ALIAS_MAP.set('天平座', '天秤座');
ALIAS_MAP.set('魔羯', '摩羯座');
ALIAS_MAP.set('魔羯座', '摩羯座');
ALIAS_MAP.set('人马', '射手座');
ALIAS_MAP.set('人马座', '射手座');
ALIAS_MAP.set('宝瓶', '水瓶座');
ALIAS_MAP.set('宝瓶座', '水瓶座');

const PINYIN_TO_SIGN = new Map<string, ZodiacSign>(
  ZODIAC_LIST.map((z) => [z.pinyin, z.name]),
);

const SIGN_TO_PINYIN = new Map<ZodiacSign, string>(
  ZODIAC_LIST.map((z) => [z.name, z.pinyin]),
);

export function normalizeSign(input: string): ZodiacSign {
  const cleaned = input.trim().toLowerCase().replace(/\s+/g, '');
  if (!cleaned) {
    throw new StarcastError('INVALID_SIGN', `Invalid zodiac sign: "${input}"`);
  }
  const hit = ALIAS_MAP.get(cleaned);
  if (hit) return hit;

  // Also try exact Chinese lookup (in case of trailing punctuation)
  const trimmed = cleaned.replace(/[座。，,！!]+$/, '');
  const hit2 = ALIAS_MAP.get(trimmed);
  if (hit2) return hit2;

  throw new StarcastError(
    'INVALID_SIGN',
    `无法识别的星座: "${input}"。请输入标准十二星座名称（如：天蝎座 / 天蝎 / scorpio）。`,
    { input },
  );
}

export function getSignPinyin(sign: ZodiacSign): string {
  return SIGN_TO_PINYIN.get(sign) ?? '';
}

export function getSignByPinyin(pinyin: string): ZodiacSign | null {
  return PINYIN_TO_SIGN.get(pinyin.toLowerCase()) ?? null;
}

const DAYS_IN_MONTH = [0, 31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

const CUSP_CANDIDATES = new Map<string, [ZodiacSign, ZodiacSign]>();
// Each boundary between previous sign's end day and next sign's start day
for (let i = 0; i < ZODIAC_LIST.length; i++) {
  const prev = ZODIAC_LIST[(i + ZODIAC_LIST.length - 1) % ZODIAC_LIST.length];
  const curr = ZODIAC_LIST[i];
  const prevKey = `${String(prev.end[0]).padStart(2, '0')}-${String(prev.end[1]).padStart(2, '0')}`;
  const currKey = `${String(curr.start[0]).padStart(2, '0')}-${String(curr.start[1]).padStart(2, '0')}`;
  CUSP_CANDIDATES.set(prevKey, [prev.name, curr.name]);
  CUSP_CANDIDATES.set(currKey, [prev.name, curr.name]);
}

function parseMonthDay(input: string): { month: number; day: number } {
  const s = input.trim();
  let match = s.match(/^(?:\d{4}[-/年])?(\d{1,2})[-/月](\d{1,2})日?$/);
  if (!match) {
    throw new StarcastError(
      'INVALID_SIGN',
      `无法解析生日日期: "${input}"。请使用 MM-DD、YYYY-MM-DD 或 M月D日 格式。`,
      { input },
    );
  }
  const month = Number(match[1]);
  const day = Number(match[2]);
  if (month < 1 || month > 12 || day < 1 || day > DAYS_IN_MONTH[month]) {
    throw new StarcastError(
      'INVALID_SIGN',
      `无效的阳历日期: ${month}月${day}日。`,
      { input, month, day },
    );
  }
  return { month, day };
}

export function signFromBirthday(input: string): ZodiacSign {
  const { month, day } = parseMonthDay(input);
  const mmdd = `${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const cusp = CUSP_CANDIDATES.get(mmdd);
  if (cusp) {
    throw new StarcastError(
      'AMBIGUOUS_BIRTHDAY',
      `生日 ${mmdd} 位于星座交界日（可能是 ${cusp[0]} 或 ${cusp[1]}，因年份而异），请使用 --sun 明确指定星座。`,
      { birthday: mmdd, candidates: cusp },
    );
  }

  const md = month * 100 + day;
  for (const z of ZODIAC_LIST) {
    const start = z.start[0] * 100 + z.start[1];
    const end = z.end[0] * 100 + z.end[1];
    if (start <= end) {
      if (md >= start && md <= end) return z.name;
    } else {
      // Capricorn wraps Dec -> Jan
      if (md >= start || md <= end) return z.name;
    }
  }

  throw new StarcastError('INVALID_SIGN', `无法根据生日计算星座: ${mmdd}`);
}
