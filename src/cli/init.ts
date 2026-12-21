import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { calculateBirthSigns } from '../core/astronomy.js';
import { BLOGGERS, getBloggerById, getDefaultBloggerIds } from '../core/bloggers.js';
import { StarcastError } from '../core/errors.js';
import { updateProfile } from '../core/storage.js';
import type { Profile, ZodiacSign } from '../core/types.js';
import { normalizeSign, signFromBirthday } from '../core/zodiac.js';

export interface InitOptions {
  sun?: string;
  rising?: string;
  birthday?: string;
  birth?: string;
  city?: string;
  lat?: number;
  lng?: number;
  tz?: string;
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
  let chosenBloggers: string[] | undefined = opts.bloggers?.length ? opts.bloggers : undefined;
  let mode: 'skill' | 'mcp' | 'none' = opts.mode ?? 'skill';

  const hasFlagSign = Boolean(opts.sun || opts.birthday || opts.birth);

  if (!hasFlagSign) {
    if (!process.stdin.isTTY) {
      throw new StarcastError(
        'PROFILE_REQUIRED',
        '非交互环境下运行 starcast init 必须传入 --sun <星座>（或 --birthday / --birth）。',
      );
    }

    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
    });
    try {
      let cachedBirthDate: string | undefined;
      const sunAns = (
        await rl.question('你的太阳星座是什么？（知道请直接输入如 天蝎；不知道请直接回车，我用出生日期帮你算）: ')
      ).trim();

      if (sunAns) {
        if (/^\d{1,4}[-/年]?\d{1,2}[-/月]\d{1,2}日?$/.test(sunAns)) {
          sun = signFromBirthday(sunAns);
        } else {
          sun = normalizeSign(sunAns);
        }
      } else {
        cachedBirthDate = (await rl.question('请输入阳历出生日期（如 1995-11-05 或 11-05）: ')).trim();
      }

      const risingAns = (
        await rl.question(
          '你的上升星座是什么？（知道请直接输入如 天秤；不知道可输入 calc 让我用出生时间+城市帮你算，或直接回车跳过）: ',
        )
      ).trim();

      const wantsCalcRising = ['calc', '算', '不知道', '不会'].includes(risingAns.toLowerCase());
      if (wantsCalcRising || (!sun && cachedBirthDate)) {
        const birthDate =
          cachedBirthDate ??
          (await rl.question('请输入阳历出生年月日（如 1995-11-05）: ')).trim();
        let birthTime = '';
        let city = '';
        if (wantsCalcRising) {
          birthTime = (await rl.question('请输入精确出生时间（如 14:30，不知道直接回车只算太阳）: ')).trim();
          if (birthTime) {
            city = (await rl.question('请输入出生城市（如 上海、北京、深圳）: ')).trim();
          }
        }
        const birthInput = birthTime ? `${birthDate} ${birthTime}` : birthDate;
        const calc = calculateBirthSigns({
          birth: birthInput,
          city: city || undefined,
        });
        if (!sun) sun = calc.sun;
        if (wantsCalcRising) rising = calc.rising;
        console.log(
          `\n已本地换算（不保存出生时间与城市）：太阳 ${calc.sun}` +
            (calc.rising ? ` / 上升 ${calc.rising}` : ''),
        );
      } else if (!risingAns || risingAns.toLowerCase() === 'none') {
        rising = null;
      } else {
        rising = normalizeSign(risingAns);
      }

      if (!chosenBloggers) {
        console.log('\n可选星座博主列表：');
        BLOGGERS.forEach((b, idx) => {
          const mark = b.defaultEnabled ? ' [默认]' : '';
          console.log(`  ${idx + 1}. ${b.name} (${b.id}) · ${b.periods.join('/')}${mark}`);
        });
        const bloggerAns = (
          await rl.question('想关注哪几位博主？（直接回车用默认 6 位，输入 all 全选，或输入序号/ID 如 1,2,3）: ')
        ).trim();
        if (bloggerAns) {
          if (bloggerAns.toLowerCase() === 'all') {
            chosenBloggers = BLOGGERS.map((b) => b.id);
          } else {
            const tokens = bloggerAns
              .split(/[,，\s]+/)
              .map((s) => s.trim())
              .filter(Boolean);
            const picked: string[] = [];
            for (const tok of tokens) {
              const num = Number(tok);
              if (Number.isInteger(num) && num >= 1 && num <= BLOGGERS.length) {
                const id = BLOGGERS[num - 1].id;
                if (!picked.includes(id)) picked.push(id);
              } else {
                const found = getBloggerById(tok);
                if (!found) {
                  throw new StarcastError('INVALID_SIGN', `无法识别的博主序号或 ID: "${tok}"`);
                }
                if (!picked.includes(found.id)) picked.push(found.id);
              }
            }
            if (picked.length > 0) chosenBloggers = picked;
          }
        }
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
    // Explicit sun/rising always wins — only calculate missing sign(s)
    const needsSun = !opts.sun;
    const needsRising = opts.rising === undefined;
    const calc =
      opts.birth && (needsSun || needsRising)
        ? calculateBirthSigns({
            birth: opts.birth,
            city: opts.city,
            lat: opts.lat,
            lng: opts.lng,
            tz: opts.tz,
          })
        : null;

    sun = opts.sun
      ? normalizeSign(opts.sun)
      : opts.birthday
        ? signFromBirthday(opts.birthday)
        : calc?.sun;

    if (opts.rising !== undefined) {
      const r = opts.rising.trim().toLowerCase();
      rising = !r || r === 'none' || r === 'null' ? null : normalizeSign(opts.rising);
    } else if (calc?.rising) {
      rising = calc.rising;
    }
  }

  const profile = updateProfile({
    sun,
    rising,
    bloggers: chosenBloggers,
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
