import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  isDelivered,
  loadProfile,
  loadState,
  markDelivered,
  readCache,
  saveProfile,
  saveState,
  updateProfile,
  writeCache,
} from '../src/core/storage.js';

describe('storage', () => {
  let tmpDir: string;
  const origHome = process.env.STARCAST_HOME;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'starcast-storage-'));
    process.env.STARCAST_HOME = tmpDir;
  });

  afterEach(() => {
    if (origHome === undefined) {
      delete process.env.STARCAST_HOME;
    } else {
      process.env.STARCAST_HOME = origHome;
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('returns null when profile is uninitialized, saves and partially updates', () => {
    expect(loadProfile()).toBeNull();
    saveProfile({
      sun: '天蝎座',
      rising: '天秤座',
      people: [{ label: '伴侣', sign: '双子座' }],
      bloggers: ['alex', 'susan'],
      updated_at: '',
    });
    const updated = updateProfile({
      bloggers: ['alex', 'susan', 'mafada'],
      defaultBloggers: ['alex'],
    });
    expect(updated.sun).toBe('天蝎座');
    expect(updated.rising).toBe('天秤座');
    expect(updated.people).toEqual([{ label: '伴侣', sign: '双子座' }]);
    expect(updated.bloggers).toEqual(['alex', 'susan', 'mafada']);
  });

  it('tracks delivery per (periodKey, bloggerId, sign) so partial hub publishes still catch up', () => {
    let state = loadState();
    state = markDelivered(state, [
      {
        periodKey: 'month:2026-12',
        bloggerId: 'susan',
        sign: '天蝎座',
        url: 'https://www.shenpowang.com/tianxie/show482113.html',
        title: '苏珊米勒2026年12月星座运势',
      },
    ]);
    saveState(state);

    const reloaded = loadState();
    expect(isDelivered(reloaded, 'month:2026-12', 'susan', '天蝎座')).toBe(true);
    expect(isDelivered(reloaded, 'month:2026-12', 'susan', '天秤座')).toBe(false);
    expect(isDelivered(reloaded, 'month:2026-12', 'alex', '天蝎座')).toBe(false);
  });

  it('reads valid cache entries and expires stale ones', () => {
    writeCache('k1', 'hello', 1000, 100);
    expect(readCache('k1', 500)).toBe('hello');
    expect(readCache('k1', 1200)).toBeNull();
  });
});
