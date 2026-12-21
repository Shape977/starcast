import type { ArticleSummary, BloggerConfig, Period, ZodiacSign } from '../core/types.js';

export interface FindArticleOptions {
  next?: boolean;
  year?: number;
  refresh?: boolean;
}

export interface FetchArticleDetailOptions {
  targetSigns: ZodiacSign[];
  refresh?: boolean;
}

export interface ParsedArticleContent {
  title: string;
  overview: string;
  signSections: Partial<Record<ZodiacSign, string>>;
  signUrls: Partial<Record<ZodiacSign, string>>;
  missingSigns: ZodiacSign[];
}

export interface SourceAdapter {
  readonly id: string;
  readonly baseUrl: string;
  checkReachable(): Promise<{ ok: boolean; status?: number; message: string }>;
  findArticle(
    blogger: BloggerConfig,
    period: Period,
    now: Date,
    opts?: FindArticleOptions,
  ): Promise<ArticleSummary | null>;
  fetchArticleDetail(
    article: ArticleSummary,
    opts: FetchArticleDetailOptions,
  ): Promise<ParsedArticleContent>;
}
