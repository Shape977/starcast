# Contributing to starcast

欢迎一起把 `starcast` 做得更稳、更有趣！

## 5 分钟新增一位博主

1. 打开 `src/data/bloggers.json`，按现有格式新增一条记录：

```json
{
  "id": "example",
  "name": "示例博主",
  "columnPath": "/dashi/example/",
  "defaultEnabled": false,
  "periods": ["week", "month", "year"],
  "weekStartDay": 1,
  "titleAliases": ["示例博主"]
}
```

- `columnPath`：该博主在 `shenpowang.com` 的专栏路径。
- `weekStartDay`：一周起始日（`1` = 周一，`4` = 周四，如玛法达）。
- `titleAliases`：用于聚合频道（`/yunshi/meiyue/`、`/yunshi/2027/`）匹配标题的关键词。
- 新增博主默认 `defaultEnabled: false`，避免影响现有用户默认推送体量。

2. 本地验证：

```bash
npm run typecheck
npm run build
STARCAST_HOME=/tmp/starcast-test node dist/cli.js doctor --refresh
```

3. 运行测试确保未破坏现有解析：

```bash
npm test
```

## 新增备用数据源适配器

实现 `src/sources/adapter.ts` 中的 `SourceAdapter` 接口（`checkReachable`、`findArticle`、`fetchArticleDetail`），并补充离线 HTML fixture 测试即可。
