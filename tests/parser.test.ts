import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  parseChildSignPageHtml,
  parseDetailHtml,
  parseListPageHtml,
} from '../src/sources/parser.js';

const BASE = 'https://www.shenpowang.com';
const loadFixture = (name: string) =>
  fs.readFileSync(path.join(import.meta.dirname, 'fixtures', name), 'utf8');

describe('parseListPageHtml', () => {
  it('extracts article links from a blogger column page', () => {
    const entries = parseListPageHtml(loadFixture('dashi-list.html'), BASE);
    expect(entries.length).toBeGreaterThan(3);
    expect(entries[0].title).toContain('Alex大叔');
    expect(entries[0].url).toMatch(/^https:\/\/www\.shenpowang\.com\//);
    expect(entries[0].title).toContain('12.21-12.27');
  });
});

describe('parseDetailHtml - single-page mode', () => {
  it('slices Alex weekly horoscope into overview and all 12 zodiac signs', () => {
    const parsed = parseDetailHtml(loadFixture('alex-week.html'), BASE);
    expect(parsed.mode).toBe('single');
    if (parsed.mode !== 'single') return;
    expect(parsed.overview.length).toBeGreaterThan(50);
    expect(Object.keys(parsed.signSections)).toHaveLength(12);
    expect(parsed.signSections['天蝎座']).toBeTruthy();
    expect(parsed.signSections['天蝎座']!.length).toBeGreaterThan(100);
    expect(parsed.signSections['天秤座']).toBeTruthy();
  });

  it('skips Mafada ranking bullets and extracts actual sign sections', () => {
    const parsed = parseDetailHtml(loadFixture('mafada-week.html'), BASE);
    expect(parsed.mode).toBe('single');
    if (parsed.mode !== 'single') return;
    // Ranking bullet "白羊座： 牛刀小试、进步神速..." must stay in overview, not break sign headings
    expect(parsed.overview).toContain('星座排行');
    expect(Object.keys(parsed.signSections)).toHaveLength(12);
    const aries = parsed.signSections['白羊座']!;
    expect(aries).toBeTruthy();
    expect(aries).not.toContain('射手座：');
    expect(aries.length).toBeGreaterThan(60);
    expect(parsed.signSections['天蝎座']).toBeTruthy();
  });
});

describe('parseDetailHtml - hub mode', () => {
  it('detects Susan Miller monthly hub page and extracts 12 unique sign child URLs', () => {
    const parsed = parseDetailHtml(loadFixture('susan-month-hub.html'), BASE);
    expect(parsed.mode).toBe('hub');
    if (parsed.mode !== 'hub') return;
    expect(Object.keys(parsed.signLinks)).toHaveLength(12);
    expect(parsed.signLinks['天蝎座']).toBe('https://www.shenpowang.com/tianxie/show482113.html');
    expect(parsed.signLinks['白羊座']).toMatch(/\/baiyang\/show\d+\.html$/);
  });

  it('detects Moxiaoqi weekly hub page and extracts 12 unique sign child URLs', () => {
    const parsed = parseDetailHtml(loadFixture('moxiaoqi-week-hub.html'), BASE);
    expect(parsed.mode).toBe('hub');
    if (parsed.mode !== 'hub') return;
    expect(Object.keys(parsed.signLinks)).toHaveLength(12);
    expect(parsed.signLinks['天蝎座']).toMatch(/\/tianxie\/show\d+\.html$/);
  });

  it('extracts clean body text from Susan Miller Scorpio child page', () => {
    const child = parseChildSignPageHtml(loadFixture('susan-month-scorpio.html'));
    expect(child.title).toContain('天蝎座');
    expect(child.text.length).toBeGreaterThan(300);
    expect(child.text).not.toContain('<script');
  });
});
