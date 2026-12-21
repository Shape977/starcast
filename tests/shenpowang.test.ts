import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { getBloggerById } from '../src/core/bloggers.js';
import { ShenpowangAdapter, type HttpResponse } from '../src/sources/shenpowang.js';

const loadBuf = (name: string) =>
  fs.readFileSync(path.join(import.meta.dirname, 'fixtures', name));

function mockResp(body: string | Buffer, status = 200): HttpResponse {
  return {
    ok: status >= 200 && status < 300,
    status,
    body: Buffer.isBuffer(body) ? body : Buffer.from(body, 'utf8'),
    contentType: 'text/html; charset=utf-8',
  };
}

describe('ShenpowangAdapter', () => {
  it('falls back to column p2.html for monthly forecast when p1 is flooded with daily posts', async () => {
    const requested: string[] = [];
    const adapter = new ShenpowangAdapter({
      useCache: false,
      httpGet: async (url) => {
        requested.push(url);
        if (url.endsWith('/yunshi/meiyue/') || url.endsWith('/yunshi/meiyue/p2.html')) {
          return mockResp('<div id="PAGE_LEFT"></div>');
        }
        if (url.endsWith('/dashi/moxiaoqi/')) {
          return mockResp(`
            <div id="PAGE_LEFT">
              <div class="list_item"><h3><a href="/yunshi/meiri/d1.html">星座女神每日星座运势2026年12月20日</a></h3></div>
              <div class="page"><a href="/dashi/moxiaoqi/p2.html">2</a></div>
            </div>
          `);
        }
        if (url.endsWith('/dashi/moxiaoqi/p2.html')) {
          return mockResp(`
            <div id="PAGE_LEFT">
              <div class="list_item"><h3><a href="/yunshi/meiyue/d99.html">星座女神2026年12月星座运势</a></h3></div>
            </div>
          `);
        }
        return mockResp('', 404);
      },
    });

    const moxiaoqi = getBloggerById('moxiaoqi')!;
    const found = await adapter.findArticle(moxiaoqi, 'month', new Date(2026, 11, 21));
    expect(found).toMatchObject({
      bloggerId: 'moxiaoqi',
      period: 'month',
      periodKey: 'month:2026-12',
      url: 'https://www.shenpowang.com/yunshi/meiyue/d99.html',
    });
    expect(requested).toContain('https://www.shenpowang.com/yunshi/meiyue/');
    expect(requested).toContain('https://www.shenpowang.com/dashi/moxiaoqi/p2.html');
  });

  it('fetches only requested target sign child pages in hub mode', async () => {
    const requested: string[] = [];
    const adapter = new ShenpowangAdapter({
      useCache: false,
      httpGet: async (url) => {
        requested.push(url);
        if (url.endsWith('/yunshi/meiyue/d482215.html')) {
          return mockResp(loadBuf('susan-month-hub.html'));
        }
        if (url.endsWith('/tianxie/show482113.html')) {
          return mockResp(loadBuf('susan-month-scorpio.html'));
        }
        return mockResp('', 404);
      },
    });

    const detail = await adapter.fetchArticleDetail(
      {
        title: '苏珊米勒2026年12月星座运势',
        url: 'https://www.shenpowang.com/yunshi/meiyue/d482215.html',
        bloggerId: 'susan',
        period: 'month',
        periodKey: 'month:2026-12',
      },
      { targetSigns: ['天蝎座'] },
    );

    expect(requested).toEqual([
      'https://www.shenpowang.com/yunshi/meiyue/d482215.html',
      'https://www.shenpowang.com/tianxie/show482113.html',
    ]);
    expect(detail.signSections['天蝎座']!.length).toBeGreaterThan(300);
    expect(detail.missingSigns).toEqual([]);
  });

  it('coalesces concurrent in-flight requests to the same channel URL', async () => {
    let calls = 0;
    const adapter = new ShenpowangAdapter({
      useCache: false,
      httpGet: async () => {
        calls += 1;
        await new Promise((r) => setTimeout(r, 30));
        return mockResp('<div id="PAGE_LEFT"></div>');
      },
    });

    const alex = getBloggerById('alex')!;
    const susan = getBloggerById('susan')!;
    await Promise.all([
      adapter.findArticle(alex, 'year', new Date(2026, 11, 21)),
      adapter.findArticle(susan, 'year', new Date(2026, 11, 21)),
    ]);

    const yearCalls = calls;
    // 2 bloggers share 1 /yunshi/2027/ call + 1 column page call each = 3 total instead of 4
    expect(yearCalls).toBe(3);
  });

  it('skips single-sign pages when matching a 12-sign annual article', async () => {
    const adapter = new ShenpowangAdapter({
      useCache: false,
      httpGet: async (url) => {
        if (url.endsWith('/yunshi/2027/')) {
          return mockResp(`
            <div id="PAGE_LEFT">
              <div class="list_item"><h3><a href="/shuiping/show483446.html">星座女神水瓶座2027年运势</a></h3></div>
              <div class="list_item"><h3><a href="/yunshi/2027/d999999.html">星座女神2027年十二星座运势</a></h3></div>
            </div>
          `);
        }
        return mockResp('<div id="PAGE_LEFT"></div>');
      },
    });

    const moxiaoqi = getBloggerById('moxiaoqi')!;
    const found = await adapter.findArticle(moxiaoqi, 'year', new Date(2026, 11, 21));
    expect(found?.url).toBe('https://www.shenpowang.com/yunshi/2027/d999999.html');
  });
});
