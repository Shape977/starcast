# `starcast` 设计文档（开源版 v1）

> 状态：已合入全部评审修正，待最终拍板后进入实施计划。确认后本文档同步存入 `~/project/starcast/docs/`。

## 1. 这是什么、为什么做

`starcast` 是一个开源的星座运势聚合与切片工具，帮星座爱好者把头部占星博主的**周运、月运、年运**按自己的星座精准抓回来，交给 AI Agent 做「多博主合盘」总结。

- **作者本人场景**：每天开发都会打开 `agy` / Codex / Cursor，既希望能随口问一句「这周如何」即时拿到合盘总结，也希望在 `agy` 里定时自动推送最新一期。
- **开源用户场景**：发到 GitHub 与 npm（已实测 npm 包名 `starcast` 未被占用，macOS / Linux 无同名系统命令冲突），让用各类本地 Coding Agent 或通用桌面 AI 客户端（Claude Desktop / Cherry Studio 等）的人都能一行命令装上即用。
- **核心价值**：Agent 自己临时联网搜极易搜到往年旧文或残缺搬运页，且十二星座全文动辄数万字浪费上下文。`starcast` 在确定性代码层完成**「多路查找 + 严格日期校验 + 只切目标星座 + 本地去重缓存」**，喂给 Agent 的内容又准又短。

---

## 2. 目标 / 非目标 / 反目标

### 目标（v1）
1. **核心引擎**：双路查找防漏抓、日期校验防旧文、按星座精准切片、本地缓存、细粒度已推去重。
2. **一个内核，按客户端类型清爽接入（不叠床架屋）**：
   - **CLI**（`starcast`）：既支持人类终端直出阅读（简写 `starcast week / month / year`），也支持 `--json` 供 Agent 调用；
   - **Skill**（`SKILL.md`）：面向能执行终端命令的 Coding Agent（`agy`、Codex、Claude Code、Cursor Agent），提供首次建档引导、多博主合盘总结模板与定时任务指引；
   - **MCP 服务**（`starcast mcp`，stdio）：面向不直接跑终端命令的桌面 AI 客户端（Claude Desktop、Cherry Studio 等）。**同一客户端内 Skill 与 MCP 二选一，绝不双挂**，避免工具重复与上下文浪费。
3. **首次使用建档记忆**：档案存本机用户目录，跨工具自动共享。
4. **一行安装与跨平台**：支持 `npm i -g starcast` 与 `npx starcast init`，兼容 macOS / Linux / Windows。
5. **开源级工程与维护设施**：离线真实 HTML 样本测试、每日线上自检 CI、`starcast doctor` 自诊断、博主配置化（`bloggers.json`）。
6. **作者本人落地部署**：独立仓库 `~/project/starcast` + Skill 安装 + **1 个统一的 `agy` 定时任务**（见 §7）。

### 非目标
- 不做日运抓取。
- v1 不内置大模型调用（总结由宿主 Agent 完成，全程零 API Key）。
- 不做对外 HTTP 服务、不接豆包 / ChatGPT（用户已拍板不纳入）。
- 不破解登录态、不绕过验证码或 Cloudflare（如 `astrologyzone.com`）。

### 反目标（技术上能跑，但产品上算失败）
1. 把往期旧文当成本期推送。
2. 被每日更新的日运把月初月运或年运挤出第一页导致漏抓。
3. 同一期同一段内容重复推送，或没有新内容时天天在会话里刷空消息打扰用户。
4. 临时查朋友星座时污染用户自己的默认档案，或把亲友星座一股脑塞进日常定时推送。
5. 后台无人值守运行时因等待终端输入而卡死。
6. 变成第三方版权内容的公共二次分发服务。

---

## 3. 合规底线

- **仅在用户本机抓取**供个人阅读，不提供任何公共 API，不托管、不转发全文。
- **输出强制带博主署名与原文链接**；Skill 与 MCP 返回值均要求在总结末尾列出来源与链接。
- **缓存仅存本机短期目录**，不进代码仓库、不上传。
- **礼貌抓取**：遵守 `robots.txt`（2026-12-21 实测神婆网 `robots.txt` 为全部允许），携带含项目地址的可识别 `User-Agent`，并发 ≤ 3，缓存有效期内不重复请求同一 URL。
- README 明确声明仅供个人学习与阅读、版权归原作者所有，并提供权利人移除渠道；MIT 协议仅覆盖工具代码。

---

## 4. 数据源与检索防漏设计

### 4.1 数据源范围
- **v1 实现神婆网**（`https://www.shenpowang.com`）：实测纯静态 HTML、无登录墙、覆盖全部 8 位内置博主。
- 代码按 `SourceAdapter` 接口抽象，星座百科网、运势大全网留作 v1.x 备用源扩展。

### 4.2 内置博主配置（`bloggers.json`，新增博主只需改配置提 PR）

| id | 名称 | 神婆网专栏 | 默认启用 | 支持周期 | 一周起止 |
| :--- | :--- | :--- | :---: | :--- | :--- |
| `alex` | Alex大叔 | `/dashi/alex/` | ✅ | 周 / 月 / 年 | 周一–周日 |
| `susan` | 苏珊米勒 | `/dashi/susanmiller/` | ✅ | 周 / 月 / 年 | 周一–周日 |
| `moxiaoqi` | 莫小奇（星座女神） | `/dashi/moxiaoqi/` | ✅ | 周 / 月 / 年 | 周一–周日 |
| `nvwudian` | 闹闹女巫店 | `/dashi/nvwudian/` | ✅ | 周 / 月 / 年 | 周一–周日 |
| `mafada` | 玛法达 | `/dashi/mafada/` | ✅ | 周 / 年 | **周四–下周三** |
| `pandora` | Pandora占星小巫 | `/dashi/pandora/` | ✅ | 周 / 月 / 年 | 周一–周日 |
| `panda` | 判答 | `/dashi/panda/` | ⬜ | 周 / 月 / 年 | 周一–周日 |
| `lanlan` | 蓝蓝占星 | `/dashi/lanlan/` | ⬜ | 周 / 月 / 年 | 周一–周日 |

### 4.3 双路检索 + 自动翻页（防止日运冲刷漏抓）
由于部分博主（如莫小奇、苏珊米勒、闹闹女巫店）每日更新日运，到了月中或月底，月初发布的月运/年运会被挤出专栏第 1 页。因此检索采用**双路合并**：
- **周运（`week`）**：扫描博主专栏第 1 页（`/dashi/<slug>/`）+ 周运频道（`/yunshi/meizhou/`）兜底。
- **月运（`month`）**：优先扫描月运聚合频道（`/yunshi/meiyue/` 前 2 页），若某位启用博主未命中，则在对应博主专栏自动向后翻最多 **3 页**（`index`、`p2.html`、`p3.html`）。
- **年运（`year`）**：优先扫描年份聚合频道（如 `/yunshi/2027/`、`/yunshi/2026/`），未命中则在博主专栏翻前 3 页。

### 4.4 两种详情页结构自适应提取（已实测）
1. **单页十二星座长文**（如 Alex大叔周运）：清洗 HTML 后按十二星座标题边界切出 `overview`（星象总述）与目标星座段落。
2. **索引页 + 单星座子页**（如苏珊米勒月运 `/yunshi/meiyue/d482215.html` → `/tianxie/show482113.html`）：识别到 12 星座独立子链接列表时，**仅请求目标星座对应的 1～2 个子页**提取正文。

---

## 5. 核心功能与命令契约

### 5.1 本地存储目录（默认 `~/.config/starcast/`，支持 `STARCAST_HOME` 覆盖，兼容 Windows `APPDATA`）
- `profile.json`：用户静态档案。
- `state.json`：已推送去重记录。
- `cache/`：HTTP 与解析缓存（专栏列表缓存 1 小时，已发布详情正文缓存至该周期结束，`--refresh` 可强制刷新）。

### 5.2 用户档案（`profile.json`）与默认查询边界
```json
{
  "sun": "天蝎座",
  "rising": "天秤座",
  "people": [{ "label": "伴侣", "sign": "双子座" }],
  "bloggers": ["alex", "susan", "moxiaoqi", "nvwudian", "mafada", "pandora"]
}
```
- **星座名归一化**：「天蝎」「天蝎座」「scorpio」「Scorpio」统一识别为标准名 `天蝎座`。
- **生日与上升星座换算**：已知太阳/上升星座时直接填写不重算；未知时支持 `starcast calc` 或 `profile set --birth "YYYY-MM-DD HH:mm" --city <城市>`（内置常用城市经纬度 + IANA 历史夏令时，也支持 `--lat --lng --tz`）本地计算太阳与上升星座。出生时间与城市仅当次换算，绝不落盘存储；仅传日期未传时间且落在交界日时返回 `AMBIGUOUS_BIRTHDAY`。
- **默认拉取范围**：不传 `--signs` 时，默认拉取及定时推送**仅包含用户本人的 `sun` + `rising`**（保持精炼）；`people` 中的亲友星座仅在用户主动问及亲友（Agent 传 `--signs` 或 `--person 伴侣`）或显式传 `--include-people` 时才拉取。

### 5.3 周期校验与细粒度去重
- **周运**：按每位博主自身的一周区间匹配**包含当天日期**的最新一期（排除含「每日 / 今日 / 感情」的标题），去重键使用该篇文章自身的起止期号（如玛法达 `week:2026-12-17_12-23`），确保周四更新的玛法达不会被周一窗口误杀。
- **月运**：匹配标题含目标年月（如 `2026年12月`）；每月 25 号起支持 `--next` 查下月。
- **年运**：11–12 月默认查下一年（如 `2027`），1–10 月默认查当年，支持 `--year <YYYY>` 指定。
- **去重粒度**：精确到 **`(period_key, blogger_id, sign)`**。即使某博主月初先发了太阳星座、隔天补齐上升星座，后续巡检也能精准补推未读的那一段，已推过的绝不重发。

### 5.4 CLI 命令设计
所有命令同时支持人类可读终端卡片排版（默认）与 `--json`（供 Agent 解析）；除交互终端下的 `starcast init` 外，任何命令永不阻塞等待 `stdin`。

| 命令 | 说明 |
| :--- | :--- |
| `starcast week` / `month` / `year` | **直觉简写**：等价于 `starcast fetch --period week\|month\|year`，终端直出清爽排版 |
| `starcast fetch --period <week\|month\|year\|auto> [选项]` | 核心拉取命令。支持 `--signs`（临时查不改档）、`--person <标签>`、`--include-people`、`--bloggers`、`--only-new`、`--mark-delivered`、`--refresh`、`--json`。其中 `--period auto` 专供统一巡检使用：自动拉取本周周运 +（每月 1–10 号顺带检查当月月运）+（12 月 15 日–1 月 10 日顺带检查新一年年运） |
| `starcast check [--period week\|month\|year\|auto]` | 仅检查各博主本期是否已出新、是否已推送，不拉长文 |
| `starcast init` | 交互向导（仅在 TTY 终端提问）：建档 + 按用户选择的客户端安装 Skill（`~/.agents/skills/starcast/`）**或**输出 MCP 配置（引导二选一，不双挂） |
| `starcast profile show / set` | 查看或局部更新个人档案与亲友标签 |
| `starcast bloggers` | 查看内置博主列表与启用状态 |
| `starcast doctor` | 自诊断网络连通性、各博主解析状态、档案完整性与缓存目录权限 |
| `starcast mcp` | 启动 stdio MCP 服务（供 Claude Desktop / Cherry Studio 等使用） |

**固定错误码**：`PROFILE_REQUIRED`、`AMBIGUOUS_BIRTHDAY`、`INVALID_SIGN`、`SOURCE_UNREACHABLE`、`PARSE_FAILED`、`NOT_PUBLISHED_YET`。

### 5.5 Skill 与 MCP 行为契约
- **Skill（`SKILL.md`）**：
  1. 首次被问运势时调 `starcast profile show --json`，未初始化则先问用户太阳星座（及可选上升星座）并建档；
  2. 日常问答调 `starcast fetch ... --json`，按 **「🎯 多博主共识 / 🔍 视角差异（注明博主）/ 📅 关键日期与提醒 / 📎 来源与原文链接（含未更说明）」** 结构输出，同时配置了太阳+上升时按「上升为主、太阳为辅」综合解读；
  3. 定时推送调用 `starcast fetch --period auto --only-new --mark-delivered --json`，并把每期生成的合盘总结顺手归档一份到 `~/project/starcast/digests/` 便于日后回看。
- **MCP（`starcast mcp`）**：暴露 `get_profile`、`set_profile`、`fetch_horoscope`、`check_updates`、`list_bloggers`，供不支持 CLI Skill 的桌面聊天客户端获得同等体验。

---

## 6. 开源质量与维护设施

- **离线 HTML Fixture 测试**：保存单页长文、Hub 索引子页、专栏翻页、聚合频道等真实脱敏网页样本，每次修改解析器必须跑通单测。
- **每日线上自检 CI**：GitHub Actions 每日跑一次 `starcast doctor --json`，解析失效自动建/更 Issue（搭建时先实测 GitHub 海外 Runner 对神婆网的连通性；若海外访问受限则在文档说明并改为发版前本地必跑脚本）。
- **开源标准文档**：MIT `LICENSE`、中英说明 `README.md`、`CONTRIBUTING.md`（教你 5 分钟加一位新博主）、`CHANGELOG.md`，零遥测不收集任何用户数据。

---

## 7. 作者本人的部署方案（本次一并落地）

1. **独立仓库**：创建 `/Users/shea.zhou/project/starcast`（独立 Git 仓库，与 `~/work` 工作目录彻底隔离），构建后通过 `npm link` 注册全局 `starcast` 命令。
2. **接入方式**：安装 `~/.agents/skills/starcast/SKILL.md`（供 `agy` / Codex / Cursor Agent 共用，**不在 `agy` 内重复挂载 MCP**）。
3. **1 个统一的 `agy` 定时任务（告别 4 个开关与连续空跑刷屏）**：
   - **任务名**：`Starcast 星座运势定时推送`（`starcast-digest`）
   - **Cron 时间**：`CRON_TZ=Asia/Shanghai 0 10 * * 1,4`（**每周一、周四上午 10:00**，启用 `--reuse-conversation` 汇入同一个专属星座会话；Mac 睡眠唤醒后 `agy` 会自动合并补跑一次）
   - **为什么周一 + 周四最妙**：
     - **周一 10:00**：集中推送 Alex大叔、莫小奇、闹闹女巫店、Pandora、苏珊米勒的本周周运；若正逢月初（1–10 号）或跨年（12.15–1.10），`--period auto --only-new` 会自动把刚出炉的月运/年运一并合盘推给你；
     - **周四 10:00**：刚好接住固定周四更新的**玛法达**周运，同时把周二～周四期间晚发的苏珊米勒月运或其他迟更博主一并补齐！
     - 几乎每次触发都有干货，既只需在面板点 **1 次 Enable**，又彻底消灭了“月初月底连着十天刷无更新”的打扰。
   - **历史归档**：每次定时总结同步保存至 `~/project/starcast/digests/<YYYY-MM-DD>.md`，年底随时复盘准不准。

---

## 8. 后续路线图（不在 v1）

- **v1.x**：接入星座百科网 / 运势大全网作为备用自动切换源；验证海外连通性后提供「Fork 仓库 + GitHub Actions 免费推手机（Bark / PushPlus / 邮箱）」模板。
