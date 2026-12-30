# 口袋账本 · 设计流程 / 模块连接 / 框架与接口对照（草稿 v1）

> 适用源码：`/workspace/记账本.html`（v83.0，约 630 KB 单文件）+ `/workspace/ledger_apk`（Android 壳）
> 状态：草稿框架，用于把「设计流程 → 模块 → 接口」拢成一张图；接口名全部对照现有源码，未改名、未改行为。
> 当前构建：本地已构建并安装 **v83.0**；GitHub / Gitee 远端最新发行仍是 **v82.0**（v83 待发布）。

---

## 一、总览：五层一张图

```
┌──────────────────────────────────────────────────────────────────────┐
│  L5 发布层   build.sh → out/口袋账本vNN.apk + update.json            │
│              → GitHub grgwhi/pocket-ledger / Gitee kak007/pocket-ledger│
├──────────────────────────────────────────────────────────────────────┤
│  L4 样式层   41 个 <style id>，按「旧→新」覆盖；末尾 6 套主题层        │
│   rd-v76 / rd-v81 / rd-v82-cool / rd-v75-light / rd-v83-nebula|-aurora|-steel │
├──────────────────────────────────────────────────────────────────────┤
│  L3 应用层   index.html = 记账本.html（HTML 结构 + 1 个大 <script>）   │
│   页面: page-list / page-stats / page-tool（+ 全屏页 about/changelog/update/donate）│
│   面板: sheet 家族（记一笔/目标/预算/筛选…）+ fMask 功能中心（9 宫格）  │
│   渲染: renderAll() 按 page 分发 → renderList / renderStats / renderSettings │
├──────────────────────────────────────────────────────────────────────┤
│  L2 桥接层   window.LedgerNative（@JavascriptInterface，26 个方法）     │
│   回调: window.__autoImport / __photoOCRResult / __updateCheck …        │
├──────────────────────────────────────────────────────────────────────┤
│  L1 原生层   MainActivity（WebView + 全部桥）                          │
│   PayNotificationListener（通知监听 → 自动记账）                       │
│   WidgetProvider（桌面小组件摘要）   FileProvider（APK 安装）          │
├──────────────────────────────────────────────────────────────────────┤
│  L0 存储层   WebView localStorage（6 个键）+ 应用私有文件（备份/快照）  │
└──────────────────────────────────────────────────────────────────────┘
```

---

## 二、文件职责（现状）

| 位置 | 角色 | 说明 |
| --- | --- | --- |
| `/workspace/记账本.html` | 唯一前端源 | 所有 HTML / CSS / JS 都在里面；`build.sh` 拷成 `assets/index.html` |
| `ledger_apk/src/.../MainActivity.java` | WebView 壳 + 桥 | 加载 `file:///android_asset/index.html`，提供 `LedgerNative` 全部方法 |
| `ledger_apk/src/.../PayNotificationListener.java` | 通知监听服务 | 解析微信/支付宝等支付通知 → 写 pending → `window.__autoImport()` |
| `ledger_apk/src/.../WidgetProvider.java` | 桌面小组件 | 读 `setSummary(json)` 写入的摘要 |
| `ledger_apk/AndroidManifest.xml` | 版本单一来源 | `versionCode / versionName`；权限仅 INTERNET + REQUEST_INSTALL_PACKAGES |
| `ledger_apk/build.sh` | 构建脚本 | 同步 APP_VERSION 与关于页版本 → aapt2/javac/d8/apksigner → `mkupdate.py` → 交付到 `/sdcard/ai/01-口袋账本/` |
| `ledger_release/` | 文档与镜像 | `README.md / CHANGELOG.md / gen_changelog.py / donate/`；CHANGELOG 由 `记账本.html` 内 `CHANGELOG` 数组生成 |
| `/sdcard/ai/06-液态玻璃底栏/` | 另一条线（Expo/RN） | 独立组件 `LiquidGlassFloatingTabBar.tsx`，未并入本安卓工程 |

---

## 三、设计流程（一条账从进入到显示）

```
① 打开 App
   MainActivity.onCreate → WebView.loadUrl(file:///android_asset/index.html)
   → 记账本.html <script> 载入：读 localStorage['pocket_ledger_v2'] → S
   → applySettings()（写主题类 / 壁纸 / 毛玻璃类）
   → hasAgreed()? 否 → showFirstRun()；有 PIN → showPinLock()
   → renderAll() → 按 page 分发 → pushSummaryToNative()/updateAutoStatus()

② 记一笔（手工）
   #addBtn → openSheet()（或编辑：点 .item → openSheet(r)）
   → kpadPress() 更新 kBuf → 选分类/账户/日期/标签
   → saveBtn → pushUndo(prev)（撤回栈）→ S.records.unshift(normRec) → save() → renderAll()

③ 记一笔（自动记账）
   微信/支付宝通知 → PayNotificationListener.onNotificationPosted → handle()
   → 过滤 + 金额/商户解析 + 分类规则 → 存 pending
   → MainActivity.consumePending() → __autoImport()（JS）
   → autoCatLookup() 套用已学分类 → 写记录 → save() → renderAll()

④ 记一笔（照片/长截图）
   照片识账 fcell → openPhoto() → 选图 → LedgerNative.ocrImage(dataUrl)（ML Kit 离线）
   → 分片识别（长图切 2000px 片 / 90px 重叠）→ __photoOCRResult(text)
   → parseBillText() / parseBillRecords() → showPhotoMulti() → importPhotoRecs()

⑤ 统计
   page-stats → renderStats() → renderChart(环形) / renderHeat(热力) / renderTrend / renderPeriodBudget / renderInsights / renderAccountsStat
   → setOdo() 数字滚轮、donut 扇区联动

⑥ 设置与外观
   page-tool → renderSettings() → 主题 / 自定义壁纸 / 毛玻璃 / 边缘模糊 / 流畅模式 / PIN / 自动记账 / 导入导出 / 快照 / 撤销

⑦ 数据安全
   每次写入前 pushUndo(prevStr, label) → localStorage['pocket_ledger_undo_v1']（最多 20 步）
   每天首开 takeDailySnapshot() → ['pocket_ledger_snaps_v1']（保留 7 天）
   localStorage 满 → handleStorageFull()

⑧ 检查更新
   checkUpdate() → LedgerNative.checkUpdate(url)（GitHub→Gitee 双源）
   → __updateCheck(json) → 比较 versionCode → 下载 downloadUpdate → installUpdate（FileProvider）
```

---

## 四、模块清单与连接关系

### 4.1 前端 JS 模块（按职责分组，函数名与源码一致）

| 模块 | 代表函数 | 连接的上下游 |
| --- | --- | --- |
| M1 工具层 | `$` `esc` `fmt` `fmtC` `toCents` `uid` `mk` `td` `shiftMonth` `daysLeft` `normDate` `parseYmd` `addDays` | 被所有模块调用，无依赖 |
| M2 状态与持久化 | `S` `KEY='pocket_ledger_v2'` `serializeS` `save` `saveNow` `handleStorageFull` | 读：M1；写：localStorage；被 M3~M9 调用 |
| M3 撤回与快照 | `pushUndo` `describeChange` `undoTo` `undoLastChange` `readSnaps` `writeSnaps` `takeDailySnapshot` `restoreSnapshot` | 写 `pocket_ledger_undo_v1` / `pocket_ledger_snaps_v1` |
| M4 数据查询 | `monthStats` `inBook` `catOf` `allCats` `syncCustomCats` `bookName` `advActiveCount` `matchAdv` | 读 S；供 M5/M6 |
| M5 渲染 | `renderAll` `renderList` `renderStats` `renderSettings` `renderChart` `renderHeat` `renderTrend` `renderPeriodBudget` `renderCatBudget` `renderInsights` `renderAccountsStat` `renderWarnings` `setOdo` `renderAppearance` `renderChangelog` | 读 S + M4；写 DOM |
| M6 记账弹层 | `openSheet` `kpadRender` `kpadPress` `renderCats` `renderQuick` `setType` `renderAccounts` `renderTagPick` | 写：M2 + M3 |
| M7 功能中心 | `openF` `closeF` `panelBooks/Cats/Budget/Tpl/Recur/CatBudget/Reimb/Debt/Tags` `runRecurring` | 入口：`#fGrid .fcell[data-f]` |
| M8 导入导出 | `exportCsv` `csvOf` `parseCsvLine` `importRows` `parseXlsxRows` `colIndex` `importPaste` | 桥：`saveCsv/backupCsv` |
| M9 照片识别 | `openPhoto` `applyOcrText` `parseBillText` `parseBillRecords` `showPhotoMulti` `importPhotoRecs` `doPhotoParse` | 桥：`ocrImage` / 回调 `__photoOCRResult` |
| M10 自动记账前端 | `autoCatKey/Learn/Lookup` `updateAutoStatus` `renderAutoDebug` `pushAppsToNative` | 桥：`hasNotificationAccess` `isAutoListenerAlive` `getAutoDebug` `clearAutoDebug` `openAutoStart` `openNotificationAccess` `setAutoApps` / 回调 `__autoImport` |
| M11 更新与关于 | `checkUpdate` `updRender` `updDownload` `updInstall` `openUpdate` `openDonate` `renderAboutVersion` `appVersion` | 桥：`checkUpdate/downloadUpdate/installUpdate/openUrl/getVersionName/getVersionCode` |
| M12 弹层基础设施 | `askConfirm` `askAlert` `askPrompt` `closeConfirm` `closePrompt` `openPicker` `enhanceAllSelects` `syncAllSelects` | 替代系统 confirm/prompt/select（file:// 下系统框异常） |
| M13 导航与返回 | `showPage` `anyMaskOpen` `syncBackIntercept` `window.__handleBack` | 桥：`setBackIntercept` |
| M14 外观与主题 | `applySettings` `applyAppearance` `setGlassStyle` `onEbChange` `renderSettings`(外观段) | 写 body class + 内联背景；读 `pocket_ledger_wallimg` |
| M15 安全 | `encPin` `decPin` `setPin` `getPin` `showPinLock` `unlockPin` | PIN 存 `S.settings.pin`（混淆） |

### 4.2 页面 / 弹层（DOM 模块）

| 容器 | 触发 | 关闭方式 |
| --- | --- | --- |
| `#page-list` `.page` | `.nav button[data-p=list]` | `showPage()` |
| `#page-stats` | `data-p=stats` | 同上 |
| `#page-tool` | `data-p=tool` | 同上（body.page-tool-on 隐藏顶栏/总览） |
| `#mask` 记一笔 sheet | `#addBtn` / 点 `.item` | 取消 / 保存 / 返回键 |
| `#goalMask` `#catBudgetMask` `#filterMask` `#budgetMask` `#pbdMask` | 各卡片编辑按钮 | 取消 / 应用 |
| `#fMask` 功能中心 | `#fGrid .fcell[data-f]` | `closeF()` / 返回 |
| `#photoMask` | 照片识账 | 返回 |
| `#pickMask` `#promptMask` `#cfmMask` | `openPicker/askPrompt/askConfirm` | `closePrompt/closeConfirm` |
| `#aboutPage` `#changelogPage` `#updatePage` `#donatePage` | 设置页列表行 | 顶部返回 |
| `#pinLock` `#firstRun` `#storageWarn` | 启动 / 保存失败 | 输入 PIN / 同意 / 确认 |

`anyMaskOpen()` 的优先级顺序：`pickMask → promptMask → cfmMask → fMask → photoMask → pbdMask → budgetMask → goalMask → catBudgetMask → filterMask → mask → storageWarn`（返回键按此顺序关最上层）。

### 4.3 原生模块

| 类 | 入口 | 出口 |
| --- | --- | --- |
| `MainActivity` | `onCreate` → WebView；`onBackPressed`/`onBackInvoked` → `__handleBack` | `LedgerNative.*`（26 个 @JavascriptInterface）；`evaluateJavascript` 回调 |
| `PayNotificationListener` | 系统通知使用权 | `consumePending()` 取 pending；`setAutoApps(json)` 过滤应用；debug 记录 |
| `WidgetProvider` | 桌面小组件 update | 读 `setSummary(json)` 的摘要 |
| `FileProvider`（manifest） | `installUpdate(path)` | 系统安装器 |

---

## 五、接口对照表

### 5.1 JS → 原生（`window.LedgerNative`）

| 方法 | 入参 | Java 行为 | 回流 JS | 主要调用方 |
| --- | --- | --- | --- | --- |
| `saveCsv(name, content)` | 文件名、CSV 文本 | 写文件 + Toast | — | `exportCsv` |
| `backupCsv(name, content)` | 文件名、CSV | 写自动备份目录 | — | `autoNativeBackup` |
| `toast(msg)` | 文本 | 系统 Toast | — | `toast()` 兜底 |
| `setBackIntercept(on)` | bool | 是否拦截返回键 | — | `syncBackIntercept` |
| `quitApp()` | — | `finishAndRemoveTask` | — | 退出 |
| `getVersionName()` / `getVersionCode()` | — | 读包信息 | — | `appVersion` |
| `getAppearance()` / `setAppearance(iconIdx, nameIdx)` | 索引 | 切换图标/应用名 | — | `applyAppearance` |
| `checkUpdate(url)` | 清单 URL | HTTP GET 清单 | `__updateCheck(json)` / `__updateFail(msg)` | `checkUpdate` |
| `downloadUpdate(url, fileName)` | APK URL / 名 | 下载 | `__updateProgress(percent)` / `__updateReady(path)` / `__updateFail` | `updDownload` |
| `installUpdate(path)` | 本地路径 | FileProvider 安装 | `__updateInstallState(state)` | `updInstall` |
| `openUrl(url)` | URL | 外部浏览器 | — | `openDonate`、更新页「打开发布页」 |
| `ocrImage(dataUrl)` | base64 图 | ML Kit 文字识别（分片） | `__photoOCRResult(text)` / `__photoOCRFail(msg)` | `openPhoto` |
| `getClipboard()` | — | 读剪贴板 | — | `tryReadClipboard` |
| `setAutoApps(json)` | 启用应用表 | 写入监听过滤 | — | `pushAppsToNative` |
| `hasNotificationAccess()` / `isAutoListenerAlive()` | — | 查权限/服务 | — | `updateAutoStatus` |
| `openNotificationAccess()` / `openAutoStart()` | — | 跳系统设置页 | — | 设置页按钮 |
| `getAutoDebug()` / `clearAutoDebug()` | — | 读/清捕获记录 | — | `renderAutoDebug` |
| `consumePending()` | — | 取并清 pending 记录 | JS 调 `__autoImport()` | 启动/定时 |
| `setSummary(json)` | 摘要 JSON | 写小组件摘要 | — | `pushSummaryToNative` |
| `printLedger(...)` | 打印参数 | 生成/打印报表 | — | 设置页打印 |

> 注：表中 26 个方法来自对 `记账本.html` 的 `LedgerNative.<name>` 扫描；Java 端 `MainActivity` 的 `@JavascriptInterface` 声明与之一一对应（多出的内部方法不在 JS 调用面）。

### 5.2 原生 → JS（回调）

| 回调 | 触发 | JS 处理 |
| --- | --- | --- |
| `__autoImport()` | `consumePending()` 有数据 | 逐条规范化 + `autoCatLookup` 分类 + 入账 + `renderAll` |
| `__photoOCRResult(text)` / `__photoOCRFail(msg)` | `ocrImage` 完成/失败 | `parseBillText` / `parseBillRecords` / 提示 |
| `__updateCheck(json)` / `__updateProgress(p)` / `__updateReady(path)` / `__updateInstallState(s)` / `__updateFail(m)` | 更新链路各阶段 | `updRender` 更新界面 |
| `__handleBack()` | 物理/手势返回 | 按 `anyMaskOpen()` → 全屏页 → page → 筛选 顺序消费 |
| `__nativeAction(...)` | 通知/快捷动作 | 分发到对应面板 |
| `__listPage` `__lastFiltered` `__ocrToken` 等 | 状态变量（非回调） | 分页/筛选/OCR 会话 token |

### 5.3 存储键（localStorage）

| 键 | 内容 | 写入方 |
| --- | --- | --- |
| `pocket_ledger_v2` | 全量 `S`：records / budget / catBudget / goal / accounts / books / curBook / customCats / templates / recurring / debts / tags / autoCat / settings | `saveNow()` |
| `pocket_ledger_undo_v1` | 撤回栈（≤20 步，`{label, t, data}`） | `pushUndo()` |
| `pocket_ledger_snaps_v1` | 每日快照（保留 7 天） | `takeDailySnapshot()` |
| `pocket_ledger_before_restore` | 回滚前保护性备份 | `restoreSnapshot()` |
| `pocket_ledger_wallimg` | 自定义壁纸图片 dataURL（自动压缩） | `#wallFile onchange` |
| `pocket_ledger_agreed_v1` | 首次免责声明已同意标记 | `markAgreed()` |

### 5.4 数据模型（S）

```
S = {
  records:[{ id, type:'expense'|'income', cat, amount(整数分), date:'YYYY-MM-DD', ts,
             note, account, member, aa, refunded, reimb, tag, auto, catLearned, book }],
  budget:{ 'YYYY-MM': 分 }, catBudget:{ 'YYYY-MM': { catId: 分 } }, goal:{ 'YYYY-MM': 分 },
  recent:[], accounts:['现金','微信','支付宝','银行卡'], books:[{id,name}], curBook,
  customCats:{ expense:[], income:[] }, templates:[], recurring:[], debts:[], tags:[],
  autoCat:{ [noteKey]: {expense:catId, income:catId} },
  settings:{ theme, wallpaper, glass, clearglass, smooth, edgeblur, eb:{blur,alpha,size},
             hide, member, defType, member2, pin, updSrc, updAuto, updGh, updGitee,
             apps:{wechat,alipay,qq,unionpay,sms,other} }
}
```

持久化规则：金额一律整数「分」；用户输入显示前经 `esc()`；`normRec()` 兜底旧数据字段。

### 5.5 更新清单（`update.json`）字段

```
{ versionCode, versionName, date, size, sha256, file,
  apk, apkGitee, page, updateGitee, pageGitee, notes:[…] }
```
来源：`mkupdate.py` 生成；仓库 `main/update.json` 与 Release 附件各一份。

---

## 六、样式 / 主题框架

样式块**按出现顺序层叠**，越靠后优先级越高（同权重时）。

| 层 | style id | 作用域 | 说明 |
| --- | --- | --- | --- |
| 旧基线 | tech-ui / layout-v2 / polish-v32 / …（共 30 块） | 全局 | 历史累积 |
| DawnUI | `dawn-v74` `dawn-v73` `acp-v71` | 全局 | 数字滚轮/环形联动/拉伸开关/潮汐进度/液态手感 |
| 暗色基础 | `rd-v76` | `body:not(.theme-paper)` | DawnUI 暗黑底 |
| 三色深色 | `rd-v81` | `body:not(.theme-paper)` | 岩石灰 #696660 主 / 勃艮第红 #651f2b 次 / 暗金 #967130 辅 |
| 雾蓝 | `rd-v82-cool` | `body.theme-cool` | 板岩蓝灰 / 靛蓝 #2b3c8f / 冰蓝 #3f7fd0 |
| 梦境星云 | `rd-v83-nebula` | `body.theme-nebula` | #4361EE / #7209B7 / #F72585 |
| 极光深海 | `rd-v83-aurora` | `body.theme-aurora` | #00C2FF / #3A86FF / #7B2CBF |
| 冷银·曜石红 | `rd-v83-steel` | `body.theme-steel` | #B5B8BB / #181617 / #C51E2A |
| 纸本浅色 | `rd-v75-light` | `body.theme-paper` | 暖白纸面 + 墨黑总览卡 |

主题切换：`S.settings.theme` ∈ `rock | paper | cool | nebula | aurora | steel`；`applySettings()` 写 `body.theme-*`（rock 不写类），`_APPLY_CLASSES` 统一清理。

---

## 七、约定与已踩过的坑（接口层必须遵守）

1. **`!important` 权重**：旧样式里 `body.noglass/.clearglass/.smooth` 这类 (0,2,1)!important 会盖过 (0,1,0) 新规则——手机上毛玻璃默认关（`body.noglass`），新主题必须用同权重覆写。
2. **动态色不要用 `!important`**：`.heat-cell` 用内联 `background:heatColor(ratio)`，`.bar i` 用内联色（目标绿/临近橙）——主题里给它们写 `background:…!important` 会压死内联色。
3. **金额单位**：全链路整数分；显示 `fmt()` / `fmtC()`。
4. **返回键**：所有新弹层必须进 `anyMaskOpen()` 数组，否则返回键会直接退 App。
5. **版本号**：只改 `AndroidManifest.xml`，`build.sh` 自动同步 `APP_VERSION` 与关于页两处。
6. **CHANGELOG**：写在 `记账本.html` 的 `CHANGELOG` 数组（最新条 `cur:true`），`gen_changelog.py` 生成 md；**禁止写真实商户/金额/账号**。
7. **原生桥**：新增桥方法必须同时改 `MainActivity` 的 `@JavascriptInterface` 与 JS 调用点，并在本文档 5.1 表补行。

---

## 八、发布流程（L5）

```
改 记账本.html → 改 AndroidManifest versionCode/Name → bash ledger_apk/build.sh
  → out/口袋账本vNN.apk + out/update.json → 交付 /sdcard/ai/01-口袋账本/
  → gen_changelog.py → 更新 README.md
  → publish_vNN.py（直连 GitHub + Gitee API：update.json / CHANGELOG / README / Release / 附件）
  → adb pm install -r 装机 → 真机截图核对
```

---

## 九、草稿待定项（下一轮可拆）

- [ ] 单文件拆分：`styles/`（按主题分文件）+ `js/`（M1~M15 模块）+ `index.html` 拼装，接口名保持不变（构建期合并，APK 仍是单 html）。
- [ ] 主题 token 抽象成 `--t-*` 一套变量，6 套主题只改变量、不复制 30KB CSS。
- [ ] 补齐 `MainActivity` 中未被 JS 调用的方法与本文档的差异核对表。
- [ ] 把 `/sdcard/ai/06-液态玻璃底栏`（Expo 组件）与本安卓工程的关系单独出一页接口说明（两者目前互不依赖）。
- [ ] 导出文档到 `ledger_release/ARCHITECTURE.md` 随仓库发布。
