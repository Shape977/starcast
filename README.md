# ✨ starcast

[![CI](https://github.com/Shape977/starcast/actions/workflows/ci.yml/badge.svg)](https://github.com/Shape977/starcast/actions/workflows/ci.yml)
[![Daily Source Doctor](https://github.com/Shape977/starcast/actions/workflows/doctor.yml/badge.svg)](https://github.com/Shape977/starcast/actions/workflows/doctor.yml)
[![Node.js >= 18](https://img.shields.io/badge/node-%3E%3D18-brightgreen.svg)](https://nodejs.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

**把真人头部占星博主的周运、月运、年运精准切给你常用的 AI Agent，一句话生成多视角交叉合盘。**

`starcast` 是一个本地运行的星座运势抓取、期号校验与按星座切片工具，同时提供 **CLI**、**Agent Skill** 和 **stdio MCP Server**。零外部 API Key、零遥测，直接复用你手头现成的 Claude、Cursor、Codex、Antigravity 或 Cherry Studio。

---

## 痛点：为什么不直接让 AI 联网搜？

| 常见做法 | 实际体验 | `starcast` 怎么做 |
| :--- | :--- | :--- |
| **让 AI 自己联网搜** | 极易搜出往年同名旧文或残缺搬运页；或者把十二星座两三万字全文塞进上下文，费 Token 还容易串台 | **期号硬校验 + 精准切片**：严格核对当前周期与年份，只切出你的「太阳 + 上升」段落，省掉 90% 无关上下文 |
| **自己挨个刷公众号** | 月初发的月运很快被日运冲到第 3 页；玛法达周四更、其他博主周一更，翻完 6 篇也没法横向对比 | **双路检索 + 自动翻页**：聚合频道与博主专栏双路兜底，兼容不同周起始日，一次拉齐所有订阅博主 |
| **看普通星座 App** | 只有「幸运色 + 三句罐头鸡汤」，看不到具体职场、财务、感情细节，也不懂「上升为主、太阳为辅」 | **保留原汁原味细节 + 本地算上升**：内置天文星历本地换算太阳/上升星座，引导 AI 输出「顶部共识速览 + 逐位博主详版」 |

---

## 效果预览

在接入 Skill 或 MCP 后，你只需要随口问一句 **`「帮我看看这周运势」`**，Agent 会调用 `starcast` 拿到当期切片并输出如下结构的合盘：

```markdown
✨ 2026 年 12 月第 4 周运势（12.21–12.27）｜参考：上升天秤座（主）/ 太阳天蝎座（辅）

### 🎯 核心共识（速览）
- 沟通、签约与年度复盘迎来黄金窗口，但受海王星互动影响，务必备份数据、核对文书细节（Alex大叔、莫小奇、闹闹女巫店）
- 年底临时邀约与琐碎急件增多，周中适合短途散心，周末留出独处休养时间（苏珊米勒、玛法达、Pandora）

### 📅 关键日期
- 12 月 22 日（周二）：幸运日（闹闹女巫店）；太阳/海王星角冲，留意信息核实（玛法达）
- 12 月 24 日（周四）：巨蟹座满月，出行、家庭或居住相关事务迎来节点（Alex大叔、苏珊米勒）
- 12 月 25–26 日（周五–周六）：水星进入摩羯座，利定预算、签协议与规划新年事务（苏珊米勒、闹闹女巫店）

---

### 📖 逐位博主详版
#### 1. Alex大叔（12.21–12.27）· [原文](https://www.shenpowang.com/...)
- **整体 / 星象**：适合处理谈判、面试、考试、培训，可能迎来「第一次」的新鲜体验...
- **事业 / 避坑**：效率提升但会议密集；避免迟到、及时备份数据，切忌发错信息或轻易替人担保扛责...
- **感情 / 健康**：不要太早太快承诺什么；留意过敏与呼吸道。

#### 2. 莫小奇（星座女神）（12.21–12.27）· [原文](https://www.shenpowang.com/...)
- **事业与财富**：签约谈判黄金期，财务有奖金或投资回款好消息...
- **能量评分**：总体 83｜财富 91｜事业 85｜健康 79｜感情 74（幸运水晶：紫水晶）
...（其余订阅博主依次完整展开，不压成一句话）
```

---

## 30 秒快速开始

环境要求：**Node.js >= 18**。

```bash
git clone https://github.com/Shape977/starcast.git
cd starcast
npm install && npm run build && npm link
```

安装完成后运行交互式初始化向导：

```bash
starcast init
```

向导会带你一步完成三件事：
1. **建立个人星座档案**：知道太阳/上升星座直接填；不知道上升星座？输入**阳历出生年月日时分 + 出生城市**即可在本地算出（**出生信息仅当次计算，绝不落盘保存**）。
2. **勾选常看博主**：从内置 8 位头部博主中自由挑选你的订阅组合。
3. **配置 AI 客户端接入**：按你用的工具自动安装 **Skill** 或生成 **MCP** 配置片段。

---

## 三种使用方式（按需选一种）

> 💡 **提示**：在同一个 AI 客户端里，**Skill 与 MCP 二选一即可**，不要同时挂载，避免工具重复占用上下文。

### 1. Coding Agent 接入（Skill 模式）
适用：**Claude Code / Codex / Cursor / Antigravity (`agy`)** 等支持执行终端命令的 Agent。

`starcast init` 选择 `skill` 后会自动安装至 `~/.agents/skills/starcast/SKILL.md`。之后无需记任何命令，直接在对话框里自然提问：
- *「帮我看看这周运势」* / *「下个月月运出了吗」* / *「看看我的 2027 年运」*
- *「我是 1995 年 11 月 5 日 14:30 在上海出生的，帮我算下上升星座」*
- *「帮我看看白羊座这周咋样」*（临时查询朋友星座，**绝不修改**你的默认档案）

### 2. 桌面聊天客户端接入（stdio MCP 模式）
适用：**Claude Desktop / Cherry Studio** 等不直接跑终端命令的客户端。

在客户端的 MCP 配置中加入：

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

内置暴露 6 个 MCP Tools：`get_profile`、`set_profile`、`calculate_signs`、`fetch_horoscope`、`check_updates`、`list_bloggers`。

### 3. 终端直出（CLI 模式）
不通过 AI，也可以直接在终端阅读排版清爽的切片卡片：

```bash
starcast week              # 看本周周运
starcast month             # 看本月月运（月底可加 --next 看下月）
starcast year              # 看年度运势（11–12 月自动切下一年，或加 --year 2027）
```

---

## 内置博主矩阵

| ID | 博主 | 看点与风格侧重 | 支持周期 | 每周起止 | 默认启用 |
| :--- | :--- | :--- | :--- | :--- | :---: |
| `alex` | **Alex大叔** | 细节最全，职场人际、合作文书与避坑提醒极具体 | 周 / 月 / 年 | 周一–周日 | ✅ |
| `susan` | **苏珊米勒** | 古典占星大家，侧重行运星象节奏（月运尤为详尽） | 周 / 月 / 年 | 周一–周日 | ✅ |
| `moxiaoqi` | **莫小奇（星座女神）** | 事业财运、情感心理分析 + 各项能量评分与水晶锦囊 | 周 / 月 / 年 | 周一–周日 | ✅ |
| `nvwudian` | **闹闹女巫店** | 短小精悍，含红黑榜与每周幸运数字 / 幸运日 / 幸运色 | 周 / 月 / 年 | 周一–周日 | ✅ |
| `mafada` | **玛法达** | 固定**周四**更新，宏观星兆趋势与散文式断语 | 周 / 年 | **周四–下周三** | ✅ |
| `pandora` | **Pandora占星小巫** | 塔罗牌面解读，覆盖事业、学业考试、单身/有伴桃花 | 周 / 月 / 年 | 周一–周日 | ✅ |
| `panda` | **判答** | 节奏明快、职场与感情实操性强 | 周 / 月 / 年 | 周一–周日 | ⬜ |
| `lanlan` | **蓝蓝占星** | 传统占星视角，偏重现实生活与财运落地 | 周 / 月 / 年 | 周一–周日 | ⬜ |

随时调整你关注的博主名单：

```bash
starcast bloggers
starcast profile set --bloggers alex,susan,nvwudian,mafada,panda
```

---

## 进阶用法

### 本地天文换算太阳与上升星座（零隐私落盘）
内置 90+ 国内外常见城市经纬度及 IANA 历史夏令时修正；若出生在县城或小众地区，也支持直接传经纬度：

```bash
# 按城市计算（仅当次输出，不改档案、不存生日）
starcast calc --birth "1995-11-05 14:30" --city 上海

# 按精确经纬度计算（适合县城或小众出生地）
starcast calc --birth "1998-05-20 08:15" --lat 26.87 --lng 100.23 --tz Asia/Shanghai

# 计算并直接写入个人档案（档案仅保存最终星座名称，不保存出生时间与地点）
starcast profile set --birth "1995-11-05 14:30" --city 上海
```

### 亲友标签与临时查询隔离
日常默认只拉取你自己的 `sun` + `rising`；你可以给伴侣或家人存一个标签，按需点名查询，互不干扰：

```bash
# 保存亲友标签
starcast profile set --people 伴侣:双子座,闺蜜:狮子座

# 按标签查亲友 / 临时查任意星座
starcast week --person 伴侣
starcast month --signs 白羊座,金牛座
```

### 增量去重与定时巡检
如果你喜欢配定时任务，`--period auto` 会自动组合「本周周运 + 月初月运（1–10 日）+ 跨年年运（12.15–1.10）」，并按 `(期号, 博主, 星座)` 细粒度去重，迟更博主后续补发也能精准补推、已读绝不重发：

```bash
starcast check --period auto
starcast fetch --period auto --only-new --mark-delivered --no-input --json
```

---

## CLI 命令与存储说明

| 命令 | 说明 |
| :--- | :--- |
| `starcast init` | 交互式建档 + 安装 Skill 或打印 MCP 配置 |
| `starcast week \| month \| year [选项]` | 按周期拉取运势（加 `--json` 输出结构化 JSON） |
| `starcast fetch --period <week\|month\|year\|auto>` | 完整拉取命令，支持 `--signs`、`--person`、`--bloggers`、`--only-new`、`--mark-delivered`、`--refresh` |
| `starcast check [--period ...]` | 轻量检查各博主本期是否已发新文、是否已读 |
| `starcast calc --birth <时间> [--city <城市>]` | 本地天文计算太阳与上升星座 |
| `starcast profile show \| set` | 查看或局部更新本地档案 |
| `starcast bloggers` | 查看内置博主列表与启用状态 |
| `starcast doctor [--refresh]` | 自诊断数据源连通性、8 位博主实时解析状态与缓存目录权限 |
| `starcast mcp` | 启动 stdio MCP 服务 |

**本地数据目录**（默认 `~/.config/starcast/`，Windows 为 `%APPDATA%\starcast`，可通过环境变量 `STARCAST_HOME` 覆盖）：
- `profile.json`：太阳/上升星座、订阅博主 ID 与亲友标签
- `state.json`：已推送期号去重记录
- `cache/`：短期网页与解析缓存（列表 1 小时过期，正文缓存至当期结束，避免频繁请求源站）

**稳定错误码**（供脚本与 Agent 判断）：
`PROFILE_REQUIRED` · `AMBIGUOUS_BIRTHDAY` · `INVALID_SIGN` · `SOURCE_UNREACHABLE` · `PARSE_FAILED` · `NOT_PUBLISHED_YET`

---

## 贡献与扩展

想加入你常看的其他占星博主？只需在 [`src/data/bloggers.json`](src/data/bloggers.json) 中加几行配置并用 `starcast doctor` 验证即可，5 分钟搞定，详见 [CONTRIBUTING.md](CONTRIBUTING.md)。

仓库配有离线 HTML 样本单测（`npm test`）与每日线上连通性巡检工作流（[`.github/workflows/doctor.yml`](.github/workflows/doctor.yml)）。

## 合规与版权声明

- **个人本地阅读工具**：`starcast` 仅在用户本机按需请求公开网页并切片供个人阅读，不提供任何公共 API 服务，不托管、不二次分发原文。
- **署名与原文直达**：CLI、Skill 与 MCP 均强制保留博主署名与原文链接。
- **零遥测与隐私保护**：无任何埋点或数据上传；用于换算星座的出生时间与地点仅在本地内存中当次计算，从不写入磁盘。
- **许可证范围**：仓库内的工具源代码基于 [MIT License](LICENSE) 开源；所抓取文章的著作权归原作者及对应站点所有。如相关权利人有移除需求，请提交 Issue，我们将第一时间处理。
