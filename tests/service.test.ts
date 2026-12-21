import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { StarcastError } from '../src/core/errors.js';
import { fetchHoroscopes } from '../src/core/service.js';
import { loadProfile, saveProfile } from '../src/core/storage.js';
import type { ArticleSummary, BloggerConfig, Period } from '../src/core/types.js';
import type { ParsedArticleContent, SourceAdapter } from '../src/sources/adapter.js';

function createFakeAdapter(
  articles: Record<string, ArticleSummary | null>,
  details: Record<string, ParsedArticleContent>,
): SourceAdapter {
  return {
    id: 'fake',
    baseUrl: 'https://example.test',
    checkReachable: async () => ({ ok: true, status: 200, message: 'OK' }),
    findArticle: async (blogger: BloggerConfig, period: Period) =>
      articles[`${blogger.id}:${period}`] ?? null,
    fetchArticleDetail: async (article, opts) => {
      const full = details[article.url];
      if (!full) throw new StarcastError('PARSE_FAILED', 'no detail');
      const signSections: ParsedArticleContent['signSections'] = {};
      const signUrls: ParsedArticleContent['signUrls'] = {};
      const missingSigns: ParsedArticleContent['missingSigns'] = [];
      for (const s of opts.targetSigns) {
        if (full.signSections[s]) {
          signSections[s] = full.signSections[s];
          signUrls[s] = full.signUrls[s] ?? article.url;
        } else {
          missingSigns.push(s);
        }
      }
      return {
        title: full.title,
        overview: full.overview,
        signSections,
        signUrls,
        missingSigns,
      };
    },
  };
}

describe('fetchHoroscopes service', () => {
  let tmpDir: string;
  const origHome = process.env.STARCAST_HOME;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'starcast-service-'));
    process.env.STARCAST_HOME = tmpDir;
  });

  afterEach(() => {
    if (origHome === undefined) delete process.env.STARCAST_HOME;
    else process.env.STARCAST_HOME = origHome;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('throws PROFILE_REQUIRED when no profile and no --signs', async () => {
    const adapter = createFakeAdapter({}, {});
    await expect(fetchHoroscopes({ period: 'week' }, { adapter })).rejects.toMatchObject({
      code: 'PROFILE_REQUIRED',
    });
  });

  it('keeps temporary --signs isolated from profile.json', async () => {
    saveProfile({
      sun: '天蝎座',
      rising: '天秤座',
      people: [{ label: '伴侣', sign: '双子座' }],
      bloggers: ['alex'],
      updated_at: '',
    });
    const adapter = createFakeAdapter(
      {
        'alex:week': {
          title: 'Alex本周',
          url: 'https://example.test/alex',
          bloggerId: 'alex',
          period: 'week',
          periodKey: 'week:2026-12-21_12-27',
        },
      },
      {
        'https://example.test/alex': {
          title: 'Alex本周',
          overview: '总述',
          signSections: { 白羊座: '白羊运势内容' },
          signUrls: {},
          missingSigns: [],
        },
      },
    );

    const res = await fetchHoroscopes({ period: 'week', signs: ['白羊'] }, { adapter });
    expect(res.target_signs).toEqual(['白羊座']);
    expect(res.profile_used).toBe(false);
    expect(loadProfile()?.sun).toBe('天蝎座');
  });

  it('excludes people by default and includes them only with includePeople or person', async () => {
    saveProfile({
      sun: '天蝎座',
      rising: '天秤座',
      people: [{ label: '伴侣', sign: '双子座' }],
      bloggers: ['alex'],
      updated_at: '',
    });
    const adapter = createFakeAdapter(
      {
        'alex:week': {
          title: 'Alex本周',
          url: 'https://example.test/alex',
          bloggerId: 'alex',
          period: 'week',
          periodKey: 'week:2026-12-21_12-27',
        },
      },
      {
        'https://example.test/alex': {
          title: 'Alex本周',
          overview: '总述',
          signSections: {
            天蝎座: '蝎',
            天秤座: '秤',
            双子座: '双',
          },
          signUrls: {},
          missingSigns: [],
        },
      },
    );

    const defRes = await fetchHoroscopes({ period: 'week' }, { adapter });
    expect(defRes.target_signs).toEqual(['天蝎座', '天秤座']);

    const withPeople = await fetchHoroscopes({ period: 'week', includePeople: true }, { adapter });
    expect(withPeople.target_signs).toEqual(['天蝎座', '天秤座', '双子座']);

    const partnerOnly = await fetchHoroscopes({ period: 'week', person: '伴侣' }, { adapter });
    expect(partnerOnly.target_signs).toEqual(['双子座']);
  });

  it('handles partial hub publish and catches up missing sign on next --only-new run', async () => {
    saveProfile({
      sun: '天蝎座',
      rising: '天秤座',
      people: [],
      bloggers: ['susan'],
      updated_at: '',
    });
    const hubUrl = 'https://example.test/susan-dec';
    const art: ArticleSummary = {
      title: '苏珊米勒2026年12月星座运势',
      url: hubUrl,
      bloggerId: 'susan',
      period: 'month',
      periodKey: 'month:2026-12',
    };

    // Dec 2: only Scorpio is published
    const dec2Adapter = createFakeAdapter(
      { 'susan:month': art },
      {
        [hubUrl]: {
          title: art.title,
          overview: '',
          signSections: { 天蝎座: '天蝎12月运势' },
          signUrls: { 天蝎座: 'https://example.test/tianxie' },
          missingSigns: ['天秤座'],
        },
      },
    );
    const run1 = await fetchHoroscopes(
      { period: 'month', onlyNew: true, markDelivered: true },
      { adapter: dec2Adapter },
    );
    expect(Object.keys(run1.items[0].sign_sections)).toEqual(['天蝎座']);
    expect(run1.skipped.some((s) => s.reason === 'SIGN_NOT_FOUND' && s.missing_signs?.includes('天秤座'))).toBe(true);

    // Dec 4: both Scorpio and Libra are now published -> --only-new should return ONLY Libra!
    const dec4Adapter = createFakeAdapter(
      { 'susan:month': art },
      {
        [hubUrl]: {
          title: art.title,
          overview: '',
          signSections: { 天蝎座: '天蝎12月运势', 天秤座: '天秤12月运势' },
          signUrls: {
            天蝎座: 'https://example.test/tianxie',
            天秤座: 'https://example.test/tiancheng',
          },
          missingSigns: [],
        },
      },
    );
    const run2 = await fetchHoroscopes(
      { period: 'month', onlyNew: true, markDelivered: true },
      { adapter: dec4Adapter },
    );
    expect(Object.keys(run2.items[0].sign_sections)).toEqual(['天秤座']);

    // Dec 5: all delivered -> skipped as ALREADY_DELIVERED
    const run3 = await fetchHoroscopes(
      { period: 'month', onlyNew: true, markDelivered: true },
      { adapter: dec4Adapter },
    );
    expect(run3.items).toHaveLength(0);
    expect(run3.skipped[0].reason).toBe('ALREADY_DELIVERED');
  });

  it('isolates per-blogger failures so remaining bloggers still succeed', async () => {
    saveProfile({
      sun: '天蝎座',
      rising: null,
      people: [],
      bloggers: ['alex', 'mafada', 'nvwudian'],
      updated_at: '',
    });
    const adapter = createFakeAdapter(
      {
        'alex:month': {
          title: 'Alex12月',
          url: 'https://example.test/alex-m',
          bloggerId: 'alex',
          period: 'month',
          periodKey: 'month:2026-12',
        },
        'nvwudian:month': null,
      },
      {
        'https://example.test/alex-m': {
          title: 'Alex12月',
          overview: '总述',
          signSections: { 天蝎座: '好' },
          signUrls: {},
          missingSigns: [],
        },
      },
    );

    const res = await fetchHoroscopes({ period: 'month' }, { adapter });
    expect(res.items.map((i) => i.blogger_id)).toEqual(['alex']);
    expect(res.skipped.find((s) => s.blogger_id === 'mafada')?.reason).toBe('UNSUPPORTED_PERIOD');
    expect(res.skipped.find((s) => s.blogger_id === 'nvwudian')?.reason).toBe('NOT_PUBLISHED_YET');
  });
});
