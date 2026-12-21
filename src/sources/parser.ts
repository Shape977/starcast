import * as cheerio from 'cheerio';
import iconv from 'iconv-lite';
import { getSignByPinyin, ZODIAC_LIST } from '../core/zodiac.js';
import type { ZodiacSign } from '../core/types.js';

const MAX_OVERVIEW_CHARS = 1200;
const MAX_SIGN_CHARS = 6000;

export interface ListEntry {
  title: string;
  url: string;
}

export type ParsedDetailPage =
  | {
      mode: 'hub';
      title: string;
      overview: string;
      signLinks: Partial<Record<ZodiacSign, string>>;
    }
  | {
      mode: 'single';
      title: string;
      overview: string;
      signSections: Partial<Record<ZodiacSign, string>>;
    };

export function decodeHtmlBuffer(buf: Buffer, contentType?: string | null): string {
  const ct = (contentType ?? '').toLowerCase();
  const head = buf.subarray(0, 2048).toString('ascii').toLowerCase();
  if (
    ct.includes('gbk') ||
    ct.includes('gb2312') ||
    ct.includes('gb18030') ||
    /charset=["']?\s*(?:gbk|gb2312|gb18030)/.test(head)
  ) {
    return iconv.decode(buf, 'gb18030');
  }
  return buf.toString('utf8');
}

function cleanText(raw: string): string {
  return raw
    .replace(/[\u200b\u200c\u200d\ufeff]/g, '')
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t\r]+/g, ' ')
    .trim();
}

function truncateClean(text: string, maxLen: number): string {
  if (text.length <= maxLen) return text;
  const slice = text.slice(0, maxLen - 1);
  const lastBreak = Math.max(slice.lastIndexOf('\n'), slice.lastIndexOf('。'), slice.lastIndexOf('！'));
  if (lastBreak > maxLen * 0.6) {
    return slice.slice(0, lastBreak + 1) + '…';
  }
  return slice + '…';
}

export function resolveUrl(href: string, baseUrl: string): string {
  try {
    return new URL(href, baseUrl).toString();
  } catch {
    return href;
  }
}

export function parseListPageHtml(html: string, baseUrl: string): ListEntry[] {
  const $ = cheerio.load(html);
  const entries: ListEntry[] = [];
  const seen = new Set<string>();

  $('#PAGE_LEFT .list_item h3 a').each((_, el) => {
    const title = cleanText($(el).text());
    const href = $(el).attr('href')?.trim();
    if (!title || !href) return;
    const url = resolveUrl(href, baseUrl);
    if (seen.has(url)) return;
    seen.add(url);
    entries.push({ title, url });
  });

  // Fallback if layout omits #PAGE_LEFT wrapper
  if (entries.length === 0) {
    $('.list_item h3 a').each((_, el) => {
      const title = cleanText($(el).text());
      const href = $(el).attr('href')?.trim();
      if (!title || !href) return;
      const url = resolveUrl(href, baseUrl);
      if (seen.has(url)) return;
      seen.add(url);
      entries.push({ title, url });
    });
  }

  return entries;
}

const SIGN_NAME_ALTERNATION = ZODIAC_LIST.map((z) => z.short).join('|');
const HEADING_SIGN_RE = new RegExp(
  `^(?:【)?(${SIGN_NAME_ALTERNATION})座?(?:】)?(?:[\\s（(【\\[].{0,18}[）)\\]】])?$`,
);
const STRONG_SIGN_RE = new RegExp(`^(${SIGN_NAME_ALTERNATION})座?$`);
const HUB_LINK_RE =
  /\/(baiyang|jinniu|shuangzi|juxie|shizi|chunv|tiancheng|tianxie|sheshou|mojie|shuiping|shuangyu)\/show\d+\.html/i;

function matchSignByShortOrFull(token: string): ZodiacSign | null {
  const normalized = token.trim().replace(/座$/, '');
  const found = ZODIAC_LIST.find((z) => z.short === normalized);
  return found ? found.name : null;
}

function detectSignHeading($: cheerio.CheerioAPI, el: any): ZodiacSign | null {
  const node = $(el);
  const fullText = cleanText(node.text());
  if (!fullText || fullText.length > 22) return null;
  // Never treat prose/ranking bullets like "白羊座：牛刀小试、进步神速" as headings
  if (/[：:；;，,。！!]/.test(fullText) && fullText.length > 10) return null;

  const m = fullText.match(HEADING_SIGN_RE);
  if (m) {
    return matchSignByShortOrFull(m[1]);
  }

  const strongText = cleanText(node.find('strong, b').first().text());
  if (strongText) {
    const sm = strongText.match(STRONG_SIGN_RE);
    if (sm && fullText.length <= 16 && !/[：:，,。]/.test(fullText)) {
      return matchSignByShortOrFull(sm[1]);
    }
  }

  return null;
}

function extractPageTitle($: cheerio.CheerioAPI): string {
  const h1 = cleanText($('.show_title h1').first().text());
  if (h1) return h1;
  const titleTag = cleanText($('title').first().text());
  return titleTag.replace(/\s*[-_|]\s*神婆网.*$/, '').trim();
}

function extractCleanParagraphs($: cheerio.CheerioAPI, container: cheerio.Cheerio<any>): string[] {
  // Remove scripts, styles, ads, copyright footers inside container
  const clone = container.clone();
  clone.find('script, style, iframe, .ad, .ads, .share, .pagination, .show_page').remove();

  const lines: string[] = [];
  const blocks = clone.find('p, h2, h3, h4, li');
  if (blocks.length > 0) {
    blocks.each((_, el) => {
      const t = cleanText($(el).text());
      if (!t) return;
      if (t === '[阅读全文]' || t === '阅读全文') return;
      lines.push(t);
    });
  } else {
    const raw = clone.html() ?? '';
    for (const part of raw.split(/<br\s*\/?>/i)) {
      const t = cleanText(cheerio.load(part).text());
      if (t) lines.push(t);
    }
  }
  return lines;
}

function isBoilerplateLine(line: string): boolean {
  if (/^(?:点击查看|相关推荐|延伸阅读|扫码关注|转载注明|声明[:：])/.test(line)) return true;
  if (/^上一篇[:：]|^下一篇[:：]/.test(line)) return true;
  return false;
}

export function parseDetailHtml(html: string, baseUrl: string): ParsedDetailPage {
  const $ = cheerio.load(html);
  const title = extractPageTitle($);
  const container = $('.show_cnt').first();

  if (container.length === 0) {
    return { mode: 'single', title, overview: '', signSections: {} };
  }

  // 1. Check for hub mode (12 sign child links like /tianxie/show482113.html)
  const signLinks: Partial<Record<ZodiacSign, string>> = {};
  container.find('a[href]').each((_, a) => {
    const href = $(a).attr('href')?.trim();
    if (!href) return;
    const match = href.match(HUB_LINK_RE);
    if (!match) return;
    const sign = getSignByPinyin(match[1]);
    if (!sign) return;
    if (!signLinks[sign]) {
      signLinks[sign] = resolveUrl(href, baseUrl);
    }
  });

  if (Object.keys(signLinks).length >= 6) {
    // Capture optional intro paragraphs before the first sign link block
    const introParts: string[] = [];
    container.children('p, div').each((_, el) => {
      if ($(el).find('a[href]').toArray().some((a) => HUB_LINK_RE.test($(a).attr('href') ?? ''))) {
        return false; // stop at first sign link
      }
      const t = cleanText($(el).text());
      if (t && !isBoilerplateLine(t) && t.length > 4) {
        introParts.push(t);
      }
      return undefined;
    });
    return {
      mode: 'hub',
      title,
      overview: truncateClean(introParts.join('\n'), MAX_OVERVIEW_CHARS),
      signLinks,
    };
  }

  // 2. Single-page mode: split by zodiac sign headings
  const clone = container.clone();
  clone.find('script, style, iframe, .ad, .ads, .share, .pagination, .show_page').remove();

  // Collect leaf block elements in DOM order
  const blockEls = clone
    .find('p, h2, h3, h4, div')
    .filter((_, el) => {
      const tag = (el as { tagName?: string }).tagName?.toLowerCase();
      if (tag === 'div') {
        return $(el).find('p, h2, h3, h4, div').length === 0;
      }
      return true;
    })
    .toArray();

  const overviewParts: string[] = [];
  const sectionParts: Partial<Record<ZodiacSign, string[]>> = {};
  let currentSign: ZodiacSign | null = null;
  let seenAnyHeading = false;

  for (const el of blockEls) {
    const headingSign = detectSignHeading($, el);
    if (headingSign) {
      currentSign = headingSign;
      seenAnyHeading = true;
      if (!sectionParts[headingSign]) {
        sectionParts[headingSign] = [];
      }
      continue;
    }

    const text = cleanText($(el).text());
    if (!text || isBoilerplateLine(text)) continue;

    if (!seenAnyHeading) {
      overviewParts.push(text);
    } else if (currentSign) {
      sectionParts[currentSign]!.push(text);
    }
  }

  const signSections: Partial<Record<ZodiacSign, string>> = {};
  for (const [sign, parts] of Object.entries(sectionParts) as Array<[ZodiacSign, string[]]>) {
    const joined = parts.join('\n').trim();
    if (joined) {
      signSections[sign] = truncateClean(joined, MAX_SIGN_CHARS);
    }
  }

  return {
    mode: 'single',
    title,
    overview: truncateClean(overviewParts.join('\n'), MAX_OVERVIEW_CHARS),
    signSections,
  };
}

export function parseChildSignPageHtml(html: string): { title: string; text: string } {
  const $ = cheerio.load(html);
  const title = extractPageTitle($);
  const container = $('.show_cnt').first();
  if (container.length === 0) {
    return { title, text: '' };
  }
  const paragraphs = extractCleanParagraphs($, container).filter((line) => !isBoilerplateLine(line));
  return {
    title,
    text: truncateClean(paragraphs.join('\n'), MAX_SIGN_CHARS),
  };
}
