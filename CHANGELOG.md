# Changelog

## 0.1.0 - 2026-12-21

- 首个开源版本（v1）
- 支持神婆网数据源与 8 位内置星座博主（默认启用：Alex大叔、苏珊米勒、莫小奇、闹闹女巫店、玛法达、Pandora占星小巫）
- 双路检索（聚合频道 + 专栏翻前 3 页），避免日运冲刷导致月运/年运漏抓
- 自适应解析「单页十二星座长文」与「Hub 索引 + 单星座子页」两种形态
- 按 `(period_key, blogger_id, sign)` 细粒度去重与本地 TTL 缓存
- 提供 CLI（含 `starcast week / month / year` 与 `--period auto`）、跨 Agent Skill、以及 stdio MCP 服务
- 包含 `starcast init` 交互向导、`starcast doctor` 自诊断、离线 HTML 样本测试与 GitHub Actions CI
