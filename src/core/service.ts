import { BLOGGERS, getBloggerById, getDefaultBloggerIds } from './bloggers.js';
import { isStarcastError, StarcastError } from './errors.js';
import { resolveAutoPeriods } from './periods.js';
import {
  getConfigDir,
  isDelivered,
  loadProfile,
  loadState,
  markDelivered,
  saveState,
} from './storage.js';
import type {
  BloggerConfig,
  CheckItem,
  CheckResult,
  DoctorCheck,
  DoctorResult,
  FetchOptions,
  FetchResult,
  HoroscopeItem,
  Period,
  Profile,
  SkipReason,
  SkippedItem,
  ZodiacSign,
} from './types.js';
import { normalizeSign } from './zodiac.js';
import type { SourceAdapter } from '../sources/adapter.js';
import { ShenpowangAdapter } from '../sources/shenpowang.js';
import fs from 'node:fs';

export interface ServiceDeps {
  adapter?: SourceAdapter;
  concurrency?: number;
}

const DEFAULT_CONCURRENCY = 3;

async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let nextIdx = 0;

  async function worker() {
    while (nextIdx < items.length) {
      const i = nextIdx++;
      results[i] = await fn(items[i]);
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, items.length) }, () => worker());
  await Promise.all(workers);
  return results;
}

function resolveBloggers(requestedIds?: string[], profile?: Profile | null): BloggerConfig[] {
  const ids = requestedIds?.length
    ? requestedIds
    : profile?.bloggers?.length
      ? profile.bloggers
      : getDefaultBloggerIds();

  const seen = new Set<string>();
  const resolved: BloggerConfig[] = [];
  for (const rawId of ids) {
    const id = rawId.trim().toLowerCase();
    if (!id || seen.has(id)) continue;
    const b = getBloggerById(id);
    if (!b) {
      throw new StarcastError('INVALID_SIGN', `未知的博主 ID: "${rawId}"。可运行 starcast bloggers 查看列表。`, {
        blogger_id: rawId,
      });
    }
    seen.add(id);
    resolved.push(b);
  }
  return resolved;
}

function resolveTargetSigns(opts: {
  signs?: string[];
  person?: string;
  includePeople?: boolean;
}): {
  targetSigns: ZodiacSign[];
  profile: Profile | null;
  profileUsed: boolean;
} {
  const profile = loadProfile();

  if (opts.signs && opts.signs.length > 0) {
    const unique: ZodiacSign[] = [];
    for (const s of opts.signs) {
      const norm = normalizeSign(s);
      if (!unique.includes(norm)) unique.push(norm);
    }
    return { targetSigns: unique, profile, profileUsed: false };
  }

  if (!profile) {
    throw new StarcastError(
      'PROFILE_REQUIRED',
      '尚未配置个人星座档案。请先运行 starcast profile set --sun <星座> [--rising <上升星座>]，或临时传入 --signs <星座>。',
    );
  }

  if (opts.person) {
    const label = opts.person.trim();
    const person = profile.people.find((p) => p.label === label);
    if (!person) {
      throw new StarcastError(
        'INVALID_SIGN',
        `档案中未找到名为 "${label}" 的亲友标签。现有标签: ${
          profile.people.map((p) => p.label).join('、') || '无'
        }`,
        { person: label },
      );
    }
    return { targetSigns: [person.sign], profile, profileUsed: true };
  }

  const unique: ZodiacSign[] = [profile.sun];
  if (profile.rising && !unique.includes(profile.rising)) {
    unique.push(profile.rising);
  }
  if (opts.includePeople) {
    for (const p of profile.people) {
      if (!unique.includes(p.sign)) unique.push(p.sign);
    }
  }
  return { targetSigns: unique, profile, profileUsed: true };
}

function mapErrorToSkipReason(err: unknown): { reason: SkipReason; message: string } {
  if (isStarcastError(err)) {
    if (err.code === 'NOT_PUBLISHED_YET') return { reason: 'NOT_PUBLISHED_YET', message: err.message };
    if (err.code === 'SOURCE_UNREACHABLE') return { reason: 'SOURCE_UNREACHABLE', message: err.message };
    if (err.code === 'PARSE_FAILED') return { reason: 'PARSE_FAILED', message: err.message };
    return { reason: 'PARSE_FAILED', message: err.message };
  }
  return {
    reason: 'SOURCE_UNREACHABLE',
    message: err instanceof Error ? err.message : String(err),
  };
}

export async function fetchHoroscopes(
  opts: FetchOptions,
  deps?: ServiceDeps,
): Promise<FetchResult> {
  const now = opts.now ?? new Date();
  const adapter = deps?.adapter ?? new ShenpowangAdapter();
  const concurrency = deps?.concurrency ?? DEFAULT_CONCURRENCY;

  const { targetSigns, profile, profileUsed } = resolveTargetSigns({
    signs: opts.signs,
    person: opts.person,
    includePeople: opts.includePeople,
  });
  const bloggers = resolveBloggers(opts.bloggers, profile);
  const periods: Period[] = opts.period === 'auto' ? resolveAutoPeriods(now) : [opts.period];

  const state = loadState();
  const deliveredToAdd: Array<{
    periodKey: string;
    bloggerId: string;
    sign: ZodiacSign;
    url: string;
    title: string;
  }> = [];

  const tasks: Array<{ period: Period; blogger: BloggerConfig }> = [];
  const skipped: SkippedItem[] = [];

  for (const period of periods) {
    for (const blogger of bloggers) {
      if (!blogger.periods.includes(period)) {
        skipped.push({
          blogger_id: blogger.id,
          blogger_name: blogger.name,
          period,
          reason: 'UNSUPPORTED_PERIOD',
          message: `${blogger.name} 暂不支持 ${period} 周期`,
        });
        continue;
      }
      tasks.push({ period, blogger });
    }
  }

  const periodKeys: Partial<Record<Period, string>> = {};
  const items: HoroscopeItem[] = [];

  const taskResults = await mapWithConcurrency(tasks, concurrency, async ({ period, blogger }) => {
    try {
      const article = await adapter.findArticle(blogger, period, now, {
        next: opts.next,
        year: opts.year,
        refresh: opts.refresh,
      });

      if (!article) {
        return {
          skipped: {
            blogger_id: blogger.id,
            blogger_name: blogger.name,
            period,
            reason: 'NOT_PUBLISHED_YET' as SkipReason,
            message: `${blogger.name} 本期（${period}）暂未发布或未同步`,
          },
        };
      }

      const signsToFetch = opts.onlyNew
        ? targetSigns.filter((s) => !isDelivered(state, article.periodKey, blogger.id, s))
        : targetSigns;

      if (signsToFetch.length === 0) {
        return {
          periodKey: article.periodKey,
          skipped: {
            blogger_id: blogger.id,
            blogger_name: blogger.name,
            period,
            period_key: article.periodKey,
            reason: 'ALREADY_DELIVERED' as SkipReason,
            message: `${blogger.name} 本期（${article.periodKey}）目标星座已推送过`,
            source_url: article.url,
          },
        };
      }

      const detail = await adapter.fetchArticleDetail(article, {
        targetSigns: signsToFetch,
        refresh: opts.refresh,
      });

      const item: HoroscopeItem = {
        blogger_id: blogger.id,
        blogger_name: blogger.name,
        period,
        period_key: article.periodKey,
        title: detail.title,
        source_url: article.url,
        date_range: article.dateRange,
        overview: detail.overview,
        sign_sections: detail.signSections,
        ...(Object.keys(detail.signUrls).length > 0 ? { sign_urls: detail.signUrls } : {}),
      };

      const partialSkip: SkippedItem | undefined =
        detail.missingSigns.length > 0
          ? {
              blogger_id: blogger.id,
              blogger_name: blogger.name,
              period,
              period_key: article.periodKey,
              reason: 'SIGN_NOT_FOUND',
              message: `${blogger.name} 本期暂缺星座：${detail.missingSigns.join('、')}`,
              source_url: article.url,
              missing_signs: detail.missingSigns,
            }
          : undefined;

      return { periodKey: article.periodKey, item, skipped: partialSkip };
    } catch (err) {
      const { reason, message } = mapErrorToSkipReason(err);
      return {
        skipped: {
          blogger_id: blogger.id,
          blogger_name: blogger.name,
          period,
          reason,
          message,
        },
      };
    }
  });

  for (const r of taskResults) {
    if (r.item) {
      items.push(r.item);
      if (!periodKeys[r.item.period]) {
        periodKeys[r.item.period] = r.item.period_key;
      }
      if (opts.markDelivered) {
        for (const [sign, text] of Object.entries(r.item.sign_sections) as Array<[ZodiacSign, string]>) {
          if (text && text.trim()) {
            deliveredToAdd.push({
              periodKey: r.item.period_key,
              bloggerId: r.item.blogger_id,
              sign,
              url: r.item.sign_urls?.[sign] ?? r.item.source_url,
              title: r.item.title,
            });
          }
        }
      }
    } else if (r.periodKey && r.skipped && !periodKeys[r.skipped.period]) {
      periodKeys[r.skipped.period] = r.periodKey;
    }
    if (r.skipped) {
      skipped.push(r.skipped);
    }
  }

  if (opts.markDelivered && deliveredToAdd.length > 0) {
    const updatedState = markDelivered(state, deliveredToAdd, now);
    saveState(updatedState);
  }

  return {
    period: opts.period,
    periods_resolved: periods,
    period_keys: periodKeys,
    target_signs: targetSigns,
    profile_used: profileUsed,
    ...(profileUsed && profile ? { sun: profile.sun, rising: profile.rising } : {}),
    items,
    skipped,
    fetched_at: now.toISOString(),
  };
}

export async function checkUpdates(
  opts: Omit<FetchOptions, 'onlyNew' | 'markDelivered'>,
  deps?: ServiceDeps,
): Promise<CheckResult> {
  const now = opts.now ?? new Date();
  const adapter = deps?.adapter ?? new ShenpowangAdapter();
  const concurrency = deps?.concurrency ?? DEFAULT_CONCURRENCY;

  const { targetSigns, profile } = resolveTargetSigns({
    signs: opts.signs,
    person: opts.person,
    includePeople: opts.includePeople,
  });
  const bloggers = resolveBloggers(opts.bloggers, profile);
  const periods: Period[] = opts.period === 'auto' ? resolveAutoPeriods(now) : [opts.period];
  const state = loadState();

  const tasks: Array<{ period: Period; blogger: BloggerConfig }> = [];
  const checks: CheckItem[] = [];

  for (const period of periods) {
    for (const blogger of bloggers) {
      if (!blogger.periods.includes(period)) {
        checks.push({
          blogger_id: blogger.id,
          blogger_name: blogger.name,
          period,
          supported: false,
          published: false,
          delivered_signs: [],
          new_signs: [],
        });
        continue;
      }
      tasks.push({ period, blogger });
    }
  }

  const results = await mapWithConcurrency(tasks, concurrency, async ({ period, blogger }) => {
    try {
      const article = await adapter.findArticle(blogger, period, now, {
        next: opts.next,
        year: opts.year,
        refresh: opts.refresh,
      });
      if (!article) {
        return {
          blogger_id: blogger.id,
          blogger_name: blogger.name,
          period,
          supported: true,
          published: false,
          delivered_signs: [],
          new_signs: [],
        } satisfies CheckItem;
      }
      const deliveredSigns = targetSigns.filter((s) =>
        isDelivered(state, article.periodKey, blogger.id, s),
      );
      const newSigns = targetSigns.filter((s) => !deliveredSigns.includes(s));
      return {
        blogger_id: blogger.id,
        blogger_name: blogger.name,
        period,
        supported: true,
        published: true,
        period_key: article.periodKey,
        title: article.title,
        source_url: article.url,
        date_range: article.dateRange,
        delivered_signs: deliveredSigns,
        new_signs: newSigns,
      } satisfies CheckItem;
    } catch (err) {
      return {
        blogger_id: blogger.id,
        blogger_name: blogger.name,
        period,
        supported: true,
        published: false,
        delivered_signs: [],
        new_signs: [],
        error_code: isStarcastError(err) ? err.code : 'SOURCE_UNREACHABLE',
        error_message: err instanceof Error ? err.message : String(err),
      } satisfies CheckItem;
    }
  });

  checks.push(...results);

  return {
    period: opts.period,
    periods_resolved: periods,
    target_signs: targetSigns,
    checks,
    checked_at: now.toISOString(),
  };
}

export async function runDoctor(
  opts?: { now?: Date; refresh?: boolean },
  deps?: ServiceDeps,
): Promise<DoctorResult> {
  const now = opts?.now ?? new Date();
  const adapter = deps?.adapter ?? new ShenpowangAdapter();
  const concurrency = deps?.concurrency ?? DEFAULT_CONCURRENCY;
  const checks: DoctorCheck[] = [];

  // 1. Storage writability
  const configDir = getConfigDir();
  try {
    fs.mkdirSync(configDir, { recursive: true });
    fs.accessSync(configDir, fs.constants.W_OK);
    checks.push({ name: 'storage', ok: true, message: `配置目录可写: ${configDir}` });
  } catch (err) {
    checks.push({
      name: 'storage',
      ok: false,
      message: `配置目录不可写 (${configDir}): ${err instanceof Error ? err.message : String(err)}`,
    });
  }

  // 2. Profile status
  const profile = loadProfile();
  checks.push({
    name: 'profile',
    ok: true,
    message: profile
      ? `已建档: 太阳 ${profile.sun}${profile.rising ? ` / 上升 ${profile.rising}` : ''} (${profile.bloggers.length} 位博主)`
      : '未建档（可运行 starcast init 或 starcast profile set）',
  });

  // 3. Source reachability
  const reach = await adapter.checkReachable();
  checks.push({
    name: 'source',
    ok: reach.ok,
    message: reach.ok ? `${adapter.baseUrl} 连接正常 (HTTP ${reach.status ?? 200})` : `${adapter.baseUrl} 不可达: ${reach.message}`,
  });

  // 4. Blogger column & current weekly article check
  const bloggerChecks = await mapWithConcurrency([...BLOGGERS], concurrency, async (blogger) => {
    try {
      const weekArticle = await adapter.findArticle(blogger, 'week', now, { refresh: opts?.refresh });
      if (!weekArticle) {
        return {
          name: `blogger:${blogger.id}`,
          ok: !blogger.defaultEnabled ? true : false,
          blogger_id: blogger.id,
          period: 'week' as Period,
          message: `${blogger.name}: 本期周运暂未匹配到`,
        };
      }
      return {
        name: `blogger:${blogger.id}`,
        ok: true,
        blogger_id: blogger.id,
        period: 'week' as Period,
        url: weekArticle.url,
        message: `${blogger.name}: ${weekArticle.title}`,
      };
    } catch (err) {
      return {
        name: `blogger:${blogger.id}`,
        ok: false,
        blogger_id: blogger.id,
        period: 'week' as Period,
        message: `${blogger.name}: 抓取失败 - ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  });
  checks.push(...bloggerChecks);

  const ok = checks
    .filter((c) => c.name === 'storage' || c.name === 'source' || c.blogger_id === undefined || getBloggerById(c.blogger_id)?.defaultEnabled)
    .every((c) => c.ok);

  return {
    ok,
    source: adapter.id,
    config_dir: configDir,
    profile_initialized: Boolean(profile),
    checks,
    checked_at: now.toISOString(),
  };
}
