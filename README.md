# starcast

[![M8ven Verified](https://m8ven.ai/badge/mcp/shape977/starcast?variant=verified)](https://m8ven.ai/mcp/shape977/starcast?s=readme)

抓取头部占星博主的**周运、月运、年运**，按你的星座精准切片后交给 AI，一句话生成**多博主合盘总结**。

- **准且省 Token**：自动核对当期日期，只切你的「太阳 + 上升」段落，不抓往年旧文、不塞十二星座全文。
- **零 API Key**：本地抓取与缓存，总结直接复用你现有的 AI 客户端。
- **本地算上升**：不知道上升星座时，可按出生时间 + 城市在本地算出（出生信息仅当次计算，不落盘）。

## 快速开始

需要 **Node.js >= 18**。

### 1. AI Agent（支持 Skill：Antigravity / Claude Code / Cursor / Codex 等）

**最懒的方式**：直接把下面这句话复制发给你的 Agent，它会自动装好并引导你建档：

```text
帮我安装 https://github.com/Shape977/starcast（运行 npx skills add Shape977/starcast），装好后帮我看看我这周运势。
```

也可以手动在终端安装（或全局安装 CLI 启动更快）：

```bash
npx skills add Shape977/starcast
# 或全局安装 CLI：
npm i -g starcast && starcast init
```

装好后随时在对话框里问：
- 「帮我看看这周运势」
- 「下个月月运出了吗」 / 「看看我的 2027 年运」
- 「帮我看看白羊座这周咋样」（临时查朋友，不改你的档案）

### 2. 桌面客户端（Claude Desktop / Cherry Studio）

无需全局安装，在客户端 MCP 设置中直接用 `npx` 启动：

```json
{
  "mcpServers": {
    "starcast": {
      "command": "npx",
      "args": ["-y", "starcast", "mcp"]
    }
  }
}
```

> 同一客户端内 **Skill 与 MCP 二选一即可**，无需重复配置。

### 3. 终端直接看（支持 `npx` 免安装）

```bash
# 免安装直接看某星座本周运势
npx -y starcast week --signs 天蝎座

# 全局安装后日常简写
starcast week              # 本周周运
starcast month             # 本月月运（月底加 --next 查下月）
starcast year              # 年度运势（可加 --year 2027）
starcast calc --birth "1995-11-05 14:30" --city 上海   # 本地算太阳+上升星座
```

## 内置博主

| ID | 博主 | 风格看点 | 支持周期 | 默认启用 |
| :--- | :--- | :--- | :--- | :---: |
| `alex` | Alex大叔 | 细节最全，职场与人际避坑具体 | 周 / 月 / 年 | ✅ |
| `susan` | 苏珊米勒 | 古典占星节奏，月运尤为详尽 | 周 / 月 / 年 | ✅ |
| `moxiaoqi` | 莫小奇（星座女神） | 事业财运、情感分析 + 能量评分 | 周 / 月 / 年 | ✅ |
| `nvwudian` | 闹闹女巫店 | 短小精悍，含红黑榜与每周幸运日/色/数 | 周 / 月 / 年 | ✅ |
| `mafada` | 玛法达 | 固定周四更新，宏观星兆与文采兼具 | 周 / 年 | ✅ |
| `pandora` | Pandora占星小巫 | 塔罗牌面，含学业考试与单身/有伴桃花 | 周 / 月 / 年 | ✅ |
| `panda` | 判答 | 节奏明快，职场与感情实操性强 | 周 / 月 / 年 | ⬜ |
| `lanlan` | 蓝蓝占星 | 偏重现实生活与财运落地 | 周 / 月 / 年 | ⬜ |

修改订阅博主或添加亲友标签：

```bash
starcast profile set --bloggers alex,susan,nvwudian,mafada
starcast profile set --people 伴侣:双子座
starcast week --person 伴侣
```

## 扩展与说明

- **新增博主**：编辑 [`src/data/bloggers.json`](src/data/bloggers.json) 并运行 `starcast doctor` 验证，详见 [CONTRIBUTING.md](CONTRIBUTING.md)。
- **版权与隐私**：本工具仅在本机按需抓取公开网页供个人阅读，强制保留博主署名与原文链接，零遥测、不提供公共 API。工具代码遵循 [MIT License](LICENSE)，文章版权归原作者所有。
