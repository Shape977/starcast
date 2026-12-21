import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { getDefaultBloggerIds } from '../core/bloggers.js';
import { StarcastError } from '../core/errors.js';
import { updateProfile } from '../core/storage.js';
import type { Profile, ZodiacSign } from '../core/types.js';
import { normalizeSign, signFromBirthday } from '../core/zodiac.js';

export interface InitOptions {
  sun?: string;
  rising?: string;
  birthday?: string;
  bloggers?: string[];
  mode?: 'skill' | 'mcp' | 'none';
  json?: boolean;
}

export interface InitResult {
  profile: Profile;
  mode: 'skill' | 'mcp' | 'none';
  skill_path?: string;
  mcp_snippet?: string;
}

export function getBundledSkillPath(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  // dist/cli.js -> ../skills/starcast/SKILL.md
  const fromDist = path.resolve(here, '..', 'skills', 'starcast', 'SKILL.md');
  if (fs.existsSync(fromDist)) return fromDist;
  // src/cli/init.ts -> ../../skills/starcast/SKILL.md
  return path.resolve(here, '..', '..', 'skills', 'starcast', 'SKILL.md');
}

export function installSkillToHome(): string {
  const src = getBundledSkillPath();
  if (!fs.existsSync(src)) {
    throw new StarcastError('PARSE_FAILED', `未找到内置 Skill 文件: ${src}`);
  }
  const destDir = path.join(os.homedir(), '.agents', 'skills', 'starcast');
  fs.mkdirSync(destDir, { recursive: true });
  const dest = path.join(destDir, 'SKILL.md');
  fs.copyFileSync(src, dest);
  return dest;
}

export function buildMcpSnippet(): string {
  return JSON.stringify(
    {
      mcpServers: {
        starcast: {
          command: 'starcast',
          args: ['mcp'],
        },
      },
    },
    null,
    2,
  );
}

export async function runInit(opts: InitOptions): Promise<InitResult> {
  let sun: ZodiacSign | undefined;
  let rising: ZodiacSign | null | undefined;
  let mode: 'skill' | 'mcp' | 'none' = opts.mode ?? 'skill';

  const hasFlagSign = Boolean(opts.sun || opts.birthday);

  if (!hasFlagSign) {
    if (!process.stdin.isTTY) {
      throw new StarcastError(
        'PROFILE_REQUIRED',
        '非交互环境下运行 starcast init 必须传入 --sun <星座>（或 --birthday <MM-DD>）。',
      );
    }

    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
    });
    try {
      const sunAns = (await rl.question('你的太阳星座是什么？（也支持直接输入阳历生日如 11-05）: ')).trim();
      if (/^\d{1,4}[-/年]?\d{1,2}[-/月]\d{1,2}日?$/.test(sunAns)) {
        sun = signFromBirthday(sunAns);
      } else {
        sun = normalizeSign(sunAns);
      }

      const risingAns = (await rl.question('你的上升星座是什么？（可选，不知道直接回车跳过）: ')).trim();
      if (!risingAns || risingAns.toLowerCase() === 'none') {
        rising = null;
      } else {
        rising = normalizeSign(risingAns);
      }

      if (!opts.mode) {
        console.log('\n选择接入方式（同一客户端二选一，不要同时挂 Skill 和 MCP）：');
        console.log('  1. Skill — 适合 agy / Codex / Claude Code / Cursor Agent（默认）');
        console.log('  2. MCP   — 适合 Claude Desktop / Cherry Studio 等桌面聊天软件');
        console.log('  3. 仅建档，暂不安装');
        const modeAns = (await rl.question('请输入 1 / 2 / 3 [默认 1]: ')).trim();
        if (modeAns === '2') mode = 'mcp';
        else if (modeAns === '3') mode = 'none';
        else mode = 'skill';
      }
    } finally {
      rl.close();
    }
  } else {
    sun = opts.sun ? normalizeSign(opts.sun) : signFromBirthday(opts.birthday!);
    if (opts.rising !== undefined) {
      const r = opts.rising.trim().toLowerCase();
      rising = !r || r === 'none' || r === 'null' ? null : normalizeSign(opts.rising);
    }
  }

  const profile = updateProfile({
    sun,
    rising,
    bloggers: opts.bloggers?.length ? opts.bloggers : undefined,
    defaultBloggers: getDefaultBloggerIds(),
  });

  const result: InitResult = { profile, mode };
  if (mode === 'skill') {
    result.skill_path = installSkillToHome();
  } else if (mode === 'mcp') {
    result.mcp_snippet = buildMcpSnippet();
  }

  return result;
}
