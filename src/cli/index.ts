import { Command } from 'commander';
import { calculateBirthSigns } from '../core/astronomy.js';
import { BLOGGERS, getBloggerById, getDefaultBloggerIds } from '../core/bloggers.js';
import { isStarcastError, StarcastError } from '../core/errors.js';
import { checkUpdates, fetchHoroscopes, runDoctor } from '../core/service.js';
import { loadProfile, updateProfile } from '../core/storage.js';
import type { PeriodArg, PersonProfile } from '../core/types.js';
import { normalizeSign, signFromBirthday } from '../core/zodiac.js';
import {
  formatBloggers,
  formatCalculation,
  formatCheckResult,
  formatDoctorResult,
  formatFetchResult,
  formatProfile,
} from './format.js';
import { runInit } from './init.js';
import { startMcpServer } from '../mcp/server.js';

function parseCsv(val?: string): string[] | undefined {
  if (!val) return undefined;
  const parts = val
    .split(/[,，]/)
    .map((s) => s.trim())
    .filter(Boolean);
  return parts.length > 0 ? parts : undefined;
}

function parsePeopleArg(entries: string[]): PersonProfile[] {
  return entries.map((raw) => {
    const idx = raw.search(/[:：=]/);
    if (idx <= 0 || idx === raw.length - 1) {
      throw new StarcastError(
        'INVALID_SIGN',
        `亲友格式不正确: "${raw}"。请使用 "标签:星座" 格式（如 伴侣:双子座）。`,
      );
    }
    return {
      label: raw.slice(0, idx).trim(),
      sign: normalizeSign(raw.slice(idx + 1).trim()),
    };
  });
}

function handleCliError(err: unknown, asJson: boolean): never {
  if (isStarcastError(err)) {
    if (asJson) {
      process.stdout.write(JSON.stringify(err.toJSON(), null, 2) + '\n');
    } else {
      process.stderr.write(`[${err.code}] ${err.message}\n`);
    }
    process.exit(1);
  }
  const msg = err instanceof Error ? err.message : String(err);
  if (asJson) {
    process.stdout.write(
      JSON.stringify({ error: { code: 'UNKNOWN_ERROR', message: msg } }, null, 2) + '\n',
    );
  } else {
    process.stderr.write(`错误: ${msg}\n`);
  }
  process.exit(1);
}

interface FetchCliFlags {
  period?: string;
  signs?: string;
  person?: string;
  includePeople?: boolean;
  bloggers?: string;
  onlyNew?: boolean;
  markDelivered?: boolean;
  refresh?: boolean;
  next?: boolean;
  year?: string;
  noInput?: boolean;
  json?: boolean;
}

function addFetchOptions(cmd: Command): Command {
  return cmd
    .option('--signs <list>', '临时查询指定星座（逗号分隔，不修改默认档案）')
    .option('--person <label>', '查询档案中已保存的亲友标签')
    .option('--include-people', '一并拉取档案里的亲友星座', false)
    .option('--bloggers <list>', '临时指定博主 ID（逗号分隔）')
    .option('--only-new', '仅返回尚未推送的新内容', false)
    .option('--mark-delivered', '成功后将本次返回星座标记为已推送', false)
    .option('--refresh', '跳过本地缓存强制刷新', false)
    .option('--next', '月运模式下查询下个月', false)
    .option('--year <YYYY>', '年运模式下指定年份')
    .option('--no-input', '无人值守模式（兼容标志，命令本身永不阻塞）')
    .option('--json', '输出结构化 JSON', false);
}

async function execFetch(period: PeriodArg, flags: FetchCliFlags) {
  try {
    const yearNum = flags.year ? Number(flags.year) : undefined;
    if (flags.year && (!Number.isInteger(yearNum) || yearNum! < 2000 || yearNum! > 2100)) {
      throw new StarcastError('INVALID_SIGN', `无效的年份: ${flags.year}`);
    }
    const res = await fetchHoroscopes({
      period,
      signs: parseCsv(flags.signs),
      person: flags.person,
      includePeople: flags.includePeople,
      bloggers: parseCsv(flags.bloggers),
      onlyNew: flags.onlyNew,
      markDelivered: flags.markDelivered,
      refresh: flags.refresh,
      next: flags.next,
      year: yearNum,
    });
    if (flags.json) {
      process.stdout.write(JSON.stringify(res, null, 2) + '\n');
    } else {
      process.stdout.write(formatFetchResult(res) + '\n');
    }
  } catch (err) {
    handleCliError(err, Boolean(flags.json));
  }
}

export function buildProgram(): Command {
  const program = new Command();
  program
    .name('starcast')
    .description('抓取并切片头部星座博主的周运、月运、年运，为 AI Agent 提供多博主合盘原料')
    .version('0.1.0');

  // Intuitive shortcuts: starcast week / month / year
  for (const p of ['week', 'month', 'year'] as const) {
    const desc = p === 'week' ? '拉取本周运势' : p === 'month' ? '拉取本月运势' : '拉取年度运势';
    addFetchOptions(program.command(p).description(desc)).action((flags: FetchCliFlags) =>
      execFetch(p, flags),
    );
  }

  addFetchOptions(
    program
      .command('fetch')
      .description('按周期拉取并切片运势（支持 auto 统一巡检）')
      .option('--period <period>', '周期: week | month | year | auto', 'week'),
  ).action((flags: FetchCliFlags) => {
    const p = (flags.period ?? 'week').toLowerCase();
    if (!['week', 'month', 'year', 'auto'].includes(p)) {
      handleCliError(
        new StarcastError('INVALID_SIGN', `不支持的周期: "${flags.period}"，可选 week | month | year | auto`),
        Boolean(flags.json),
      );
    }
    return execFetch(p as PeriodArg, flags);
  });

  program
    .command('check')
    .description('轻量检查各博主本期是否已更新、是否已推送')
    .option('--period <period>', '周期: week | month | year | auto', 'week')
    .option('--signs <list>', '临时指定星座（逗号分隔）')
    .option('--person <label>', '查询档案中的亲友标签')
    .option('--include-people', '一并检查亲友星座', false)
    .option('--bloggers <list>', '临时指定博主 ID（逗号分隔）')
    .option('--refresh', '跳过本地缓存强制刷新', false)
    .option('--next', '月运模式下检查下个月', false)
    .option('--year <YYYY>', '年运模式下指定年份')
    .option('--no-input', '无人值守模式')
    .option('--json', '输出结构化 JSON', false)
    .action(async (flags: FetchCliFlags) => {
      try {
        const p = (flags.period ?? 'week').toLowerCase();
        if (!['week', 'month', 'year', 'auto'].includes(p)) {
          throw new StarcastError('INVALID_SIGN', `不支持的周期: "${flags.period}"`);
        }
        const res = await checkUpdates({
          period: p as PeriodArg,
          signs: parseCsv(flags.signs),
          person: flags.person,
          includePeople: flags.includePeople,
          bloggers: parseCsv(flags.bloggers),
          refresh: flags.refresh,
          next: flags.next,
          year: flags.year ? Number(flags.year) : undefined,
        });
        if (flags.json) {
          process.stdout.write(JSON.stringify(res, null, 2) + '\n');
        } else {
          process.stdout.write(formatCheckResult(res) + '\n');
        }
      } catch (err) {
        handleCliError(err, Boolean(flags.json));
      }
    });

  program
    .command('calc')
    .description('按阳历出生时间与城市本地计算太阳星座和上升星座（不落盘保存）')
    .requiredOption('--birth <datetime>', '出生日期时间（如 "1995-11-05 14:30" 或 "1995-11-05"）')
    .option('--city <city>', '出生城市（如 上海、北京、深圳、New York）')
    .option('--lat <lat>', '自定义纬度（-66..66）')
    .option('--lng <lng>', '自定义经度（-180..180）')
    .option('--tz <tz>', '自定义时区（IANA 如 Asia/Shanghai 或偏移如 +08:00）')
    .option('--json', '输出结构化 JSON', false)
    .action(
      (flags: {
        birth: string;
        city?: string;
        lat?: string;
        lng?: string;
        tz?: string;
        json?: boolean;
      }) => {
        try {
          const calc = calculateBirthSigns({
            birth: flags.birth,
            city: flags.city,
            lat: flags.lat !== undefined ? Number(flags.lat) : undefined,
            lng: flags.lng !== undefined ? Number(flags.lng) : undefined,
            tz: flags.tz,
          });
          if (flags.json) {
            process.stdout.write(JSON.stringify(calc, null, 2) + '\n');
          } else {
            process.stdout.write(formatCalculation(calc) + '\n');
          }
        } catch (err) {
          handleCliError(err, Boolean(flags.json));
        }
      },
    );

  const profileCmd = program.command('profile').description('查看或修改本地星座档案');

  profileCmd
    .command('show')
    .description('查看当前星座档案')
    .option('--json', '输出结构化 JSON', false)
    .action((flags: { json?: boolean }) => {
      const profile = loadProfile();
      if (flags.json) {
        process.stdout.write(
          JSON.stringify(profile ? { initialized: true, profile } : { initialized: false }, null, 2) + '\n',
        );
      } else {
        process.stdout.write(formatProfile(profile) + '\n');
      }
    });

  profileCmd
    .command('set')
    .description('创建或局部更新星座档案（显式传入 --sun/--rising 时优先保留、不重算）')
    .option('--sun <sign>', '太阳星座（如 天蝎座 / 天蝎 / scorpio）')
    .option('--birthday <MM-DD>', '阳历生日（仅用于换算太阳星座，不存储）')
    .option('--rising <sign>', '上升星座（传 none 清空）')
    .option('--birth <datetime>', '出生日期时间（如 "1995-11-05 14:30"，仅用于补算未提供的星座，不存储）')
    .option('--city <city>', '出生城市（搭配 --birth 计算上升星座，不存储）')
    .option('--lat <lat>', '自定义纬度（搭配 --birth）')
    .option('--lng <lng>', '自定义经度（搭配 --birth）')
    .option('--tz <tz>', '自定义时区（搭配 --birth）')
    .option('--bloggers <list>', '默认关注博主 ID（逗号分隔）')
    .option('--people <list>', '设置亲友标签（格式 标签:星座,标签2:星座2，传 none 清空）')
    .option('--json', '输出结构化 JSON', false)
    .action(
      (flags: {
        sun?: string;
        birthday?: string;
        rising?: string;
        birth?: string;
        city?: string;
        lat?: string;
        lng?: string;
        tz?: string;
        bloggers?: string;
        people?: string;
        json?: boolean;
      }) => {
        try {
          const needCalcSun = !flags.sun && !flags.birthday;
          const needCalcRising = flags.rising === undefined;
          const calc =
            flags.birth && (needCalcSun || needCalcRising)
              ? calculateBirthSigns({
                  birth: flags.birth,
                  city: flags.city,
                  lat: flags.lat !== undefined ? Number(flags.lat) : undefined,
                  lng: flags.lng !== undefined ? Number(flags.lng) : undefined,
                  tz: flags.tz,
                })
              : null;

          const sun = flags.sun
            ? normalizeSign(flags.sun)
            : flags.birthday
              ? signFromBirthday(flags.birthday)
              : calc?.sun;
          const rising =
            flags.rising !== undefined
              ? ['none', 'null', ''].includes(flags.rising.trim().toLowerCase())
                ? null
                : normalizeSign(flags.rising)
              : calc?.rising
                ? calc.rising
                : undefined;

          let bloggers: string[] | undefined;
          if (flags.bloggers !== undefined) {
            const parsed = parseCsv(flags.bloggers) ?? [];
            for (const id of parsed) {
              if (!getBloggerById(id)) {
                throw new StarcastError('INVALID_SIGN', `未知的博主 ID: "${id}"`);
              }
            }
            bloggers = parsed.map((id) => id.toLowerCase());
          }

          let people: PersonProfile[] | undefined;
          if (flags.people !== undefined) {
            if (['none', 'null', ''].includes(flags.people.trim().toLowerCase())) {
              people = [];
            } else {
              people = parsePeopleArg(parseCsv(flags.people) ?? []);
            }
          }

          const existing = loadProfile();
          if (!sun && !existing) {
            throw new StarcastError(
              'PROFILE_REQUIRED',
              '首次建档需要提供 --sun <星座> 或 --birthday <MM-DD>。',
            );
          }

          const saved = updateProfile({
            sun,
            rising,
            bloggers,
            people,
            defaultBloggers: getDefaultBloggerIds(),
          });
          if (flags.json) {
            process.stdout.write(JSON.stringify({ initialized: true, profile: saved }, null, 2) + '\n');
          } else {
            process.stdout.write('已保存个人档案：\n' + formatProfile(saved) + '\n');
          }
        } catch (err) {
          handleCliError(err, Boolean(flags.json));
        }
      },
    );

  program
    .command('bloggers')
    .description('列出所有内置博主及启用状态')
    .option('--json', '输出结构化 JSON', false)
    .action((flags: { json?: boolean }) => {
      const profile = loadProfile();
      const activeIds = profile?.bloggers?.length ? profile.bloggers : getDefaultBloggerIds();
      if (flags.json) {
        process.stdout.write(
          JSON.stringify(
            { bloggers: BLOGGERS.map((b) => ({ ...b, enabled: activeIds.includes(b.id) })) },
            null,
            2,
          ) + '\n',
        );
      } else {
        process.stdout.write(formatBloggers(BLOGGERS, activeIds) + '\n');
      }
    });

  program
    .command('init')
    .description('初始化向导：建档 + 安装 Skill 或输出 MCP 配置（同一客户端二选一）')
    .option('--sun <sign>', '太阳星座')
    .option('--birthday <MM-DD>', '阳历生日（仅用于换算）')
    .option('--rising <sign>', '上升星座（可选）')
    .option('--birth <datetime>', '出生日期时间（如 "1995-11-05 14:30"，仅用于补算）')
    .option('--city <city>', '出生城市（搭配 --birth 计算上升星座）')
    .option('--lat <lat>', '自定义纬度')
    .option('--lng <lng>', '自定义经度')
    .option('--tz <tz>', '自定义时区')
    .option('--bloggers <list>', '默认博主 ID（逗号分隔）')
    .option('--mode <mode>', '接入方式: skill | mcp | none')
    .option('--json', '输出结构化 JSON', false)
    .action(
      async (flags: {
        sun?: string;
        birthday?: string;
        rising?: string;
        birth?: string;
        city?: string;
        lat?: string;
        lng?: string;
        tz?: string;
        bloggers?: string;
        mode?: string;
        json?: boolean;
      }) => {
        try {
          const mode = flags.mode as 'skill' | 'mcp' | 'none' | undefined;
          if (mode && !['skill', 'mcp', 'none'].includes(mode)) {
            throw new StarcastError('INVALID_SIGN', `不支持的模式: "${flags.mode}"，可选 skill | mcp | none`);
          }
          const res = await runInit({
            sun: flags.sun,
            birthday: flags.birthday,
            rising: flags.rising,
            birth: flags.birth,
            city: flags.city,
            lat: flags.lat !== undefined ? Number(flags.lat) : undefined,
            lng: flags.lng !== undefined ? Number(flags.lng) : undefined,
            tz: flags.tz,
            bloggers: parseCsv(flags.bloggers),
            mode,
            json: flags.json,
          });
          if (flags.json) {
            process.stdout.write(JSON.stringify(res, null, 2) + '\n');
          } else {
            process.stdout.write('\n✅ 档案已保存：\n' + formatProfile(res.profile) + '\n');
            if (res.skill_path) {
              process.stdout.write(`\n✅ Skill 已安装至: ${res.skill_path}\n`);
              process.stdout.write('   现在可以直接在 agy / Codex / Cursor 里问「我这周运势如何？」\n');
            }
            if (res.mcp_snippet) {
              process.stdout.write('\n📋 将以下配置添加到 Claude Desktop / Cherry Studio 的 MCP 设置中：\n');
              process.stdout.write(res.mcp_snippet + '\n');
            }
          }
        } catch (err) {
          handleCliError(err, Boolean(flags.json));
        }
      },
    );

  program
    .command('doctor')
    .description('自诊断网络连通性、各博主解析状态与本地配置')
    .option('--refresh', '跳过缓存实时检测', false)
    .option('--json', '输出结构化 JSON', false)
    .action(async (flags: { refresh?: boolean; json?: boolean }) => {
      try {
        const res = await runDoctor({ refresh: flags.refresh });
        if (flags.json) {
          process.stdout.write(JSON.stringify(res, null, 2) + '\n');
        } else {
          process.stdout.write(formatDoctorResult(res) + '\n');
        }
        if (!res.ok) process.exit(1);
      } catch (err) {
        handleCliError(err, Boolean(flags.json));
      }
    });

  program
    .command('mcp')
    .description('启动 stdio MCP 服务（供 Claude Desktop / Cherry Studio 等使用）')
    .action(async () => {
      await startMcpServer();
    });

  return program;
}

const program = buildProgram();
program.parseAsync(process.argv).catch((err) => {
  handleCliError(err, process.argv.includes('--json'));
});
