import rawBloggers from '../data/bloggers.json' with { type: 'json' };
import type { BloggerConfig } from './types.js';

export const BLOGGERS: readonly BloggerConfig[] = rawBloggers as BloggerConfig[];

export function getBloggerById(id: string): BloggerConfig | undefined {
  const key = id.trim().toLowerCase();
  return BLOGGERS.find((b) => b.id === key);
}

export function getDefaultBloggerIds(): string[] {
  return BLOGGERS.filter((b) => b.defaultEnabled).map((b) => b.id);
}
