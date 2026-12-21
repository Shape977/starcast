import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const CLI_PATH = path.resolve(import.meta.dirname, '..', 'dist', 'cli.js');

function runCli(args: string[], home: string) {
  try {
    const stdout = execFileSync(process.execPath, [CLI_PATH, ...args], {
      env: { ...process.env, STARCAST_HOME: home },
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe'],
      input: '',
    });
    return { status: 0, stdout, stderr: '' };
  } catch (err: any) {
    return {
      status: err.status ?? 1,
      stdout: String(err.stdout ?? ''),
      stderr: String(err.stderr ?? ''),
    };
  }
}

describe('starcast CLI', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'starcast-cli-'));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('reports uninitialized profile as JSON', () => {
    const res = runCli(['profile', 'show', '--json'], tmpDir);
    expect(res.status).toBe(0);
    expect(JSON.parse(res.stdout)).toEqual({ initialized: false });
  });

  it('returns PROFILE_REQUIRED without hanging when uninitialized', () => {
    const res = runCli(['fetch', '--period', 'week', '--json'], tmpDir);
    expect(res.status).toBe(1);
    expect(JSON.parse(res.stdout).error.code).toBe('PROFILE_REQUIRED');
  });

  it('fails non-TTY init cleanly without blocking on stdin when --sun is missing', () => {
    const res = runCli(['init', '--json'], tmpDir);
    expect(res.status).toBe(1);
    expect(JSON.parse(res.stdout).error.code).toBe('PROFILE_REQUIRED');
  });

  it('returns AMBIGUOUS_BIRTHDAY on cusp birthday 10-23', () => {
    const res = runCli(['profile', 'set', '--birthday', '10-23', '--json'], tmpDir);
    expect(res.status).toBe(1);
    expect(JSON.parse(res.stdout).error.code).toBe('AMBIGUOUS_BIRTHDAY');
  });

  it('saves and updates profile with partial flags and lists bloggers', () => {
    const setRes = runCli(
      ['profile', 'set', '--sun', '天蝎', '--rising', 'scorpio', '--people', '伴侣:双子', '--json'],
      tmpDir,
    );
    expect(setRes.status).toBe(0);
    const saved = JSON.parse(setRes.stdout);
    expect(saved.initialized).toBe(true);
    expect(saved.profile.sun).toBe('天蝎座');
    expect(saved.profile.rising).toBe('天蝎座');
    expect(saved.profile.people).toEqual([{ label: '伴侣', sign: '双子座' }]);

    const listRes = runCli(['bloggers', '--json'], tmpDir);
    expect(listRes.status).toBe(0);
    const { bloggers } = JSON.parse(listRes.stdout);
    expect(bloggers).toHaveLength(8);
    expect(bloggers.filter((b: any) => b.enabled)).toHaveLength(6);
  });

  it('supports starcast calc and respects explicit sun over calculated sun without persisting birth info', () => {
    const calcRes = runCli(
      ['calc', '--birth', '2000-03-21 06:05', '--city', '上海', '--json'],
      tmpDir,
    );
    expect(calcRes.status).toBe(0);
    const calc = JSON.parse(calcRes.stdout);
    expect(calc.sun).toBe('白羊座');
    expect(calc.rising).toBe('白羊座');

    const setRes = runCli(
      ['profile', 'set', '--sun', '金牛', '--birth', '1995-11-05 14:30', '--city', '上海', '--json'],
      tmpDir,
    );
    expect(setRes.status).toBe(0);
    const saved = JSON.parse(setRes.stdout);
    // Explicit --sun MUST win over calculated Scorpio
    expect(saved.profile.sun).toBe('金牛座');
    expect(saved.profile.rising).toBeTruthy();
    expect('birth' in saved.profile).toBe(false);
    expect('city' in saved.profile).toBe(false);
  });
});
