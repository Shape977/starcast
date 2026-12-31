import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { calculateBirthSigns } from '../core/astronomy.js';
import { BLOGGERS, getDefaultBloggerIds } from '../core/bloggers.js';
import { checkUpdates, fetchHoroscopes } from '../core/service.js';
import { loadProfile, updateProfile } from '../core/storage.js';
import type { PersonProfile } from '../core/types.js';
import { normalizeSign, signFromBirthday } from '../core/zodiac.js';

function textJson(data: unknown) {
  return {
    content: [
      {
        type: 'text' as const,
        text: JSON.stringify(data, null, 2),
      },
    ],
  };
}

function errorResult(err: unknown) {
  const payload =
    err && typeof err === 'object' && 'toJSON' in err && typeof (err as any).toJSON === 'function'
      ? (err as any).toJSON()
      : { error: { code: 'SOURCE_UNREACHABLE', message: err instanceof Error ? err.message : String(err) } };
  return {
    isError: true,
    content: [
      {
        type: 'text' as const,
        text: JSON.stringify(payload, null, 2),
      },
    ],
  };
}

export function createMcpServer(): McpServer {
  const server = new McpServer({
    name: 'starcast',
    version: '0.1.0',
  });

  server.registerTool(
    'get_profile',
    {
      title: '获取星座档案',
      description: '获取用户本地星座档案。首次使用请先调用此工具；若 initialized 为 false，请主动询问用户的太阳星座（及可选上升星座，不知道再引导提供出生时间+城市），并调用 list_bloggers 展示博主列表让用户勾选想关注的博主，再调用 set_profile 保存。',
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      inputSchema: {},
    },
    async () => {
      const profile = loadProfile();
      if (!profile) {
        return textJson({ initialized: false });
      }
      return textJson({ initialized: true, profile });
    },
  );

  server.registerTool(
    'calculate_signs',
    {
      title: '换算太阳与上升星座',
      description: '仅当用户不知道自己的太阳或上升星座时使用：根据阳历出生日期时间与城市（或经纬度+时区）在本地换算太阳与上升星座。出生时间与城市仅当次计算，不会保存。',
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      inputSchema: {
      birth: z.string().describe('出生日期时间，如 "1995-11-05 14:30" 或仅日期 "1995-11-05"'),
      city: z.string().optional().describe('出生城市，如 上海、北京、深圳、New York'),
      lat: z.number().optional().describe('自定义纬度（-66..66）'),
      lng: z.number().optional().describe('自定义经度（-180..180）'),
      tz: z.string().optional().describe('自定义时区（如 Asia/Shanghai 或 +08:00）'),
    },
    },
    async (args) => {
      try {
        return textJson(calculateBirthSigns(args));
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  server.registerTool(
    'set_profile',
    {
      title: '保存星座档案',
      description: '创建或局部更新用户本地星座档案。如果用户已知 sun/rising 请直接传入（不会重算）；仅在未知时传 birthday 或 birth+city 补算，出生信息不落盘。',
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
      inputSchema: {
      sun: z.string().optional().describe('太阳星座（如 天蝎座 / 天蝎 / scorpio）'),
      birthday: z.string().optional().describe('阳历生日（如 11-05），仅用于当次换算不存储'),
      rising: z.string().nullable().optional().describe('上升星座（可选，传 null 清空）'),
      birth: z.string().optional().describe('出生日期时间（如 "1995-11-05 14:30"），仅补算未提供的星座且不存储'),
      city: z.string().optional().describe('出生城市（搭配 birth 计算上升星座），不存储'),
      lat: z.number().optional().describe('自定义纬度（搭配 birth）'),
      lng: z.number().optional().describe('自定义经度（搭配 birth）'),
      tz: z.string().optional().describe('自定义时区（搭配 birth）'),
      bloggers: z.array(z.string()).optional().describe('默认关注的博主 ID 列表'),
      people: z
        .array(
          z.object({
            label: z.string().describe('亲友标签，如 伴侣'),
            sign: z.string().describe('星座'),
          }),
        )
        .optional()
        .describe('长期关注的亲友星座标签列表'),
    },
    },
    async (args) => {
      try {
        const needCalcSun = !args.sun && !args.birthday;
        const needCalcRising = args.rising === undefined;
        const calc =
          args.birth && (needCalcSun || needCalcRising)
            ? calculateBirthSigns({
                birth: args.birth,
                city: args.city,
                lat: args.lat,
                lng: args.lng,
                tz: args.tz,
              })
            : null;

        const sun = args.sun
          ? normalizeSign(args.sun)
          : args.birthday
            ? signFromBirthday(args.birthday)
            : calc?.sun;
        const rising =
          args.rising !== undefined
            ? args.rising === null || args.rising === '' || args.rising === 'none'
              ? null
              : normalizeSign(args.rising)
            : calc?.rising
              ? calc.rising
              : undefined;
        const people: PersonProfile[] | undefined = args.people?.map((p) => ({
          label: p.label.trim(),
          sign: normalizeSign(p.sign),
        }));
        const profile = updateProfile({
          sun,
          rising,
          people,
          bloggers: args.bloggers,
          defaultBloggers: getDefaultBloggerIds(),
        });
        return textJson({ initialized: true, profile });
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  server.registerTool(
    'list_bloggers',
    {
      title: '列出支持的博主',
      description: '列出 starcast 内置支持的星座博主及当前启用状态。',
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      inputSchema: {},
    },
    async () => {
      const profile = loadProfile();
      const active = profile?.bloggers?.length ? profile.bloggers : getDefaultBloggerIds();
      return textJson({
        bloggers: BLOGGERS.map((b) => ({
          ...b,
          enabled: active.includes(b.id),
        })),
      });
    },
  );

  server.registerTool(
    'check_updates',
    {
      title: '检查运势更新',
      description: '轻量检查各博主本期是否已发布、哪些星座尚未推送（不拉取全文）。',
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      inputSchema: {
      period: z.enum(['week', 'month', 'year', 'auto']).default('week'),
      signs: z.array(z.string()).optional(),
      person: z.string().optional(),
      include_people: z.boolean().optional(),
      bloggers: z.array(z.string()).optional(),
      next: z.boolean().optional(),
      year: z.number().int().optional(),
      refresh: z.boolean().optional(),
    },
    },
    async (args) => {
      try {
        const res = await checkUpdates({
          period: args.period,
          signs: args.signs,
          person: args.person,
          includePeople: args.include_people,
          bloggers: args.bloggers,
          next: args.next,
          year: args.year,
          refresh: args.refresh,
        });
        return textJson(res);
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  server.registerTool(
    'fetch_horoscope',
    {
      title: '拉取星座运势',
      description: '拉取并切片头部星座博主的周运/月运/年运原文。输出时先给简明共识与关键日期，再逐位博主分节详版展开、保留职场/财运/感情/健康等具体细节（避免过度压缩成一句话），必须附带博主署名与原文链接；同时有太阳与上升时以上升为主、太阳为辅。临时传入 signs 不会修改用户档案。',
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      inputSchema: {
      period: z.enum(['week', 'month', 'year', 'auto']).default('week'),
      signs: z.array(z.string()).optional().describe('临时查询指定星座（不修改默认档案）'),
      person: z.string().optional().describe('查询档案中保存的亲友标签'),
      include_people: z.boolean().optional().describe('是否一并拉取档案里的亲友星座'),
      bloggers: z.array(z.string()).optional().describe('临时指定博主 ID 列表'),
      only_new: z.boolean().optional().describe('仅返回尚未推送的新内容'),
      mark_delivered: z.boolean().optional().describe('拉取成功后标记为已推送'),
      refresh: z.boolean().optional().describe('跳过本地缓存强制刷新'),
      next: z.boolean().optional().describe('月运模式下查询下个月'),
      year: z.number().int().optional().describe('年运模式下指定年份'),
    },
    },
    async (args) => {
      try {
        const res = await fetchHoroscopes({
          period: args.period,
          signs: args.signs,
          person: args.person,
          includePeople: args.include_people,
          bloggers: args.bloggers,
          onlyNew: args.only_new,
          markDelivered: args.mark_delivered,
          refresh: args.refresh,
          next: args.next,
          year: args.year,
        });
        return textJson(res);
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  return server;
}

export async function startMcpServer(): Promise<void> {
  const server = createMcpServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
}
