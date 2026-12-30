# 口袋账本 v2 · 源码

分层架构：`web/ui`（表现层）→ `web/app`（应用服务）→ `web/domain`（纯函数）→ `web/infra`（IndexedDB / 原生桥 / AI）。

```
node scripts/build.js                 # 打包 web/ → web/dist/index.html
bash scripts/build_apk.sh             # 调用 android 工程打包 APK（需 /workspace/ledger_apk）
node tests/run.mjs                    # 单元 + 集成测试（68+ 项）
```

- 存储：IndexedDB `pocket_ledger_db`（12 个 object store），首次启动自动从旧 localStorage 迁移
- 主题：rock / paper / cool / nebula / aurora / steel / cream / liquid 共 8 套
- 本地 AI：llama-server（OpenAI 兼容 /v1/chat/completions），默认关闭，失败自动降级本地摘要
