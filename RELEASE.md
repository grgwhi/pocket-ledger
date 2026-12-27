# 发布说明（维护者用）

应用内「我的 → 检查更新」读的是仓库 Release 里的 `update.json`（附件直链），再从对应源下载 APK。
GitHub 做主仓库，Gitee 做国内镜像。

## 1. 当前配置

- GitHub 主仓库：`grgwhi/pocket-ledger`（公开）
- Gitee 镜像仓库：`kak007/pocket-ledger`（公开，分支 main）
- 应用内默认清单地址：
  - GitHub：`https://github.com/grgwhi/pocket-ledger/releases/latest/download/update.json`
  - Gitee：`https://gitee.com/kak007/pocket-ledger/raw/main/update.json`

> 说明：`raw.githubusercontent.com` 在部分国内网络会被重置，所以 GitHub 清单走 **Release 附件直链**（`releases/latest/download/update.json`），每次发版把 `update.json` 作为附件上传即可，地址永远指向最新版本。
> 附件文件名用纯 ASCII：APK 固定 `pocket-ledger-v<版本号>.apk`（GitHub 会丢弃中文附件名），`update.json` 由构建脚本 `mkupdate.py` 自动生成对应链接。

## 2. 仓库结构

```
pocket-ledger/
├─ README.md                  ← 用户向：介绍、下载、使用、注意事项
├─ RELEASE.md                 ← 本文档（维护者发布流程）
├─ update.json                ← 最新版本清单（与 Release 附件保持一致）
└─ .github/workflows/mirror-to-gitee.yml   ← GitHub Release 自动镜像到 Gitee
```

`update.json` 格式：

```json
{
  "versionCode": 59,
  "versionName": "59.0",
  "date": "2026-12-29",
  "size": 11903868,
  "sha256": "…",
  "file": "pocket-ledger-v59.0.apk",
  "apk": "https://github.com/grgwhi/pocket-ledger/releases/download/v59.0/pocket-ledger-v59.0.apk",
  "apkGitee": "https://gitee.com/kak007/pocket-ledger/releases/download/v59.0/pocket-ledger-v59.0.apk",
  "page": "https://github.com/grgwhi/pocket-ledger/releases/latest",
  "pageGitee": "https://gitee.com/kak007/pocket-ledger/releases",
  "notes": ["【新增】…", "【修复】…"]
}
```

## 3. 构建

```bash
cd /workspace/ledger_apk && bash build.sh
```

- 版本号唯一来源：`ledger_apk/AndroidManifest.xml` 的 `versionCode / versionName`；
- 产在 `out/`：`口袋账本vNN.apk`（中文名交付用）、`update.json`；并自动复制到 `/sdcard/ai/`，只保留最新一版包；
- 构建变量：`UPD_OWNER`、`UPD_REPO`（默认 `grgwhi` / `pocket-ledger`），用于替换应用内的默认更新地址；
- 签名：`/workspace/keys/ledger.jks`（alias `daji`）。**不要换 keystore**，否则无法覆盖安装。

## 3.5 更新日志（CHANGELOG）与 Release 说明

`gen_changelog.py` 会读取 `记账本.html` 里的 `CHANGELOG` 数组，生成：

- `CHANGELOG.md`（仓库内全量更新日志，所有版本逐条列出）
- `/tmp/release_bodies.json`（每个版本用于 Release 说明的 Markdown）

发版时跑一次：

```bash
cd /workspace/ledger_release && python3 gen_changelog.py
```

然后把 `CHANGELOG.md` 提交到 GitHub / Gitee 的 `main` 分支，并用 `/tmp/release_bodies.json` 里对应版本的内容作为 Release 说明（GitHub `PATCH /releases/{id}` body；Gitee `PATCH /releases/{id}` 需要同时传 `tag_name`、`name`、`body`）。

## 4. 发版（每版照做）

1. 改 `AndroidManifest.xml` 的 versionCode + versionName，在 `记账本.html` 的 `CHANGELOG` 顶部新增该版本条目（`cur:true`，去掉旧条目的 `cur`），`bash build.sh`。
2. GitHub 建 Release：tag `vNN.0`，上传两个附件：
   - `out/口袋账本vNN.apk` 重命名为 `pocket-ledger-vNN.0.apk`
   - `out/update.json`
3. 把新的 `update.json` 更新到仓库 `main` 分支（内容与 Release 附件一致）。
4. Gitee：建同名 Release（tag `vNN.0`）上传同样两个附件，并把 `update.json` 更新到 Gitee 的 `main` 分支。
5. 验证：手机打开 App → 我的 → 检查更新，应提示发现新版本并可下载安装。

用 GitHub API 发布的最短流程（示例）：

```bash
TOK=...   # 只勾 repo 权限的 Personal Access Token
# 1) 建 Release
curl -X POST -H "Authorization: Bearer $TOK" -H "Accept: application/vnd.github+json" \
  https://api.github.com/repos/grgwhi/pocket-ledger/releases \
  -d '{"tag_name":"v58.0","name":"口袋账本 v58.0","body":"更新说明…","draft":false,"prerelease":false}'
# 2) 上传附件（ID 用上一步返回的 id）
curl -X POST -H "Authorization: Bearer $TOK" -H "Content-Type: application/octet-stream" \
  --data-binary @pocket-ledger-v59.0.apk \
  "https://uploads.github.com/repos/grgwhi/pocket-ledger/releases/<ID>/assets?name=pocket-ledger-v59.0.apk"
curl -X POST -H "Authorization: Bearer $TOK" -H "Content-Type: application/octet-stream" \
  --data-binary @update.json \
  "https://uploads.github.com/repos/grgwhi/pocket-ledger/releases/<ID>/assets?name=update.json"
# 3) 更新仓库里的 update.json（contents API，需带 sha）
```

## 5. Gitee 自动镜像（已启用）

GitHub 仓库里的 `.github/workflows/mirror-to-gitee.yml` 会在 GitHub 发 Release 后自动：
1. 在 Gitee 建同名 Release（tag 一致，基于 main）；
2. 下载 GitHub Release 附件并上传到 Gitee Release（同名附件已存在则跳过，幂等）；
3. 把 `update.json` 同步到 Gitee 仓库的 `main` 和 `master` 分支。

已配置：Secret `GITEE_TOKEN`（Gitee 私人令牌，含 projects 权限）、Variable `GITEE_REPO=kak007/pocket-ledger`。
注意：Gitee 查不到 tag 时会返回 200 + 字面量 `null`（不是 404），工作流已做兼容；修改 workflow 文件需要 GitHub 令牌带 `workflow` 权限。手动补跑：Actions → mirror-release-to-gitee → Run workflow → 填 tag。
