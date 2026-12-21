import { StarcastError } from '../core/errors.js';
import { getTargetYear, matchesPeriodTitle, titleMatchesBlogger } from '../core/periods.js';
import { readCache, writeCache } from '../core/storage.js';
import type { ArticleSummary, BloggerConfig, Period, ZodiacSign } from '../core/types.js';
import type {
  FetchArticleDetailOptions,
  FindArticleOptions,
  ParsedArticleContent,
  SourceAdapter,
} from './adapter.js';
import {
  decodeHtmlBuffer,
  parseChildSignPageHtml,
  parseDetailHtml,
  parseListPageHtml,
  type ListEntry,
} from './parser.js';

export const SHENPOWANG_BASE_URL = 'https://www.shenpowang.com';
const USER_AGENT = 'starcast/0.1.0 (+https://github.com/Shape977/starcast)';
const REQUEST_TIMEOUT_MS = 10_000;
const LIST_CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour

const DETAIL_CACHE_TTL_MS: Record<Period, number> = {
  week: 7 * 24 * 60 * 60 * 1000,
  month: 31 * 24 * 60 * 60 * 1000,
  year: 90 * 24 * 60 * 60 * 1000,
};

export interface HttpResponse {
  ok: boolean;
  status: number;
  body: Buffer;
  contentType: string | null;
}

export type HttpGetFn = (url: string) => Promise<HttpResponse>;

export async function defaultHttpGet(url: string): Promise<HttpResponse> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.5',
      },
      signal: controller.signal,
    });
    const arr = await res.arrayBuffer();
    return {
      ok: res.ok,
      status: res.status,
      body: Buffer.from(arr),
      contentType: res.headers.get('content-type'),
    };
  } catch (err) {
    throw new StarcastError(
      'SOURCE_UNREACHABLE',
      `无法访问 ${url}: ${err instanceof Error ? err.message : String(err)}`,
      { url },
    );
  } finally {
    clearTimeout(timer);
  }
}

const SINGLE_SIGN_URL_RE =
  /\/(baiyang|jinniu|shuangzi|juxie|shizi|chunv|tiancheng|tianxie|sheshou|mojie|shuiping|shuangyu)\/show\d+\.html/i;

export class ShenpowangAdapter implements SourceAdapter {
  public readonly id = 'shenpowang';
  public readonly baseUrl = SHENPOWANG_BASE_URL;
  private readonly httpGet: HttpGetFn;
  private readonly useCache: boolean;
  private readonly inflight = new Map<string, Promise<string | null>>();

  constructor(opts?: { httpGet?: HttpGetFn; useCache?: boolean }) {
    this.httpGet = opts?.httpGet ?? defaultHttpGet;
    this.useCache = opts?.useCache ?? true;
  }

  private async fetchHtml(url: string, ttlMs: number, refresh?: boolean): Promise<string | null> {
    const cacheKey = `shenpowang:html:${url}`;
    if (this.useCache && !refresh) {
      const cached = readCache(cacheKey);
      if (cached !== null) return cached;
    }

    const existing = this.inflight.get(url);
    if (existing) {
      return existing;
    }

    const promise = (async () => {
      try {
        const res = await this.httpGet(url);
        if (res.status === 404) return null;
        if (!res.ok) {
          throw new StarcastError(
            'SOURCE_UNREACHABLE',
            `请求 ${url} 返回 HTTP ${res.status}`,
            { url, status: res.status },
          );
        }

        const html = decodeHtmlBuffer(res.body, res.contentType);
        if (this.useCache) {
          writeCache(cacheKey, html, ttlMs);
        }
        return html;
      } finally {
        this.inflight.delete(url);
      }
    })();

    this.inflight.set(url, promise);
    return promise;
  }

  private async fetchListPage(
    pathOrUrl: string,
    refresh?: boolean,
  ): Promise<{ entries: ListEntry[]; html: string | null }> {
    const url = pathOrUrl.startsWith('http') ? pathOrUrl : `${this.baseUrl}${pathOrUrl}`;
    const html = await this.fetchHtml(url, LIST_CACHE_TTL_MS, refresh);
    if (!html) return { entries: [], html: null };
    return { entries: parseListPageHtml(html, this.baseUrl), html };
  }

  private async fetchListEntries(
    pathOrUrl: string,
    refresh?: boolean,
  ): Promise<ListEntry[]> {
    const { entries } = await this.fetchListPage(pathOrUrl, refresh);
    return entries;
  }

  private hasNextPageLink(html: string | null, nextPagePath: string): boolean {
    if (!html) return false;
    return html.includes(nextPagePath) || html.includes(`href="${nextPagePath}"`);
  }

  private matchEntriesForBlogger(
    entries: ListEntry[],
    blogger: BloggerConfig,
    period: Period,
    now: Date,
    opts?: FindArticleOptions,
    requireAlias = true,
  ): ArticleSummary | null {
    for (const entry of entries) {
      // Skip individual single-sign pages (e.g. /shuiping/show483446.html) when looking for 12-sign articles
      if (SINGLE_SIGN_URL_RE.test(entry.url)) {
        continue;
      }
      if (requireAlias && !titleMatchesBlogger(entry.title, blogger.titleAliases)) {
        continue;
      }
      const m = matchesPeriodTitle(entry.title, period, now, {
        next: opts?.next,
        year: opts?.year,
      });
      if (m.matched && m.periodKey) {
        return {
          title: entry.title,
          url: entry.url,
          bloggerId: blogger.id,
          period,
          periodKey: m.periodKey,
          dateRange: m.dateRange,
        };
      }
    }
    return null;
  }

  async checkReachable(): Promise<{ ok: boolean; status?: number; message: string }> {
    try {
      const res = await this.httpGet(`${this.baseUrl}/yunshi/`);
      if (!res.ok) {
        return { ok: false, status: res.status, message: `HTTP ${res.status}` };
      }
      return { ok: true, status: res.status, message: 'OK' };
    } catch (err) {
      return {
        ok: false,
        message: err instanceof Error ? err.message : String(err),
      };
    }
  }

  async findArticle(
    blogger: BloggerConfig,
    period: Period,
    now: Date,
    opts?: FindArticleOptions,
  ): Promise<ArticleSummary | null> {
    const refresh = opts?.refresh;
    const columnBase = blogger.columnPath.endsWith('/')
      ? blogger.columnPath
      : `${blogger.columnPath}/`;

    if (period === 'week') {
      const colEntries = await this.fetchListEntries(columnBase, refresh);
      const fromCol = this.matchEntriesForBlogger(colEntries, blogger, 'week', now, opts, false);
      if (fromCol) return fromCol;

      // Fallback: weekly channel
      const chEntries = await this.fetchListEntries('/yunshi/meizhou/', refresh);
      return this.matchEntriesForBlogger(chEntries, blogger, 'week', now, opts, true);
    }

    if (period === 'month') {
      // 1. Check monthly channel p1..p2 (prevents daily posts pushing monthly off column p1)
      const chPages = ['/yunshi/meiyue/', '/yunshi/meiyue/p2.html'];
      for (let i = 0; i < chPages.length; i++) {
        const { entries: chEntries, html } = await this.fetchListPage(chPages[i], refresh);
        if (chEntries.length === 0) break;
        const found = this.matchEntriesForBlogger(chEntries, blogger, 'month', now, opts, true);
        if (found) return found;
        if (i + 1 < chPages.length && !this.hasNextPageLink(html, chPages[i + 1])) break;
      }
      // 2. Fallback: paginate blogger column p1..p3 (only follow pagination links that exist)
      const colPages = [columnBase, `${columnBase}p2.html`, `${columnBase}p3.html`];
      for (let i = 0; i < colPages.length; i++) {
        const { entries: colEntries, html } = await this.fetchListPage(colPages[i], refresh);
        if (colEntries.length === 0) break;
        const found = this.matchEntriesForBlogger(colEntries, blogger, 'month', now, opts, false);
        if (found) return found;
        if (i + 1 < colPages.length && !this.hasNextPageLink(html, colPages[i + 1])) break;
      }
      return null;
    }

    // period === 'year'
    const targetYear = getTargetYear(now, opts?.year).year;
    const yearPages = [`/yunshi/${targetYear}/`, `/yunshi/${targetYear}/p2.html`];
    for (let i = 0; i < yearPages.length; i++) {
      const { entries: chEntries, html } = await this.fetchListPage(yearPages[i], refresh);
      if (chEntries.length === 0) break;
      const found = this.matchEntriesForBlogger(chEntries, blogger, 'year', now, opts, true);
      if (found) return found;
      if (i + 1 < yearPages.length && !this.hasNextPageLink(html, yearPages[i + 1])) break;
    }
    const colPages = [columnBase, `${columnBase}p2.html`, `${columnBase}p3.html`];
    for (let i = 0; i < colPages.length; i++) {
      const { entries: colEntries, html } = await this.fetchListPage(colPages[i], refresh);
      if (colEntries.length === 0) break;
      const found = this.matchEntriesForBlogger(colEntries, blogger, 'year', now, opts, false);
      if (found) return found;
      if (i + 1 < colPages.length && !this.hasNextPageLink(html, colPages[i + 1])) break;
    }
    return null;
  }

  async fetchArticleDetail(
    article: ArticleSummary,
    opts: FetchArticleDetailOptions,
  ): Promise<ParsedArticleContent> {
    const ttl = DETAIL_CACHE_TTL_MS[article.period];
    const html = await this.fetchHtml(article.url, ttl, opts.refresh);
    if (!html) {
      throw new StarcastError('NOT_PUBLISHED_YET', `文章不存在或已下线: ${article.url}`, {
        url: article.url,
      });
    }

    const parsed = parseDetailHtml(html, this.baseUrl);
    const signSections: Partial<Record<ZodiacSign, string>> = {};
    const signUrls: Partial<Record<ZodiacSign, string>> = {};
    const missingSigns: ZodiacSign[] = [];

    if (parsed.mode === 'hub') {
      for (const sign of opts.targetSigns) {
        const childUrl = parsed.signLinks[sign];
        if (!childUrl) {
          missingSigns.push(sign);
          continue;
        }
        const childHtml = await this.fetchHtml(childUrl, ttl, opts.refresh);
        if (!childHtml) {
          missingSigns.push(sign);
          continue;
        }
        const child = parseChildSignPageHtml(childHtml);
        if (child.text) {
          signSections[sign] = child.text;
          signUrls[sign] = childUrl;
        } else {
          missingSigns.push(sign);
        }
      }
    } else {
      for (const sign of opts.targetSigns) {
        const text = parsed.signSections[sign];
        if (text) {
          signSections[sign] = text;
          signUrls[sign] = article.url;
        } else {
          missingSigns.push(sign);
        }
      }
    }

    if (Object.keys(signSections).length === 0 && opts.targetSigns.length > 0) {
      throw new StarcastError(
        'PARSE_FAILED',
        `未能从页面中提取到目标星座（${opts.targetSigns.join('、')}）的正文: ${article.url}`,
        { url: article.url, title: article.title },
      );
    }

    return {
      title: parsed.title || article.title,
      overview: parsed.overview,
      signSections,
      signUrls,
      missingSigns,
    };
  }
}
