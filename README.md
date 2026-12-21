# starcast

> **不是罐头幸运色 API，是真人头部博主的多视角合盘。**
>
> Fetch, date-validate, and slice weekly / monthly / annual horoscopes from top Chinese astrology bloggers (Alex大叔, 苏珊米勒, 莫小奇, 闹闹女巫店, 玛法达, Pandora占星小巫, etc.) for AI Agents — via CLI, Skill, or stdio MCP.

---

## 为什么做 starcast？

- **比「幸运色罐头 API」好看得多**：追踪真实占星博主的周运、月运、年运，交给你的 AI Agent 做**共识 / 分歧 / 关键日期**交叉合盘。
- **比 Agent 临时联网搜更准更省 Token**：确定性代码层完成双路检索（防日运把月运挤出首页）、严格日期校验（兼容玛法达周四–周三跨周与跨年标题），**只切出你关心的星座段落**。
- **零外部 API Key、零遥测**：本地抓取 + 本地缓存 + 本地去重，总结直接复用你现有的 AI Agent。
- **跨工具共享档案**：`~/.config/starcast/profile.json` 存一次太阳/上升星座，多个 Agent 通用。

## 内置博主

| ID | 名称 | 默认启用 | 支持周期 | 每周起止 |
| :--- | :--- | :---: | :--- | :--- |
| `alex` | Alex大叔 | ✅ | 周 / 月 / 年 | 周一–周日 |
| `susan` | 苏珊米勒 | ✅ | 周 / 月 / 年 | 周一–周日 |
| `moxiaoqi` | 莫小奇（星座女神） | ✅ | 周 / 月 / 年 | 周一–周日 |
| `nvwudian` | 闹闹女巫店 | ✅ | 周 / 月 / 年 | 周一–周日 |
| `mafada` | 玛法达 | ✅ | 周 / 年 | **周四–下周三** |
| `pandora` | Pandora占星小巫 | ✅ | 周 / 月 / 年 | 周一–周日 |
| `panda` | 判答 | ⬜ | 周 / 月 / 年 | 周一–周日 |
| `lanlan` | 蓝蓝占星 | ⬜ | 周 / 月 / 年 | 周一–周日 |

## 快速开始

需要 **Node.js >= 18**。

```bash
npm install -g starcast
# 或者本地源码安装：npm install && npm run build && npm link

starcast init
```

`starcast init` 会引导你建档，并按你使用的宿主客户端**二选一**配置接入方式（同一客户端不要同时挂 Skill 和 MCP，避免重复工具占用上下文）：

- **Skill 模式**：适合能执行终端命令的 Coding Agent（`agy` / Codex / Claude Code / Cursor Agent），自动安装到 `~/.agents/skills/starcast/SKILL.md`。
- **MCP 模式**：适合不支持终端命令的桌面聊天客户端（Claude Desktop / Cherry Studio 等），打印 stdio MCP 配置片段：

```json
{
  "mcpServers": {
    "starcast": {
      "command": "starcast",
      "args": ["mcp"]
    }
  }
}
```

## 常用命令

```bash
# 终端直出（人类可读卡片）
starcast week
starcast month
starcast year

# 临时查朋友星座（绝不修改默认档案）
starcast fetch --period week --signs 白羊座 --json

# 档案管理（知道星座直接填；不知道可用出生时间+城市本地算，不落盘）
starcast profile show
starcast profile set --sun 天蝎座 --rising 天秤座
starcast profile set --birth "1995-11-05 14:30" --city 上海
starcast calc --birth "1995-11-05 14:30" --city 上海
starcast profile set --people 伴侣:双子座

# 定时巡检（自动包含周运 + 月初月运 + 跨年年运，按「周期+博主+星座」去重）
starcast check --period auto
starcast fetch --period auto --only-new --mark-delivered --no-input --json

# 博主列表 & 自诊断
starcast bloggers
starcast doctor
```

## 稳定错误码

| 错误码 | 含义 |
| :--- | :--- |
| `PROFILE_REQUIRED` | 尚未建档且未传 `--signs` |
| `AMBIGUOUS_BIRTHDAY` | 阳历生日落在星座交界日，请显式传 `--sun` |
| `INVALID_SIGN` | 无法识别的星座、日期或参数 |
| `SOURCE_UNREACHABLE` | 目标站点不可达或超时 |
| `PARSE_FAILED` | 页面结构变更，无法提取目标星座正文 |
| `NOT_PUBLISHED_YET` | 博主本期尚未发布或同步 |

## 维护与每日自检

仓库包含离线真实 HTML 样本测试（`npm test`）和 GitHub Actions 每日自检工作流（`.github/workflows/doctor.yml`）。

> 说明：GitHub Actions Runner 位于海外，请首次启用后确认其对数据源站点的连通性；如海外访问受限，请在发版前于本地运行 `starcast doctor --refresh`。

## 合规与版权声明

- 本工具**仅在用户本机抓取公开网页**供个人学习与阅读，不提供任何公共 API，不托管、不转发全文。
- 所有输出均强制附带博主署名与原文链接。
- **MIT 协议仅覆盖本工具源代码**，不包含抓取到的任何文章内容；文章版权归原作者及对应站点所有。如权利人提出移除请求，请提交 Issue，我们将及时移除对应数据源。
- 本工具**零遥测**，不收集任何用户星座、生日或使用数据。

## 贡献

想加一位你喜欢的博主？只需编辑 `src/data/bloggers.json` 并提 PR，详见 [CONTRIBUTING.md](CONTRIBUTING.md)。
