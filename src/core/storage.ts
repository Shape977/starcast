import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { normalizeSign } from './zodiac.js';
import type { DeliveryState, PersonProfile, Profile, ZodiacSign } from './types.js';

export function getConfigDir(): string {
  const override = process.env.STARCAST_HOME?.trim();
  if (override) {
    return path.resolve(override);
  }
  if (process.platform === 'win32' && process.env.APPDATA) {
    return path.join(process.env.APPDATA, 'starcast');
  }
  const xdg = process.env.XDG_CONFIG_HOME?.trim();
  if (xdg) {
    return path.join(xdg, 'starcast');
  }
  return path.join(os.homedir(), '.config', 'starcast');
}

function ensureDir(dir: string): void {
  fs.mkdirSync(dir, { recursive: true });
}

export function getProfilePath(): string {
  return path.join(getConfigDir(), 'profile.json');
}

export function getStatePath(): string {
  return path.join(getConfigDir(), 'state.json');
}

export function getCacheDir(): string {
  return path.join(getConfigDir(), 'cache');
}

export function loadProfile(): Profile | null {
  const file = getProfilePath();
  if (!fs.existsSync(file)) return null;
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<Profile>;
    if (!raw.sun) return null;
    return {
      sun: normalizeSign(raw.sun),
      rising: raw.rising ? normalizeSign(raw.rising) : null,
      people: Array.isArray(raw.people)
        ? raw.people
            .filter((p): p is PersonProfile => Boolean(p?.label && p?.sign))
            .map((p) => ({ label: p.label.trim(), sign: normalizeSign(p.sign) }))
        : [],
      bloggers: Array.isArray(raw.bloggers) ? raw.bloggers : [],
      updated_at: raw.updated_at ?? new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function saveProfile(profile: Profile): void {
  const dir = getConfigDir();
  ensureDir(dir);
  const normalized: Profile = {
    ...profile,
    sun: normalizeSign(profile.sun),
    rising: profile.rising ? normalizeSign(profile.rising) : null,
    people: profile.people.map((p) => ({ label: p.label.trim(), sign: normalizeSign(p.sign) })),
    updated_at: new Date().toISOString(),
  };
  fs.writeFileSync(getProfilePath(), JSON.stringify(normalized, null, 2) + '\n', 'utf8');
}

export interface ProfilePatch {
  sun?: ZodiacSign;
  rising?: ZodiacSign | null;
  people?: PersonProfile[];
  bloggers?: string[];
  defaultBloggers: string[];
}

export function updateProfile(patch: ProfilePatch): Profile {
  const existing = loadProfile();
  const sun = patch.sun ?? existing?.sun;
  if (!sun) {
    throw new Error('PROFILE_SUN_REQUIRED');
  }
  const next: Profile = {
    sun,
    rising: patch.rising !== undefined ? patch.rising : (existing?.rising ?? null),
    people: patch.people !== undefined ? patch.people : (existing?.people ?? []),
    bloggers:
      patch.bloggers !== undefined
        ? patch.bloggers
        : existing?.bloggers?.length
          ? existing.bloggers
          : patch.defaultBloggers,
    updated_at: new Date().toISOString(),
  };
  saveProfile(next);
  return next;
}

export function loadState(): DeliveryState {
  const file = getStatePath();
  if (!fs.existsSync(file)) {
    return { delivered: {} };
  }
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<DeliveryState>;
    if (!raw.delivered || typeof raw.delivered !== 'object') {
      return { delivered: {} };
    }
    return { delivered: raw.delivered };
  } catch {
    return { delivered: {} };
  }
}

export function saveState(state: DeliveryState): void {
  ensureDir(getConfigDir());
  fs.writeFileSync(getStatePath(), JSON.stringify(state, null, 2) + '\n', 'utf8');
}

export function isDelivered(
  state: DeliveryState,
  periodKey: string,
  bloggerId: string,
  sign: ZodiacSign,
): boolean {
  return Boolean(state.delivered[periodKey]?.[bloggerId]?.[sign]);
}

export function markDelivered(
  state: DeliveryState,
  entries: Array<{
    periodKey: string;
    bloggerId: string;
    sign: ZodiacSign;
    url: string;
    title: string;
  }>,
  now = new Date(),
): DeliveryState {
  const next: DeliveryState = {
    delivered: structuredClone(state.delivered),
  };
  const ts = now.toISOString();
  for (const e of entries) {
    if (!next.delivered[e.periodKey]) {
      next.delivered[e.periodKey] = {};
    }
    if (!next.delivered[e.periodKey][e.bloggerId]) {
      next.delivered[e.periodKey][e.bloggerId] = {};
    }
    next.delivered[e.periodKey][e.bloggerId][e.sign] = {
      url: e.url,
      title: e.title,
      delivered_at: ts,
    };
  }
  return next;
}

interface CacheEnvelope {
  expiresAt: number;
  value: string;
}

function cachePathForKey(key: string): string {
  const hash = crypto.createHash('sha256').update(key).digest('hex');
  return path.join(getCacheDir(), `${hash}.json`);
}

export function readCache(key: string, nowMs = Date.now()): string | null {
  const file = cachePathForKey(key);
  if (!fs.existsSync(file)) return null;
  try {
    const env = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<CacheEnvelope>;
    if (typeof env.expiresAt !== 'number' || typeof env.value !== 'string') {
      return null;
    }
    if (nowMs >= env.expiresAt) {
      return null;
    }
    return env.value;
  } catch {
    return null;
  }
}

export function writeCache(key: string, value: string, ttlMs: number, nowMs = Date.now()): void {
  ensureDir(getCacheDir());
  const env: CacheEnvelope = {
    expiresAt: nowMs + ttlMs,
    value,
  };
  fs.writeFileSync(cachePathForKey(key), JSON.stringify(env), 'utf8');
}
