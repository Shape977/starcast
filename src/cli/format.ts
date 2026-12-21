import type { BirthSignCalculation } from '../core/astronomy.js';
import type {
  BloggerConfig,
  CheckResult,
  DoctorResult,
  FetchResult,
  Profile,
} from '../core/types.js';

export function formatCalculation(calc: BirthSignCalculation): string {
  const lines = [
    `太阳星座: ${calc.sun}${calc.sun_degree !== null ? ` (${calc.sun_degree}°)` : ''}${calc.sun_near_cusp ? ' ⚠️ 接近星座交界' : ''}`,
  ];
  if (calc.rising) {
    lines.push(
      `上升星座: ${calc.rising}${calc.rising_degree !== null ? ` (${calc.rising_degree}°)` : ''}${calc.rising_near_cusp ? ' ⚠️ 接近星座交界，建议核对精确分钟' : ''}`,
    );
  } else {
    lines.push('上升星座: 未计算（需同时提供精确到分钟的出生时间与出生城市/经纬度）');
  }
  if (calc.location_used) {
    lines.push(`参考地点: ${calc.location_used}（时区 ${calc.tz_used ?? '未知'}）`);
  }
  lines.push('隐私说明: 出生时间与地点仅用于本次本地换算，不会落盘保存。');
  return lines.join('\n');
}

export function formatProfile(profile: Profile | null): string {
  if (!profile) {
    return [
      '尚未配置个人星座档案。',
      '运行 `starcast init` 启动交互向导，或执行：',
      '  starcast profile set --sun 天蝎座 --rising 天秤座',
    ].join('\n');
  }
  const lines = [
    `太阳星座: ${profile.sun}`,
    `上升星座: ${profile.rising ?? '未设置'}`,
    `关注博主: ${profile.bloggers.join(', ')}`,
  ];
  if (profile.people.length > 0) {
    lines.push(
      `亲友标签: ${profile.people.map((p) => `${p.label}=${p.sign}`).join('、')}`,
    );
  }
  lines.push(`更新时间: ${profile.updated_at}`);
  return lines.join('\n');
}

export function formatBloggers(
  bloggers: readonly BloggerConfig[],
  activeIds: string[],
): string {
  const active = new Set(activeIds);
  const lines = ['ID          名称                  周期          每周起止   状态'];
  for (const b of bloggers) {
    const idCol = b.id.padEnd(11, ' ');
    const nameCol = b.name.padEnd(14, ' ');
    const periodCol = b.periods.join('/').padEnd(14, ' ');
    const weekCol = b.weekStartDay === 4 ? '周四-周三' : '周一-周日';
    const status = active.has(b.id) ? '✅ 已启用' : '⬜ 可选';
    lines.push(`${idCol} ${nameCol} ${periodCol} ${weekCol}   ${status}`);
  }
  return lines.join('\n');
}

const PERIOD_LABEL = {
  week: '周运',
  month: '月运',
  year: '年运',
} as const;

export function formatFetchResult(res: FetchResult): string {
  const lines: string[] = [];
  const headerSigns = res.target_signs.join(' / ');
  const headerPeriods = res.periods_resolved.map((p) => PERIOD_LABEL[p]).join(' + ');
  lines.push(`✨ starcast · ${headerPeriods} ｜ ${headerSigns}`);
  lines.push('═'.repeat(60));

  if (res.items.length === 0) {
    lines.push('本次没有拉取到新的运势内容。');
  }

  for (const item of res.items) {
    lines.push('');
    lines.push(`▸ ${item.blogger_name} · ${PERIOD_LABEL[item.period]}${item.date_range ? `（${item.date_range}）` : ''}`);
    lines.push(`  标题: ${item.title}`);
    lines.push(`  来源: ${item.source_url}`);
    if (item.overview) {
      lines.push('');
      lines.push(`  【星象总述】`);
      lines.push(
        item.overview
          .split('\n')
          .map((l) => `  ${l}`)
          .join('\n'),
      );
    }
    for (const [sign, text] of Object.entries(item.sign_sections)) {
      if (!text) continue;
      lines.push('');
      lines.push(`  【${sign}】`);
      lines.push(
        text
          .split('\n')
          .map((l) => `  ${l}`)
          .join('\n'),
      );
      const signUrl = item.sign_urls?.[sign as keyof typeof item.sign_urls];
      if (signUrl && signUrl !== item.source_url) {
        lines.push(`  原文: ${signUrl}`);
      }
    }
    lines.push('─'.repeat(60));
  }

  if (res.skipped.length > 0) {
    lines.push('');
    lines.push('跳过 / 未更新：');
    for (const s of res.skipped) {
      lines.push(`  - [${PERIOD_LABEL[s.period]}] ${s.blogger_name}: ${s.message}`);
    }
  }

  lines.push('');
  lines.push('提示：内容仅供个人阅读，版权归原作者及来源站点所有。');
  return lines.join('\n');
}

export function formatCheckResult(res: CheckResult): string {
  const lines = [
    `检查周期: ${res.periods_resolved.map((p) => PERIOD_LABEL[p]).join(' + ')} ｜ 目标星座: ${res.target_signs.join(' / ')}`,
    '─'.repeat(60),
  ];
  for (const c of res.checks) {
    if (!c.supported) {
      lines.push(`- [${PERIOD_LABEL[c.period]}] ${c.blogger_name}: 不支持该周期`);
      continue;
    }
    if (c.error_code) {
      lines.push(`- [${PERIOD_LABEL[c.period]}] ${c.blogger_name}: 检查失败 (${c.error_code}) ${c.error_message ?? ''}`);
      continue;
    }
    if (!c.published) {
      lines.push(`- [${PERIOD_LABEL[c.period]}] ${c.blogger_name}: 暂未发布`);
      continue;
    }
    const status =
      c.new_signs.length > 0
        ? `🆕 有新内容 (${c.new_signs.join('、')})`
        : '✅ 已推送';
    lines.push(`- [${PERIOD_LABEL[c.period]}] ${c.blogger_name}: ${status} · ${c.title ?? ''}`);
    if (c.source_url) lines.push(`  ${c.source_url}`);
  }
  return lines.join('\n');
}

export function formatDoctorResult(res: DoctorResult): string {
  const lines = [
    `starcast doctor · 数据源: ${res.source}`,
    `配置目录: ${res.config_dir}`,
    '─'.repeat(60),
  ];
  for (const c of res.checks) {
    lines.push(`${c.ok ? '✅' : '❌'} ${c.name.padEnd(18, ' ')} ${c.message}`);
    if (c.url) lines.push(`   ${c.url}`);
  }
  lines.push('─'.repeat(60));
  lines.push(res.ok ? '整体状态: 正常' : '整体状态: 存在异常（请查看上方 ❌ 项）');
  return lines.join('\n');
}
