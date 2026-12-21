import { describe, expect, it } from 'vitest';
import { StarcastError } from '../src/core/errors.js';
import { getSignPinyin, normalizeSign, signFromBirthday, ZODIAC_LIST } from '../src/core/zodiac.js';

describe('normalizeSign', () => {
  it('normalizes Chinese full, short, English, pinyin, and alternate names', () => {
    expect(normalizeSign('天蝎座')).toBe('天蝎座');
    expect(normalizeSign('天蝎')).toBe('天蝎座');
    expect(normalizeSign('scorpio')).toBe('天蝎座');
    expect(normalizeSign('SCORPIO')).toBe('天蝎座');
    expect(normalizeSign('tianxie')).toBe('天蝎座');
    expect(normalizeSign('天平')).toBe('天秤座');
    expect(normalizeSign('魔羯座')).toBe('摩羯座');
    expect(normalizeSign('宝瓶')).toBe('水瓶座');
    expect(normalizeSign('人马')).toBe('射手座');
  });

  it('rejects unknown or empty inputs with INVALID_SIGN', () => {
    for (const bad of ['', '   ', '蛇夫座', 'foobar']) {
      expect(() => normalizeSign(bad)).toThrowError(StarcastError);
      try {
        normalizeSign(bad);
      } catch (e) {
        expect((e as StarcastError).code).toBe('INVALID_SIGN');
      }
    }
  });

  it('maps pinyin for all 12 signs', () => {
    expect(ZODIAC_LIST).toHaveLength(12);
    expect(getSignPinyin('天蝎座')).toBe('tianxie');
    expect(getSignPinyin('双鱼座')).toBe('shuangyu');
  });
});

describe('signFromBirthday', () => {
  it('converts clear non-cusp birthdays across formats', () => {
    expect(signFromBirthday('11-05')).toBe('天蝎座');
    expect(signFromBirthday('1995-03-25')).toBe('白羊座');
    expect(signFromBirthday('1月5日')).toBe('摩羯座');
    expect(signFromBirthday('12/28')).toBe('摩羯座');
    expect(signFromBirthday('2-10')).toBe('水瓶座');
    expect(signFromBirthday('7-15')).toBe('巨蟹座');
  });

  it('throws AMBIGUOUS_BIRTHDAY on cusp boundary dates', () => {
    for (const cusp of ['10-23', '10-24', '03-20', '03-21', '12-21', '12-22', '01-19', '01-20']) {
      try {
        signFromBirthday(cusp);
        expect.unreachable(`expected ${cusp} to throw AMBIGUOUS_BIRTHDAY`);
      } catch (e) {
        expect(e).toBeInstanceOf(StarcastError);
        expect((e as StarcastError).code).toBe('AMBIGUOUS_BIRTHDAY');
      }
    }
  });

  it('throws INVALID_SIGN for invalid calendar dates', () => {
    for (const bad of ['13-01', '02-30', 'not-a-date', '00-10']) {
      try {
        signFromBirthday(bad);
        expect.unreachable(`expected ${bad} to throw INVALID_SIGN`);
      } catch (e) {
        expect(e).toBeInstanceOf(StarcastError);
        expect((e as StarcastError).code).toBe('INVALID_SIGN');
      }
    }
  });
});
