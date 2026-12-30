# ① 口袋账本 · 完整架构说明（第一阶段整理成果 · v84.0）

> 范围声明：本阶段**只梳理、只整合接口、只做运行优化**，不打碎、不重置架构。
> 事实校正（与需求描述的差异）：现有实现是 **localStorage（非 IndexedDB）** 单键存储 `pocket_ledger_v2`；原工程**没有** AI 分析模块，本阶段新增了 `AI` 客户端（对接 llama-server，默认关闭）。其余描述与源码一致。

---

## 1. 分层总览

```
L5 发布层   build.sh → out/口袋账本vNN.apk + update.json → GitHub grgwhi/pocket-ledger / Gitee kak007/pocket-ledger
L4 样式层   41 个 <style id>，按出现顺序层叠覆盖；主角是 rd-v76(暗底) + 7 套主题层
L3 应用层   记账本.html = HTML 结构 + 单个 <script>（179 个函数 + v84 新增 Store / AI）
            页面 3 个（page-list / page-stats / page-tool）+ 4 个全屏页 + 18 个弹层 + 功能中心 fMask
L2 桥接层   window.LedgerNative（26 个 @JavascriptInterface）+ 9 类 JS 回调（__autoImport 等）
L1 原生层   MainActivity（WebView 壳 + 全部桥）｜PayNotificationListener（通知监听）｜WidgetProvider（小组件）｜FileProvider（安装）
L0 存储层   WebView localStorage 6 个键（主数据 / 撤回栈 / 快照 / 回滚备份 / 壁纸图 / 协议标记）
```

## 2. 文件结构（现状）

```
/workspace/
├─ 记账本.html                     唯一前端源（约 640 KB）：结构 + 41 个样式块 + 1 个主脚本
├─ ledger_apk/
│  ├─ AndroidManifest.xml          版本号唯一来源（versionCode/versionName）；权限仅 INTERNET、REQUEST_INSTALL_PACKAGES
│  ├─ build.sh                     同步版本 → aapt2/javac/d8/apksigner → mkupdate.py → 交付 /sdcard/ai/01-口袋账本/
│  ├─ mkupdate.py                  生成 update.json（含 sha256/双源下载地址/notes）
│  ├─ assets/index.html            build 时由 记账本.html 拷贝并替换 OWNER/REPO 占位符
│  ├─ assets/img/                  捐赠码等图片
│  ├─ res/, lib/                   图标、xml、ML Kit so
│  └─ src/com/daji/ledger/
│     ├─ MainActivity.java         WebView + LedgerNative 桥（26 个方法）+ 更新/OCR/外观/小组件摘要
│     ├─ PayNotificationListener.java  通知监听 → 支付通知解析 → pending / debug
│     └─ WidgetProvider.java       桌面小组件（读 setSummary 写入的摘要）
├─ ledger_release/                 README / CHANGELOG / gen_changelog.py / donate 图
├─ sdk/ keys/ mlk/                 Android 构建 SDK、签名 keystore、ML Kit 依赖
└─ mounts/ai/01-口袋账本/          交付目录（APK、更新清单.json、说明.txt、本轮 4 份文档）
/sdcard/ai/06-液态玻璃底栏/        另一条线：Expo/RN 独立组件，与本安卓工程无依赖
```

## 3. JS 模块划分（M1–M15）与依赖

| 模块 | 职责 | 主要函数 | 依赖 | 被谁调用 |
| --- | --- | --- | --- | --- |
| M1 工具 | 基础函数 | `$` `esc` `fmt` `fmtC` `toCents` `uid` `mk` `td` `shiftMonth` `parseYmd` `addDays` `normDate` | 无 | 全部 |
| M2 状态/持久化 | 全局 `S` 与落盘 | `KEY` `serializeS` `save`(120ms 防抖) `saveNow` `handleStorageFull` | M1 | M3–M15 |
| M3 撤回/快照 | 撤销栈 + 每日快照 | `pushUndo` `describeChange` `undoTo` `undoLastChange` `takeDailySnapshot` `restoreSnapshot` `readSnaps/writeSnaps` | M2 | M6、M7、设置页 |
| M4 查询 | 月度/分类/筛选 | `monthStats` `inBook` `catOf` `allCats` `advActiveCount` `matchAdv` `pbd*` | M1、M2 | M5、M9 |
| M5 渲染 | 三个页面渲染 | `renderAll` `renderList` `renderStats` `renderSettings` `renderChart` `renderHeat` `renderTrend` `renderPeriodBudget` `renderInsights` `setOdo` | M4、M14 | 入口/事件 |
| M6 记账弹层 | 记一笔/编辑 | `openSheet` `kpadPress` `kpadSync` `renderCats` `renderQuick` `renderAccounts` `setType` | M2、M3 | 首页 ＋ / 点击条目 |
| M7 功能中心 | 9 宫格面板 | `openF` `closeF` `panelBooks/Cats/Budget/Tpl/Recur/Reimb/Debt/Tags` `runRecurring` | M2、M3 | `#fGrid .fcell[data-f]` |
| M8 导入导出 | CSV/XLSX/备份码 | `exportCsv` `csvOf` `parseCsvLine` `importRows` `parseXlsxRows` `colIndex` | M2、桥 `saveCsv/backupCsv` | 设置页 |
| M9 照片识别 | 长截图/账单图 | `openPhoto` `applyOcrText` `parseBillText` `parseBillRecords` `showPhotoMulti` `importPhotoRecs` | 桥 `ocrImage` + 回调 | 功能中心 |
| M10 自动记账前端 | 通知记账前端 | `autoCatKey/Learn/Lookup` `updateAutoStatus` `renderAutoDebug` `pushAppsToNative` | 桥 7 个方法 + 回调 `__autoImport` | 启动/回前台 |
| M11 更新/关于/捐赠 | 检查更新链路 | `checkUpdate` `updRender` `updDownload` `updInstall` `openDonate` `renderChangelog` | 桥 5 个方法 + 5 个回调 | 设置页 |
| M12 弹层基础 | 替代系统框 | `askConfirm` `askAlert` `askPrompt` `openPicker` `enhanceAllSelects` `syncAllSelects` | M1 | 全局 |
| M13 导航/返回 | 页面与返回键 | `showPage` `anyMaskOpen` `syncBackIntercept` `__handleBack` | 桥 `setBackIntercept` | 全局 |
| M14 外观/主题 | 6 套主题 + 自定义壁纸 | `applySettings` `applyAppearance` `setGlassStyle` `onEbChange` | M2、`pocket_ledger_wallimg` | 设置页/启动 |
| M15 安全 | PIN 锁 | `encPin` `decPin` `setPin` `getPin` `showPinLock` `unlockPin` | M2 | 启动/设置 |
| **M16（v84 新增）** | **统一数据仓库** | `Store.records.{list,get,add,update,remove,bulkAdd,validate}` `Store.settings.*` `Store.budget.*` `Store.books.*` `Store.raw.*` `Store.dump/flush` | M1、M2、M3 | 新代码 / 可逐步把旧调用点迁入 |
| **M17（v84 新增）** | **AI 客户端** | `AI.config/setConfig/enabled/chat/analyzeMonth/localSummary/buildPrompt` | M4、M2、`fetch` | 新代码；失败自动回落本地摘要 |

### 依赖方向（→ 表示「调用」）

```
M1 ──► 所有模块
M2 ──► 所有写入方（M3/M6/M7/M8/M9/M10/M12/M14/M15/M16/M17）
M4 ──► M5（渲染）、M9（导入去重）、M17（AI 提示词/降级）
M6/M7 ──► M3（写前 pushUndo）──► M2
M5 ──► M14（读主题/壁纸设置）
M10/M11/M9 ──► L2 桥 ──► L1 原生 ──► 回调进 JS（__autoImport / __photoOCRResult / __updateCheck…）
M16 ──► M2（save/saveNow）+ M3（pushUndo）
M17 ──► M4（monthStats）+ 外部 llama-server（可离线降级）
```

## 4. 数据表（localStorage 6 键）

| 键 | 结构 | 写入者 | 说明 |
| --- | --- | --- | --- |
| `pocket_ledger_v2` | 见下方 `S` | `saveNow()` / `Store.flush()` | 唯一业务主表 |
| `pocket_ledger_undo_v1` | `[{t,d,label}]` ≤20 步、总量 ≤1.2MB | `pushUndo()` | 撤回栈 |
| `pocket_ledger_snaps_v1` | `{日期: {data,…}}` 保留 7 天 | `takeDailySnapshot()` | 每日快照 |
| `pocket_ledger_before_restore` | 回滚前备份串 | `restoreSnapshot()` | 保护性备份 |
| `pocket_ledger_wallimg` | dataURL 字符串 | `#wallFile` 压缩后 | 自定义壁纸图片 |
| `pocket_ledger_agreed_v1` | `'1'` | `markAgreed()` | 首次免责声明同意标记 |
| （v84 自检）`pocket_ledger_v2_corrupt_<ts>` | 原始坏数据 | 启动自检 | 损坏时备份，不丢原数据 |

### 主表 `S` 字段

```
S = {
  records: [{ id, type:'expense'|'income', cat, cents(整数分), amount(元,=cents/100),
              date:'YYYY-MM-DD', ts, note, account, member, aa, refunded, reimb, tag,
              auto, catLearned, book }],
  budget:{ 'YYYY-MM': 分 }, catBudget:{ 'YYYY-MM': {catId:分} }, goal:{ 'YYYY-MM': 分 },
  recent:[最近支付方式], accounts:[4 个默认账户], books:[{id,name}], curBook,
  customCats:{expense:[],income:[]}, templates:[], recurring:[], debts:[], tags:[],
  autoCat:{ noteKey: {expense:catId, income:catId} },          // 自动分类学习
  settings:{ theme, wallpaper, glass, clearglass, smooth, edgeblur, eb:{blur,alpha,size},
             hide, member, defType, member2, pin(混淆), updSrc, updAuto, updGh, updGitee,
             apps:{wechat,alipay,qq,unionpay,sms,other}, ai:{enabled,baseUrl,model,timeoutMs,temperature,maxTokens} }
}
```

## 5. 模块耦合点（现状，按风险从高到低）

| # | 耦合点 | 位置 | 风险 | 说明 |
| --- | --- | --- | --- | --- |
| C1 | 全局可变状态 `S` 被 60+ 处直接读写 | 全文件 | 高 | 没有 setter，任何函数都能改；只有 `save()` 负责落盘与失效缓存 |
| C2 | 直接 `localStorage` 调用散落 | 主数据/撤回/快照/壁纸/协议 | 中 | v84 起新增 `Store.raw` 作为出口，但旧代码仍直连（本阶段不动） |
| C3 | 渲染函数互相调用、无批量调度 | `renderAll` → 各 render*；`renderList` 内再调 `monthStats` 多次 | 中 | 一次操作可能触发 2–3 次全量重绘（如 save→renderAll→renderList） |
| C4 | 主题 CSS 靠「后置覆盖」而非变量 | 7 套主题层各约 30 KB，共约 220 KB CSS | 中 | 新增主题需复制整层；v84 未改（属下一阶段重构） |
| C5 | 原生桥 26 个方法平铺在 `MainActivity`，无版本号/能力表 | `LedgerNative` | 中 | JS 端靠 `typeof` 判空降级 |
| C6 | 自动记账链路跨进程：通知服务 → pending → `__autoImport` | `PayNotificationListener` ↔ JS | 中 | 依赖 `consumePending` 时机（启动、回前台、设置页开关） |
| C7 | 弹层与返回键耦合在 `anyMaskOpen()` 硬编码数组 | `anyMaskOpen` | 低 | 新增弹层必须手工入组，否则返回键直接退出 App |
| C8 | 主题与 `body.noglass/.clearglass/.smooth` 的高权重规则相互覆盖 | 样式层 | 低 | 已用同权重覆写解决，但每次加主题都要重复处理 |
| C9 | `monthStats` 被多处重复调用（列表、热力、环形、预算） | M4 | 低 | v84 已加内存索引缓存（写入即失效） |
| C10 | 更新/OCR 通过全局回调函数回传 | `window.__*` | 低 | 单一入口，暂无需改 |

## 6. 原生 ↔ JS 通道

- **JS → 原生**：`window.LedgerNative.*`（26 个，见《②接口清单》）
- **原生 → JS**：`evaluateJavascript` 注入全局函数调用：`__autoImport()` `__photoOCRResult(text)` `__photoOCRFail(msg)` `__updateCheck(json)` `__updateProgress(p)` `__updateReady(path)` `__updateInstallState(s)` `__updateFail(m)` `__handleBack()` `__nativeAction(...)`
- **返回键协议**：`setBackIntercept(bool)` → Java 侧决定是否拦截；拦截时调 `__handleBack()`，JS 侧按 `anyMaskOpen()` 顺序消费。

## 7. 主题体系（样式层叠）

| 顺序 | style id | 作用域 |
| --- | --- | --- |
| 1–30 | 历史基线（tech-ui … undo-ui-v50 等） | 全局 |
| 31–33 | dawn-v74 / dawn-v73 / acp-v71 | 全局（微交互与手感） |
| 34 | rd-v76 | `body:not(.theme-paper)` 暗色底 |
| 35 | rd-v81 | `body:not(.theme-paper)` 三色·深色（默认） |
| 36 | rd-v82-cool | `body.theme-cool` |
| 37 | rd-v83-nebula | `body.theme-nebula` |
| 38 | rd-v83-aurora | `body.theme-aurora` |
| 39 | rd-v83-steel | `body.theme-steel` |
| 40–41 | rd-v75-light | `body.theme-paper` |

主题值：`rock | paper | cool | nebula | aurora | steel`，`applySettings()` 写 `body.theme-*`，`rock` 不加类。

## 8. 已知边界（如实记录）

- 本阶段未引入 IndexedDB（现有 localStorage 满足 180 笔量级；>2000 笔建议下一阶段迁移）。
- AI 客户端已写好但未加设置页 UI 入口，默认 `enabled:false`；需在 `S.settings.ai` 里配置后调用 `AI.analyzeMonth()`。
- 旧调用点仍主要使用原函数（`S.records.push(...) + save()`），`Store` 为新增统一入口，二者并存，未强制替换。
