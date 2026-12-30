// 单元 + 集成测试（Node，无 IndexedDB：用内存 Fake Repository）
import assert from 'node:assert';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
import { toCents, fmt, fmtC, evalKeypad } from '../web/domain/money.js';
import { mk, td, shiftMonth, weekRange, daysInMonth, normDate, isYmd } from '../web/domain/date.js';
import { validate, normalize, dedupeKey } from '../web/domain/records/records.js';
import { list as catList, resolve as catResolve } from '../web/domain/categories/categories.js';
import * as agg from '../web/domain/analytics/aggregate.js';
import * as bud from '../web/domain/budget/budget.js';
import { matchRecord, emptyAdv, activeChips } from '../web/domain/query/query.js';
import { guessCat, parseNotice } from '../web/domain/autoimport/autoimport.js';
import { recordsToCsv, parseCsvLine, rowsToRecords } from '../web/domain/import/import.js';
import { encodeBackup, decodeBackup, mergeRecords } from '../web/domain/backup/backup.js';
import { bodyClasses, THEMES, APP_ICONS, APP_NAMES, parseAppearance, UI_STYLES, UI_STYLE_IDS, SPLASH_STYLES, SPLASH_SPEED_IDS, SPLASH_SPEEDS, splashMeta, splashLocalConfig } from '../web/domain/appearance/appearance.js';
import { settingsView } from '../web/ui/views/settingsView.js';
import { updateView } from '../web/ui/views/updateView.js';
import { statsView } from '../web/ui/views/listView.js';
import { buildPrompt, localSummary } from '../web/domain/ai/ai.js';
import { pickList, pickDate, closePicker } from '../web/ui/components/picker.js';
import { createBus } from '../web/app/bus.js';
import { createRecordService } from '../web/app/services/RecordService.js';
import { createBackupService } from '../web/app/services/MoreServices.js';
import { createLlamaClient } from '../web/infra/ai/llamaClient.js';
import { createPlanService } from '../web/app/services/PlanService.js';
import { createNativePort } from '../web/infra/native/nativePort.js';
import { createAutoImportService, createAppearanceService, createUpdateService } from '../web/app/services/MoreServices.js';
import { xlsxToRows } from '../web/domain/import/xlsx.js';
import { parsePhotoText, parseBillText, parseBillRecords, billTimeAt } from '../web/domain/photo/bill.js';
import zlib from 'node:zlib';
import fs from 'node:fs';

let P = 0, F = 0;
const t = (name, fn) => { try { fn(); P++; console.log('  ✔ ' + name); } catch (e) { F++; console.log('  ✘ ' + name + ' :: ' + e.message); } };
const ta = async (name, fn) => { try { await fn(); P++; console.log('  ✔ ' + name); } catch (e) { F++; console.log('  ✘ ' + name + ' :: ' + e.message); } };

console.log('— domain/money —');
t('toCents 12.34 → 1234', () => assert.equal(toCents('12.34'), 1234));
t('toCents 非法 → NaN', () => assert.ok(Number.isNaN(toCents('abc'))));
t('fmtC 1234 → ¥12.34', () => assert.equal(fmtC(1234), '¥12.34'));
t('fmt 负数', () => assert.equal(fmt(-1234.5), '-¥1,234.50'));
t('evalKeypad 1+2*3=7', () => assert.equal(evalKeypad('1+2*3'), 7));
t('evalKeypad 非法 → null', () => assert.equal(evalKeypad('1++'), null));

console.log('— domain/date —');
t('shiftMonth 跨年', () => assert.equal(shiftMonth('2026-01', -1), '2025-12'));
t('daysInMonth 2026-02 = 28', () => assert.equal(daysInMonth('2026-02'), 28));
t('normDate 2026/1/5 → 2026-01-05', () => assert.equal(normDate('2026/1/5'), '2026-01-05'));
t('weekRange 周一起', () => { const w = weekRange('2026-12-30'); assert.equal(w.start, '2026-12-28'); assert.equal(w.end, '2027-01-03'); });
t('isYmd', () => assert.ok(isYmd('2026-12-30') && !isYmd('2026-1-1')));

console.log('— domain/records —');
t('validate 正常', () => assert.ok(validate({ type: 'expense', cents: 500, date: '2026-12-01' }).ok));
t('validate 金额 0 → INVALID_AMOUNT', () => assert.equal(validate({ type: 'expense', cents: 0, date: '2026-12-01' }).error.code, 'INVALID_AMOUNT'));
t('validate 日期错 → INVALID_DATE', () => assert.equal(validate({ type: 'expense', cents: 1, date: '2026/12/01' }).error.code, 'INVALID_DATE'));
t('validate 类型错 → INVALID_TYPE', () => assert.equal(validate({ type: 'x', cents: 1, date: '2026-12-01' }).error.code, 'INVALID_TYPE'));
t('normalize 派生 ym + amount', () => { const r = normalize({ type: 'expense', cents: 1234, date: '2026-12-05' }, { now: 1000, book: 'b0' }); assert.equal(r.ym, '2026-12'); assert.equal(r.amount, 12.34); assert.equal(r.book, 'b0'); });

console.log('— domain/analytics —');
const recs = [
  normalize({ type: 'expense', cat: 'food', cents: 1000, date: '2026-12-01' }),
  normalize({ type: 'expense', cat: 'shop', cents: 3000, date: '2026-12-02' }),
  normalize({ type: 'expense', cat: 'food', cents: 500, date: '2026-12-03', refunded: true }),
  normalize({ type: 'income', cat: 'salary', cents: 8000, date: '2026-12-05' }),
];
t('monthSummary 退款不计', () => { const s = agg.monthSummary(recs, '2026-12'); assert.equal(s.expCents, 4000); assert.equal(s.incCents, 8000); assert.equal(s.netCents, 4000); assert.equal(s.expN, 2); });
t('byCategory 排序与占比', () => { const c = agg.byCategory(recs, '2026-12', 'expense', (ty, id) => ({ id, name: id, emo: '' })); assert.equal(c[0].catId, 'shop'); assert.equal(c[0].pct, 75); });
t('heat 最大日 level=4', () => { const h = agg.heat(recs, '2026-12'); const d2 = h.days.find((x) => x.d === 2); assert.equal(d2.level, 4); });
t('insights 4 项', () => assert.equal(agg.insights(recs, '2026-12', '2026-12-10', (ty, id) => ({ id, name: id, emo: '' })).length, 4));

console.log('— domain/budget —');
t('monthProgress 超支状态', () => { const p = bud.monthProgress(recs, '2026-12', { budgetCents: 3000 }); assert.equal(p.state, 'over'); assert.equal(p.spentCents, 4000); });
t('dayBudget / weekBudget', () => { const d = bud.dayBudget(recs, '2026-12-02', 5000); assert.equal(d.spentCents, 3000); const w = bud.weekBudget(recs, '2026-12-02', 10000); assert.equal(w.spentCents, 4000); });

console.log('— domain/query —');
t('matchRecord 最小金额', () => assert.equal(matchRecord(recs[0], Object.assign(emptyAdv(), { min: '11' })), false));
t('activeChips 计数', () => assert.equal(activeChips(Object.assign(emptyAdv(), { max: '100', big: true }), '').length, 2));

console.log('— domain/autoimport —');
t('guessCat 美团 → food', () => assert.equal(guessCat('美团外卖', 'expense'), 'food'));
t('guessCat 工资 → salary', () => assert.equal(guessCat('工资到账', 'income'), 'salary'));
t('parseNotice 金额与类型', () => { const n = parseNotice({ title: '微信支付', body: '已支付¥23.50' }); assert.equal(n.cents, 2350); assert.equal(n.type, 'expense'); });

console.log('— domain/import —');
t('recordsToCsv 带 BOM 与表头', () => { const csv = recordsToCsv(recs, (ty, id) => ({ name: id })); assert.ok(csv.startsWith('\ufeff日期,类型')); assert.ok(csv.includes('2026-12-01')); });
t('parseCsvLine 引号转义', () => assert.deepEqual(parseCsvLine('a,"b,c",d'), ['a', 'b,c', 'd']));
t('rowsToRecords 微信格式', () => {
  const rows = [['交易时间', '交易类型', '交易对方', '商品', '收/支', '金额(元)', '当前状态'],
    ['2026-12-01 10:00:00', '商户消费', '美团', '午餐', '支出', '¥23.50', '支付成功'],
    ['2026-12-02 10:00:00', '转账', '张三', '红包', '收入', '¥100.00', '已收钱']];
  const out = rowsToRecords(rows, '2026-12-30');
  assert.equal(out.length, 2); assert.equal(out[0].cents, 2350); assert.equal(out[1].type, 'income');
});

console.log('— domain/backup —');
t('备份码 往返', () => { const code = encodeBackup({ records: recs }); const d = decodeBackup(code); assert.ok(d.ok); assert.equal(d.data.records.length, 4); });
t('备份码 非法 → BACKUP_INVALID', () => assert.equal(decodeBackup('!!!').error.code, 'BACKUP_INVALID'));
t('mergeRecords 去重 + 新增', () => { const m = mergeRecords(recs, [recs[0], normalize({ type: 'expense', cat: 'fun', cents: 999, date: '2026-12-09' })], dedupeKey); assert.equal(m.added, 1); assert.ok(m.skipped >= 1); });

console.log('— domain/appearance & ai —');
t('8 套主题（奶霜·暖白 + 液态玻璃·极光）', () => { assert.equal(THEMES.length, 8); assert.ok(THEMES.some((x) => x.id === 'cream')); assert.ok(THEMES.some((x) => x.id === 'liquid')); });
t('bodyClasses 主题类', () => assert.ok(bodyClasses({ theme: 'cool' }).includes('theme-cool')));
t('bodyClasses 覆盖 8 套非 rock 主题', () => { ['paper','cool','nebula','aurora','steel','cream','liquid'].forEach((id) => assert.ok(bodyClasses({ theme: id }).includes('theme-' + id))); assert.ok(!bodyClasses({ theme: 'rock' }).some((c) => c.startsWith('theme-'))); });
t('应用图标 6 × 名称 4（与 activity-alias 对齐）', () => { assert.equal(APP_ICONS.length, 6); assert.equal(APP_NAMES.length, 4); assert.deepEqual(APP_ICONS.map((x) => x.src), ['img/ic0.png','img/ic1.png','img/ic2.png','img/ic3.png','img/ic4.png','img/ic5.png']); assert.deepEqual(APP_NAMES, ['口袋账本','记账本','小账本','每日记账']); });
t('parseAppearance 解析与越界回落', () => { assert.deepEqual(parseAppearance('3,2'), { icon: 3, name: 2 }); assert.deepEqual(parseAppearance(''), { icon: 0, name: 0 }); assert.deepEqual(parseAppearance('9,-1'), { icon: 5, name: 0 }); assert.deepEqual(parseAppearance('x,y'), { icon: 0, name: 0 }); });
t('settingsView 渲染应用图标与名称卡片（选中态）', () => {
  const html = settingsView({ settings: {}, themes: [], appIcon: 2, appName: 1 });
  assert.ok(html.includes('应用图标与名称')); assert.ok(html.includes('仅安装版生效'));
  assert.equal((html.match(/data-appicon=/g) || []).length, 6);
  assert.equal((html.match(/data-appname=/g) || []).length, 4);
  assert.ok(/class="icon-opt on" data-appicon="2"/.test(html));
  assert.ok(/class="chip on" data-appname="1"/.test(html));
  assert.ok(html.includes('当前：记账本 · 暖橙 图标'));
});
t('界面风格 10 款（含第二批 6 款）', () => { assert.deepEqual(UI_STYLE_IDS, ['classic','glass','line','tile','soft','brutal','pill','tight','grid','mono']); assert.equal(UI_STYLES.length, 10); assert.ok(UI_STYLES.every((u) => u.name && u.desc)); assert.equal(new Set(UI_STYLES.map((u) => u.name)).size, 10); });
t('bodyClasses 含 ui-* 且 classic 不加类', () => {
  ['glass','line','tile','soft','brutal','pill','tight','grid','mono'].forEach((id) => assert.ok(bodyClasses({ uiStyle: id }).includes('ui-' + id), id));
  assert.ok(!bodyClasses({ clearglass: true }).includes('clearglass'));
  assert.ok(!bodyClasses({ uiStyle: 'classic' }).some((c) => c.startsWith('ui-')));
  assert.ok(!bodyClasses({ uiStyle: 'bogus' }).some((c) => c.startsWith('ui-')));
  assert.ok(!bodyClasses({}).some((c) => c.startsWith('ui-')));
});
t('settingsView 渲染界面风格选择器（10 款 + 选中态）', () => {
  const html = settingsView({ settings: { uiStyle: 'tile' }, themes: [], appIcon: 0, appName: 0 });
  assert.ok(html.includes('界面风格'));
  assert.equal((html.match(/data-uistyle=/g) || []).length, 10);
  assert.ok(/class="chip on" data-uistyle="tile"/.test(html));
  assert.ok(html.includes('当前：实底瓷砖卡'));
});
t('设置页有「重播开屏动画」按钮', () => {
  const html = settingsView({ settings: { uiStyle: 'classic' }, themes: [], appIcon: 0, appName: 0 });
  assert.ok(html.includes('data-act="replaySplash"'));
  assert.ok(html.includes('重播开屏动画'));
});
t('index.html 带开屏容器；splash.css 具备 <1s 时长与减弱动态降级', () => {
  const html = fs.readFileSync(new URL('../web/index.html', import.meta.url), 'utf8');
  assert.ok(html.includes('id="splash"') && html.includes('class="sp-logo"'));
  const css = fs.readFileSync(new URL('../web/ui/theme/splash.css', import.meta.url), 'utf8');
  assert.ok(css.includes('.splash.is-gone') && css.includes('prefers-reduced-motion'));
  assert.ok(/--sp-hold:/.test(css) && /--sp-fade:/.test(css));
});
t('开屏 4 款风格 × 3 档时长', () => {
  assert.deepEqual(SPLASH_STYLES.map((x) => x.id), ['prism', 'ink', 'seal', 'wave']);
  assert.deepEqual(SPLASH_SPEED_IDS, ['fast', 'normal', 'slow']);
  const m = splashMeta('seal', 'slow');
  assert.equal(m.styleName, '印章落款'); assert.equal(m.speedName, '舒缓');
  assert.ok(m.holdMs + m.fadeMs > 2000 && m.holdMs + m.fadeMs < 4000, '舒缓档总时长应在 2~4 秒');
  assert.equal(splashMeta('bogus', '').style, 'prism');
  assert.equal(splashMeta('ink', '').speed, 'normal');
  assert.deepEqual(splashLocalConfig({ splashStyle: 'wave', splashSpeed: 'fast' }), { style: 'wave', speed: 'fast' });
  assert.deepEqual(splashLocalConfig({}), { style: 'prism', speed: 'normal' });
});
t('开屏时长三档都已拉长，且 JS 读 CSS 变量（选了就会生效）', () => {
  const sp = SPLASH_SPEEDS.reduce((m, x) => { m[x.id] = x; return m; }, {});
  assert.ok(sp.fast.holdMs >= 900 && sp.normal.holdMs >= 1500 && sp.slow.holdMs >= 2400, '三档驻留时长都要拉长到秒级');
  assert.ok(sp.fast.holdMs < sp.normal.holdMs && sp.normal.holdMs < sp.slow.holdMs);
  const css = fs.readFileSync(new URL('../web/ui/theme/splash.css', import.meta.url), 'utf8');
  ['fast', 'normal', 'slow'].forEach((k) => {
    const re = new RegExp('html\\.spd-' + k + '\\{ --sp-in:(\\d+)ms; --sp-hold:(\\d+)ms; --sp-fade:(\\d+)ms');
    const m = css.match(re);
    assert.ok(m, '缺少 spd-' + k + ' 变量');
    assert.equal(Number(m[2]), sp[k].holdMs, k + ' holdMs 与 JS 不一致');
    assert.equal(Number(m[3]), sp[k].fadeMs, k + ' fadeMs 与 JS 不一致');
  });
  const js = fs.readFileSync(new URL('../web/main.js', import.meta.url), 'utf8');
  assert.ok(js.includes("getPropertyValue('--sp-hold')"), 'hideSplash 必须读 CSS 变量');
  assert.ok(!js.includes('SPLASH_MS'), '不再另存一套写死的时长表');
});
t('更新日志页由 CHANGELOG 自动生成（不再手抄）', () => {
  const { readChangelog, render } = require('../scripts/changelog_html.js');
  const list = readChangelog();
  assert.ok(list.length >= 98, '应包含全部历史版本，实际 ' + list.length);
  const html = render(list);
  assert.ok(html.includes('共 ' + list.length + ' 个版本'));
  assert.ok(html.includes('v' + list[0].v));
  assert.ok(html.includes('当前版本'));
  assert.equal((html.match(/class="about-card cl-card"/g) || []).length, list.length);
  ['v103.0', 'v100.0', 'v87.0', 'v85.0'].forEach((v) => assert.ok(html.includes('>' + v + '<'), '缺少 ' + v));
  const tpl = fs.readFileSync(new URL('../web/index.html', import.meta.url), 'utf8');
  assert.ok(tpl.includes('/*__CHANGELOG__*/'), 'index.html 应保留占位符由构建注入');
  assert.ok(fs.readFileSync(new URL('../scripts/build.js', import.meta.url), 'utf8').includes('changelog_html.js'));
});
t('滚动不串层：overlay 打开时锁底层 + 内部容器限制滚动链', () => {
  const css = fs.readFileSync(new URL('../web/ui/theme/components.css', import.meta.url), 'utf8');
  ['.mask{ overscroll-behavior: contain; }', '.sheet{ overscroll-behavior: contain;', '.about-scroll{ overscroll-behavior: contain;', 'body.scroll-lock{ overflow: hidden !important;'].forEach((k) => assert.ok(css.includes(k), k));
  const js = fs.readFileSync(new URL('../web/ui/controllers/mainController.js', import.meta.url), 'utf8');
  assert.ok(js.includes('function syncScrollLock()'));
  assert.ok(js.includes("document.body.classList.add('scroll-lock')"));
  assert.ok(js.includes('syncScrollLock();'));
});
t('设置页渲染开屏风格与时长选择（4 + 3）', () => {
  const html = settingsView({ settings: { uiStyle: 'classic', splashStyle: 'seal', splashSpeed: 'fast' }, themes: [], appIcon: 0, appName: 0 });
  assert.ok(html.includes('开屏动画'));
  assert.equal((html.match(/data-splash=/g) || []).length, 4);
  assert.equal((html.match(/data-splashspeed=/g) || []).length, 3);
  assert.ok(/class="chip on" data-splash="seal"/.test(html));
  assert.ok(/class="chip on" data-splashspeed="fast"/.test(html));
  assert.ok(html.includes('印章落款') && html.includes('较快'));
  assert.ok(html.includes('data-act="replaySplash"'));
});
t('splash.css 含 4 款风格与 3 档时长变量', () => {
  const css = fs.readFileSync(new URL('../web/ui/theme/splash.css', import.meta.url), 'utf8');
  ['sp-prism', 'sp-ink', 'sp-seal', 'sp-wave', 'spd-fast', 'spd-normal', 'spd-slow'].forEach((k) => assert.ok(css.includes(k), k));
  const html = fs.readFileSync(new URL('../web/index.html', import.meta.url), 'utf8');
  assert.ok(html.includes('pl_splash') && html.includes("classList.add('sp-'"));
  assert.ok(html.includes('class="sp-ink"') && html.includes('class="sp-wave"') && html.includes('class="sp-ring"'));
});
t('底部导航指示块：轻弹簧回弹 + overflow 裁剪（不弹出容器）', () => {
  const css = fs.readFileSync(new URL('../web/ui/theme/motion.css', import.meta.url), 'utf8');
  assert.ok(css.includes('--nav-in:6px') && css.includes('transform:translateX(calc(var(--ni,0) * 100%))'));
  assert.ok(css.includes('--ease-bounce:cubic-bezier(0.34,1.24,0.64,1)'));
  assert.ok(css.includes('transition:transform 300ms var(--ease-bounce)'));
  assert.ok(/\.nav\{isolation:isolate;overflow:hidden;/.test(css), '.nav 必须裁剪溢出');
  assert.ok(!css.includes('transition:transform 320ms var(--ease-spring)'), '旧的 320ms 大过冲弹簧已移除');
  assert.ok(css.includes('body.smooth .nav:before{transition:none}'));
  const g = fs.readFileSync(new URL('../web/ui/theme/uistyles-global.css', import.meta.url), 'utf8');
  ['ui-line', 'ui-tile', 'ui-brutal', 'ui-grid', 'ui-mono', 'ui-pill', 'ui-tight', 'ui-soft'].forEach((k) => {
    assert.ok(new RegExp('body\\.' + k + ' \\.nav\\{ --nav-in').test(g), '缺少 ' + k + ' 的指示块几何');
  });
});
t('切换界面风格：快路径（不整页重绘）+ 180ms 过渡层', () => {
  const js = fs.readFileSync(new URL('../web/ui/controllers/mainController.js', import.meta.url), 'utf8');
  assert.ok(js.includes('async function applyUiStyleQuick'));
  assert.ok(js.includes("document.body.classList.add('ui-anim')"));
  assert.ok(js.includes('quietRender = true'));
  assert.ok(js.includes('async function applySplashQuick'));
  assert.ok(js.includes("document.querySelectorAll('[data-uistyle]').forEach((b) => b.classList.toggle('on'"));
  const g = fs.readFileSync(new URL('../web/ui/theme/uistyles-global.css', import.meta.url), 'utf8');
  assert.ok(g.includes('body.ui-anim .card') && g.includes('180ms var(--ease-out)'));
  assert.ok(g.includes('.ui-desc{'));
  assert.ok(g.includes('@media (max-height: 560px)'));
});
t('应用内选择器：出口齐全且界面里不再有系统 select / 日期输入', () => {
  ['pickList', 'pickDate', 'closePicker'].forEach((k) => assert.equal(typeof { pickList, pickDate, closePicker }[k], 'function', k));
  const files = ['../web/ui/views/settingsView.js', '../web/ui/controllers/funcController.js', '../web/ui/controllers/filterController.js'];
  files.forEach((f) => {
    const src = fs.readFileSync(new URL(f, import.meta.url), 'utf8');
    assert.ok(!/<select/.test(src), f + ' 不应再有 <select>');
    assert.ok(!/type="date"/.test(src), f + ' 不应再有系统日期输入');
  });
  const ev = fs.readFileSync(new URL('../web/ui/views/settingsView.js', import.meta.url), 'utf8');
  assert.ok(ev.includes('data-sel="accSel"') && ev.includes('data-sel="memberSel"') && ev.includes('data-sel-date="dateIn"'));
  const css = fs.readFileSync(new URL('../web/ui/theme/components.css', import.meta.url), 'utf8');
  ['.sel-btn', '.pk-item', '.pk-grid', '.pk-day.sel'].forEach((k) => assert.ok(css.includes(k), '缺少样式 ' + k));
});

t('全屏页（关于/捐赠/更新日志）不再透明（修复穿帮）', () => {
  const css = fs.readFileSync(new URL('../web/ui/theme/uistyles-global.css', import.meta.url), 'utf8');
  assert.ok(!/body\.ui-(glass|soft|grid) \.about-page[^{]*\{\s*background:\s*transparent/.test(css));
  const i = css.indexOf('body.ui-glass .about-page, body.ui-glass .first-run, body.ui-glass .pin-lock{');
  assert.ok(i >= 0 && css.slice(i, i + 160).includes('background-color: var(--t-bg)'));
  assert.ok(css.includes('body.ui-grid .about-page') && css.includes('background-size: 16px 16px'));
});
t('全局适配层覆盖 9 个非经典风格', () => {
  const css = fs.readFileSync(new URL('../web/ui/theme/uistyles-global.css', import.meta.url), 'utf8');
  ['glass','line','tile','soft','brutal','pill','tight','grid','mono'].forEach((id) => {
    assert.ok(css.includes('body.ui-' + id), '缺少 ' + id);
  });
  // 关键二级界面都在覆盖范围里
  ['about-page','about-hero','sheet-actions','type-toggle','month-switch','guide-bar','kpad .kb.ok','cat.sel','toast'].forEach((sel) => {
    assert.ok(css.includes(sel), '缺少选择器 ' + sel);
  });
});
t('设置页不再有「透明玻璃效果」开关', () => {
  const html = settingsView({ settings: { uiStyle: 'classic' }, themes: [], appIcon: 0, appName: 0 });
  assert.ok(!html.includes('透明玻璃'));
  assert.ok(!html.includes('data-toggle="clearglass"'));
  assert.ok(html.includes('data-toggle="smooth"') && html.includes('data-toggle="hide"'));
});
t('buildPrompt 只含汇总', () => { const msg = buildPrompt('2026-12', { expCents: 4000, incCents: 8000, netCents: 4000, totalN: 4 }, [{ name: '购物', cents: 3000, pct: 75 }], ''); assert.equal(msg.length, 2); assert.ok(!JSON.stringify(msg).includes('2026-12-01')); });

console.log('— integration: RecordService（内存 Fake）—');
const mem = [];
const fakeRepo = {
  async list(q = {}) { let rows = mem.filter((r) => (!q.month || r.ym === q.month) && (!q.type || r.type === q.type)); const total = rows.length; const page = q.page || 1, size = q.pageSize || 40; rows = rows.slice((page - 1) * size, page * size); return { ok: true, data: { items: rows, total, page, pageSize: size, hasMore: page * size < total }, error: null }; },
  async get(id) { return { ok: true, data: mem.find((r) => r.id === id) || null, error: null }; },
  async put(r) { const i = mem.findIndex((x) => x.id === r.id); if (i >= 0) mem[i] = r; else mem.push(r); return { ok: true, data: null, error: null }; },
  async bulkPut(list) { list.forEach((r) => { const i = mem.findIndex((x) => x.id === r.id); if (i >= 0) mem[i] = r; else mem.push(r); }); return { ok: true, data: null, error: null }; },
  async delete(id) { const i = mem.findIndex((x) => x.id === id); if (i >= 0) mem.splice(i, 1); return { ok: true, data: null, error: null }; },
  async all() { return { ok: true, data: mem.slice(), error: null }; },
  async bulkReplace(list, ids) { ids.forEach((id) => { const i = mem.findIndex((x) => x.id === id); if (i >= 0) mem.splice(i, 1); }); list.forEach((r) => mem.push(r)); return { ok: true, data: null, error: null }; },
};
const bus = createBus();
const clock = { now: () => Date.now(), today: () => '2026-12-30' };
const settingsStub = { get: async () => ({ ok: true, data: { curBookId: 'b0' }, error: null }), setMeta: async () => ({ ok: true, data: null, error: null }) };
const svc = createRecordService({ records: fakeRepo, settings: settingsStub, clock, bus, undo: null });
await ta('create 正常写入 + 事件', async () => {
  let evt = 0; bus.on('records:changed', () => evt++);
  const r = await svc.create({ type: 'expense', cat: 'food', amount: 12.34, date: '2026-12-01' });
  assert.ok(r.ok); assert.equal(r.data.cents, 1234); assert.equal(evt, 1);
});
await ta('create 非法金额返回错误码且不写库', async () => {
  const before = mem.length;
  const r = await svc.create({ type: 'expense', cat: 'food', amount: 0, date: '2026-12-01' });
  assert.equal(r.ok, false); assert.equal(r.error.code, 'INVALID_AMOUNT'); assert.equal(mem.length, before);
});
await ta('update 修改并校验', async () => {
  const id = mem[0].id;
  const r = await svc.update(id, { cents: 2000 });
  assert.ok(r.ok); assert.equal(r.data.cents, 2000);
  const bad = await svc.update(id, { cents: -5 });
  assert.equal(bad.ok, false);
});
await ta('bulkCreate 去重', async () => {
  const list = [{ type: 'expense', cat: 'food', cents: 500, date: '2026-12-05', note: 'x' }, { type: 'expense', cat: 'food', cents: 500, date: '2026-12-05', note: 'x' }, { type: 'bad', cents: 1, date: '2026-12-05' }];
  const r = await svc.bulkCreate(list, { dedupe: true });
  assert.ok(r.ok); assert.equal(r.data.added, 1); assert.equal(r.data.failed.length, 2);
});
await ta('remove 删除', async () => {
  const id = mem[0].id; const r = await svc.remove(id); assert.ok(r.ok); assert.ok(!mem.find((x) => x.id === id));
});
await ta('AI 客户端：未开启 → AI_DISABLED', async () => {
  const c = createLlamaClient({ fetch: async () => { throw new Error('x'); } });
  const r = await c.complete({ enabled: false, baseUrl: 'http://127.0.0.1:8080' }, []);
  assert.equal(r.ok, false); assert.equal(r.error.code, 'AI_DISABLED');
});
await ta('AI 客户端：超时 → AI_TIMEOUT', async () => {
  const c = createLlamaClient({ fetch: (u, o) => new Promise((res, rej) => { o.signal.addEventListener('abort', () => rej(Object.assign(new Error('a'), { name: 'AbortError' }))); }) });
  const r = await c.complete({ enabled: true, baseUrl: 'http://127.0.0.1:8080', timeoutMs: 1000 }, []);
  assert.equal(r.ok, false); assert.equal(r.error.code, 'AI_TIMEOUT');
});
await ta('AI 客户端：离线 → AI_OFFLINE', async () => {
  const c = createLlamaClient({ fetch: async () => { throw new Error('connect failed'); } });
  const r = await c.complete({ enabled: true, baseUrl: 'http://127.0.0.1:1' }, [{ role: 'user', content: 'hi' }]);
  assert.equal(r.ok, false); assert.equal(r.error.code, 'AI_OFFLINE');
});
await ta('AI 客户端：HTTP 500 → AI_HTTP', async () => {
  const c = createLlamaClient({ fetch: async () => ({ ok: false, status: 500, json: async () => ({}) }) });
  const r = await c.complete({ enabled: true, baseUrl: 'http://127.0.0.1:8080' }, []);
  assert.equal(r.error.code, 'AI_HTTP');
});
await ta('AI 客户端：正常返回 text', async () => {
  const c = createLlamaClient({ fetch: async () => ({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content: '本月支出偏多' } }], usage: { total_tokens: 10 } }) }) });
  const r = await c.complete({ enabled: true, baseUrl: 'http://127.0.0.1:8080' }, []);
  assert.ok(r.ok); assert.equal(r.data.text, '本月支出偏多');
});


console.log('— integration: PlanService（模板/周期幂等/债务）—');
const pstore = { templates: [], recurring: [], debts: [] };
const plansRepo = {
  async list(st) { return { ok: true, data: pstore[st].slice(), error: null }; },
  async put(st, val) { const i = pstore[st].findIndex((x) => (x.id || x.name) === (val.id || val.name)); if (i >= 0) pstore[st][i] = val; else pstore[st].push(val); return { ok: true, data: null, error: null }; },
  async delete(st, key) { pstore[st] = pstore[st].filter((x) => x.id !== key && x.name !== key); return { ok: true, data: null, error: null }; },
};
const mem2 = [];
const recRepo2 = {
  async put(r) { mem2.push(r); return { ok: true, data: null, error: null }; },
  async all() { return { ok: true, data: mem2.slice(), error: null }; },
  async get(id) { return { ok: true, data: mem2.find((x) => x.id === id) || null, error: null }; },
};
const planSvc = createPlanService({ plans: plansRepo, records: recRepo2, settings: settingsStub, clock, bus });
await ta('模板保存 + 金额校验', async () => {
  const bad = await planSvc.saveTemplate({ type: 'expense', cents: 0 });
  assert.equal(bad.ok, false); assert.equal(bad.error.code, 'INVALID_AMOUNT');
  const r = await planSvc.saveTemplate({ type: 'expense', cat: 'food', cents: 1500, note: '午饭' });
  assert.ok(r.ok); assert.equal((await planSvc.templates()).data.length, 1);
});
await ta('周期规则：到期生成一次且幂等', async () => {
  await planSvc.saveRecurring({ type: 'expense', cat: 'home', cents: 300000, freq: 'month', day: 30, note: '房租' });
  const r1 = await planSvc.runDue('2026-12-30');
  assert.ok(r1.ok); assert.equal(r1.data.generated, 1);
  const r2 = await planSvc.runDue('2026-12-30');
  assert.equal(r2.data.generated, 0);
  assert.equal(mem2.length, 1); assert.equal(mem2[0].cents, 300000);
});
await ta('周期规则：非到期日不生成', async () => {
  await planSvc.saveRecurring({ type: 'expense', cat: 'bill', cents: 5000, freq: 'month', day: 15, note: '话费' });
  const r = await planSvc.runDue('2026-12-30');
  assert.equal(r.data.generated, 0);
});
await ta('债务：借出→部分还款→未结清→结清', async () => {
  const d = await planSvc.addDebt({ kind: 'lend', who: '张三', cents: 10000 });
  assert.ok(d.ok);
  await planSvc.repayDebt(d.data.id, 4000);
  let s = (await planSvc.debts()).data;
  assert.equal(s.lendOpen, 6000); assert.equal(s.items[0].settled, false);
  await planSvc.repayDebt(d.data.id, 6000);
  s = (await planSvc.debts()).data;
  assert.equal(s.lendOpen, 0); assert.equal(s.items[0].settled, true);
});
await ta('债务：缺对方名字被拒', async () => {
  const r = await planSvc.addDebt({ kind: 'borrow', who: '', cents: 100 });
  assert.equal(r.ok, false); assert.equal(r.error.code, 'INVALID_ARG');
});

console.log('— infra/native: 回调签名 —');
globalThis.window = { LedgerNative: {
  checkUpdate(url) { setTimeout(() => window.__updateCheck('', JSON.stringify({ versionCode: 90, versionName: '90.0' })), 10); },
  consumePending() { return JSON.stringify([{ cents: 500, type: 'expense' }]); },
  ocrImage(u) { setTimeout(() => window.__photoOCRResult('美团 23.50'), 10); },
  downloadUpdate(u, n) { setTimeout(() => window.__updateFail('网络错误'), 10); },
  installUpdate(p) { setTimeout(() => window.__updateInstallState('ok', ''), 10); },
} };
const np = createNativePort();
await ta('checkUpdate 解析 (err, body) 两参回调', async () => { const r = await np.checkUpdate('https://x'); assert.ok(r.ok); assert.equal(JSON.parse(r.data).versionCode, 90); });
await ta('checkUpdate err 非空转 UPDATE_NO_NET', async () => {
  globalThis.window.LedgerNative.checkUpdate = () => { setTimeout(() => window.__updateCheck('服务器返回 404', ''), 5); };
  const r = await np.checkUpdate('https://x'); assert.equal(r.ok, false); assert.equal(r.error.code, 'UPDATE_NO_NET'); assert.ok(r.error.message.includes('404'));
});
await ta('consumePending 同步字符串 → 数组', async () => { const r = await np.consumePending(); assert.ok(r.ok); assert.equal(r.data.length, 1); assert.equal(r.data[0].cents, 500); });
await ta('ocrImage 成功回调', async () => { const r = await np.ocrImage('data:image/png;base64,xx'); assert.ok(r.ok); assert.ok(r.data.includes('23.50')); });
await ta('ocrImage 失败回调转 OCR_FAIL', async () => {
  globalThis.window.LedgerNative.ocrImage = () => { setTimeout(() => window.__photoOCRFail('没识别到'), 5); };
  const r = await np.ocrImage('x'); assert.equal(r.ok, false); assert.equal(r.error.code, 'OCR_FAIL');
});
await ta('downloadUpdate 失败回调转错误信息', async () => { const r = await np.downloadUpdate('u', 'n'); assert.equal(r.ok, false); assert.equal(r.error.code, 'UPDATE_DOWNLOAD_FAIL'); assert.ok(r.error.message.includes('网络错误')); });
await ta('installUpdate 读取状态回调', async () => { const r = await np.installUpdate('/tmp/x.apk'); assert.ok(r.ok); assert.equal(r.data, 'ok'); });
delete globalThis.window;

console.log('— integration: AutoImportService（pending 元 → 分）—');
const aiNative = { async consumePending() { return { ok: true, data: [{ type: 'expense', amount: 5.0, note: '美团', date: '2026-12-30', cat: 'food' }, { type: 'income', amount: 12.34, note: '退款', date: '2026-12-30', cat: 'refund' }], error: null }; } };
const aiPlans = { async list() { return { ok: true, data: [], error: null }; }, async put() { return { ok: true, data: null, error: null }; } };
const aiSvc = createAutoImportService({ native: aiNative, records: svc, settings: settingsStub, bus, clock, plans: aiPlans });
await ta('consumePending 把 amount(元) 转成 cents(分) 并入库', async () => {
  const before = mem.length;
  const r = await aiSvc.consumePending();
  assert.ok(r.ok); assert.equal(r.data.applied, 2);
  assert.equal(mem.length, before + 2);
  const added = mem.slice(-2);
  assert.equal(added[0].cents, 500); assert.equal(added[0].auto, true);
  assert.equal(added[1].cents, 1234); assert.equal(added[1].type, 'income');
});

console.log('— appearance: applyToBody 清除旧主题类 —');
const fakeCls = new Set(['theme-cream', 'noglass']);
const fakeBody = { classList: { remove: (c) => fakeCls.delete(c), add: (c) => fakeCls.add(c) }, style: { setProperty() {}, removeProperty() {} } };
const appSvc = createAppearanceService({ settings: settingsStub, bus, clock });
appSvc.applyToBody({ theme: 'rock', wallpaper: 'w0' }, fakeBody);
t('切回 rock 后 theme-cream 被清掉', () => { assert.ok(!fakeCls.has('theme-cream')); assert.ok(!fakeCls.has('noglass')); });
appSvc.applyToBody({ theme: 'liquid', wallpaper: 'w0' }, fakeBody);
t('切到 liquid 加 theme-liquid 且无残留', () => { assert.ok(fakeCls.has('theme-liquid')); assert.ok(!fakeCls.has('theme-cream')); });
appSvc.applyToBody({ theme: 'cream', wallpaper: 'w0' }, fakeBody);
t('再切 cream 只剩 theme-cream', () => { assert.ok(fakeCls.has('theme-cream')); assert.ok(!fakeCls.has('theme-liquid')); });

console.log('— update: 双源回退 / 缓存 / 下载镜像 —');
{
  const calls = [];
  let settingsData = { updSrc: 'gh' };
  const upSettings = { get: async () => ({ ok: true, data: settingsData }), patch: async (o) => { Object.assign(settingsData, o); return { ok: true, data: settingsData }; } };
  const mkNative = (handler) => ({ getVersionCode: async () => ({ ok: true, data: 10 }), getVersionName: async () => ({ ok: true, data: '10.0' }), checkUpdate: async (u) => { calls.push(u); return handler(u); }, downloadUpdate: async (u, n, o) => { calls.push('dl:' + u); return handler(u); }, installUpdate: async () => ({ ok: true, data: 'ok' }) });
  const manifest = JSON.stringify({ versionCode: 12, versionName: '12.0', size: 1000, apk: 'https://gh/apk', apkGitee: 'https://gitee/apk', notes: ['a'] });
  const svc1 = createUpdateService({ native: mkNative((u) => u.includes('github') ? { ok: false, error: { code: 'UPDATE_NO_NET', message: 'x' } } : { ok: true, data: manifest }), settings: upSettings, bus, clock });
  await ta('主源失败自动切 Gitee 并解析清单', async () => {
    const r = await svc1.check({ force: true });
    assert.ok(r.ok); assert.equal(r.data.hasNew, true); assert.equal(r.data.latest.code, 12); assert.equal(r.data.source.includes('gitee'), true);
    assert.equal(calls.length, 2);
  });
  await ta('6 小时内二次检查走缓存不再联网', async () => {
    const before = calls.length;
    const r = await svc1.check({});
    assert.ok(r.ok); assert.equal(r.data.cached, true); assert.equal(calls.length, before);
  });
  await ta('force 强制检查会重新联网', async () => { const before = calls.length; await svc1.check({ force: true }); assert.equal(calls.length, before + 2); });
  await ta('清单 versionCode 非法 → UPDATE_BAD_JSON', async () => {
    const svc2 = createUpdateService({ native: mkNative(() => ({ ok: true, data: '{"versionCode":"abc"}' })), settings: upSettings, bus, clock });
    const r = await svc2.check({ force: true }); assert.equal(r.ok, false); assert.equal(r.error.code, 'UPDATE_BAD_JSON');
  });
  await ta('下载主地址失败自动切镜像 + 进度回调', async () => {
    const n3 = mkNative((u) => u.includes('update.json') ? { ok: true, data: manifest } : (u === 'https://gh/apk' ? { ok: false, error: { code: 'UPDATE_DOWNLOAD_FAIL', message: 'fail' } } : { ok: true, data: '/tmp/x.apk' }));
    const svc3 = createUpdateService({ native: n3, settings: upSettings, bus, clock });
    await svc3.check({ force: true });
    const seen = [];
    const r = await svc3.download((p) => seen.push(p));
    assert.ok(r.ok); assert.equal(r.data, '/tmp/x.apk');
    assert.ok(calls.includes('dl:https://gh/apk')); assert.ok(calls.includes('dl:https://gitee/apk'));
  });
}

console.log('— update 页：视图与默认地址 —');
t('updateView 未检查时显示「尚未检查」与检查按钮', () => {
  const h = updateView({ settings: { updSrc: 'gh' }, upd: { curName: '92.0', curCode: 92 }, updState: {} });
  assert.ok(h.includes('v92.0')); assert.ok(h.includes('尚未检查'));
  assert.ok(h.includes('data-act="updCheck"'));
  assert.ok(!h.includes('data-act="updDownload"'));
  assert.ok(h.includes('GitHub（主仓库）'));
});
t('updateView 有新版本时显示更新要点与下载按钮', () => {
  const h = updateView({ settings: { updSrc: 'gitee', updAuto: true }, upd: { curName: '92.0', curCode: 92, msg: '发现新版本 v93.0' },
    updState: { latest: { code: 93, name: '93.0', size: 2097152, date: '2026-12-31', notes: ['【新增】A', '【修复】B'] } } });
  assert.ok(h.includes('发现新版本 v93.0')); assert.ok(h.includes('2.0 MB')); assert.ok(h.includes('【新增】A'));
  assert.ok(h.includes('data-act="updDownload"')); assert.ok(h.includes('Gitee（国内镜像）'));
  assert.ok(/class="switch on" data-toggle="updAuto"/.test(h));
});
t('updateView 下载中显示进度、已下载可安装', () => {
  const base = { settings: {}, upd: { curName: '92.0', curCode: 92 }, updState: { latest: { code: 93, name: '93.0', notes: [] } } };
  const h1 = updateView(Object.assign({}, base, { updState: Object.assign({}, base.updState, { status: 'downloading', percent: 42 }) }));
  assert.ok(h1.includes('正在下载…')); assert.ok(h1.includes('width:42%')); assert.ok(h1.includes('已下载 42%'));
  const h2 = updateView(Object.assign({}, base, { updState: Object.assign({}, base.updState, { status: 'downloaded', path: '/tmp/a.apk', percent: 100 }) }));
  assert.ok(h2.includes('data-act="updInstall"')); assert.ok(h2.includes('下载完成，可以安装'));
});
await ta('默认更新源地址：Gitee 用 master 分支', async () => {
  const seen = [];
  const n = { getVersionCode: async () => ({ ok: true, data: 10 }), getVersionName: async () => ({ ok: true, data: '10.0' }),
    checkUpdate: async (u) => { seen.push(u); return { ok: false, error: { code: 'UPDATE_NO_NET', message: 'x' } }; },
    downloadUpdate: async () => ({ ok: false }), installUpdate: async () => ({ ok: true, data: 'ok' }) };
  const upSettings = { get: async () => ({ ok: true, data: { updSrc: 'gitee' } }), patch: async () => ({ ok: true }) };
  const svc = createUpdateService({ native: n, settings: upSettings, bus, clock });
  await svc.check({ force: true });
  assert.ok(seen[0].includes('gitee.com') && seen[0].includes('/raw/master/update.json'));
  assert.ok(seen[1].includes('github.com') && seen[1].endsWith('update.json'));
});

console.log('— 照片识账：真机截图训练样本（微信支付 / 拼多多） —');
const P_NOW = new Date(2026, 11, 30, 21, 0, 0);
const P_ACC = ['现金', '微信', '支付宝', '银行卡'];
const P_T1 = `20:36
微信支付
周一 12:18
杭州深度求索
使用零钱支付
¥4.00
账单详情 >
周一 13:00
杭州深度求索
使用零钱支付
¥1.00
账单详情 >
周一 13:09
中国移动
使用零钱支付
¥5.00
账单详情 >
查看订单详情
查话费余额 >
周一 13:21
杭州深度求索
使用零钱支付
¥1.00
账单详情 >
周一 14:38
零钱通`;
const P_T2 = `20:50
全部账单
收
土家酱香饼
-5.00
当前状态 支付成功
支付时间 2026年12月29日 11:42:16
商品 土家酱香饼
商户全称 商户_周巧校
收单机构 拉卡拉支付股份有限公司
支付方式 零钱
支付说明 优先支付方式零钱通余额不足，已自动更换支付方式完成支付
交易单号 4200003231202612298617513880
商户单号 可在支持的商户扫码退款
7895087123907188
账单服务
对订单有疑惑
发起群收款
在此商户的交易
申请电子凭证
本服务由财付通提供`;
const P_T3 = `20:50
微信支付
拼多多平台商户
先用后付订单已完成，已自动支付
通过零钱扣款
¥22.25
按时支付，记入微信支付分记录
交易详情 >
下单时间 12月22日 12:29
管理扣费服务
查看商家订单
物流及商品详情 >
14:33
拼多多平台商户
先用后付订单已完成，已自动支付
通过零钱扣款
¥19.90
交易详情 >
我的账单
支付服务
优惠`;
const P_T4 = `20:50
拼多多
喜欢
等554万+人喜欢
小程序
拼着买才便宜 >
服务
交易详情
-19.90
先用后付
当前状态 支付成功
支付时间 2026年12月30日 14:33:58
商品 先用后付
收单机构 财付通支付科技有限公司
支付方式 零钱
交易单号 4200003289202612304963477476
查看商家订单
交易服务
对订单有疑惑
发起群收款
在此商户的交易
管理扣费服务`;

t('样本1 微信支付聊天列表长截图 → 4 笔（周一时间条 + 分类 + 帐户）', () => {
  const r = parsePhotoText(P_T1, { now: P_NOW, accounts: P_ACC });
  assert.equal(r.length, 4);
  assert.deepEqual(r.map((x) => x.cents), [400, 100, 500, 100]);
  assert.deepEqual(r.map((x) => x.note), ['杭州深度求索', '杭州深度求索', '中国移动', '杭州深度求索']);
  assert.deepEqual(r.map((x) => x.time), ['12:18', '13:00', '13:09', '13:21']);
  assert.equal(r[0].date, '2026-12-28');            // 周三截图上「周一」= 2026-12-28
  assert.equal(r[0].cat, 'fun');                    // 杭州深度求索 → AI 订阅 → 娱乐
  assert.equal(r[2].cat, 'bill');                   // 中国移动 → 缴费
  assert.ok(r.every((x) => x.type === 'expense' && x.account === '微信'));
});
t('样本2 微信支付「收」详情页深色 → 1 笔 土家酱香饼 -5.00', () => {
  const r = parsePhotoText(P_T2, { now: P_NOW, accounts: P_ACC });
  assert.equal(r.length, 1);
  assert.equal(r[0].cents, 500); assert.equal(r[0].date, '2026-12-29'); assert.equal(r[0].time, '11:42');
  assert.equal(r[0].note, '土家酱香饼'); assert.equal(r[0].cat, 'food'); assert.equal(r[0].account, '微信');
});
t('样本3 微信支付「拼多多」先用后付列表 → 2 笔（状态条不污染商户名）', () => {
  const r = parsePhotoText(P_T3, { now: P_NOW, accounts: P_ACC });
  assert.equal(r.length, 2);
  assert.deepEqual(r.map((x) => x.cents), [2225, 1990]);
  assert.deepEqual(r.map((x) => x.note), ['拼多多平台商户', '拼多多平台商户']);
  assert.equal(r[0].date, '2026-12-22'); assert.equal(r[0].time, '12:29');   // 卡片内「下单时间」
  assert.equal(r[1].date, '2026-12-30'); assert.equal(r[1].time, '14:33');
  assert.ok(r.every((x) => x.cat === 'shop' && x.account === '微信'));
});
t('样本4 拼多多支付详情浅色 → 1 笔 拼多多 -19.90', () => {
  const r = parsePhotoText(P_T4, { now: P_NOW, accounts: P_ACC });
  assert.equal(r.length, 1);
  assert.equal(r[0].cents, 1990); assert.equal(r[0].date, '2026-12-30'); assert.equal(r[0].time, '14:33');
  assert.equal(r[0].note, '拼多多'); assert.equal(r[0].cat, 'shop'); assert.equal(r[0].account, '微信');
});
t('时间条：周X / 今天昨天 / HH:MM / 月日', () => {
  assert.equal(billTimeAt('周一 12:18', P_NOW).date, '2026-12-28');
  assert.equal(billTimeAt('星期日 09:05', P_NOW).time, '09:05');
  assert.equal(billTimeAt('昨天 08:00', P_NOW).date, '2026-12-29');
  assert.equal(billTimeAt('14:33', P_NOW).time, '14:33');
  assert.equal(billTimeAt('2026年12月29日 11:42:16', P_NOW).date, '2026-12-29');
});
t('单笔解析：+99.00 带加号 → 收入', () => {
  const r = parseBillText('微信支付\n收款方 张三\n+99.00\n支付时间 2026年12月30日 10:00:00', { now: P_NOW });
  assert.equal(r.amount, 99); assert.equal(r.income, true); assert.equal(r.cat, 'otherin');
});
t('多笔解析：记账日报卡片被忽略', () => {
  const r = parseBillRecords('12:00\n微信记账本\n昨日支出 ¥30.00\n13:00\n美团\n¥20.00', { now: P_NOW, accounts: P_ACC });
  assert.equal(r.length, 1); assert.equal(r[0].merchant, '美团'); assert.equal(r[0].cents, 2000);
});

console.log('— trend 窗口补零与选中列 —');
t('monthRange 跨年枚举 12 个月', () => { const r = agg.monthRange('2025-03', '2026-02'); assert.equal(r.length, 12); assert.equal(r[0], '2025-03'); assert.equal(r[11], '2026-02'); });
t('monthSeries 逐月补零（无记录月份补 0）', () => {
  const list = [
    { date: '2026-12-02', ym: '2026-12', type: 'expense', cents: 500, refunded: false },
    { date: '2026-10-08', ym: '2026-10', type: 'expense', cents: 900, refunded: false },
    { date: '2026-10-09', ym: '2026-10', type: 'income', cents: 100, refunded: false },
  ];
  const s = agg.monthSeries(list, '2026-01', '2026-12');
  assert.equal(s.length, 12); assert.equal(s[0].key, '2026-01'); assert.equal(s[11].key, '2026-12');
  assert.equal(s[11].expCents, 500); assert.equal(s[9].expCents, 900); assert.equal(s[9].incCents, 100);
  assert.equal(s[5].expCents, 0); assert.equal(s[5].incCents, 0);
});
t('statsView 趋势固定 12 列并高亮选中月', () => {
  const trend = agg.monthRange('2026-01', '2026-12').map((k) => ({ key: k, expCents: k === '2026-08' ? 1000 : 0, incCents: 0 }));
  const st = { month: '2026-08', hideAmount: false, query: {},
    stats: { cats: [], heat: { firstWeekday: 0, days: [], activeDays: 0 }, insights: [], trend, budget: null } };
  const html = statsView(st);
  assert.equal((html.match(/class="tcol/g) || []).length, 12);
  assert.ok(/class="tcol sel" data-trend="2026-08"/.test(html));
  assert.equal((html.match(/class="tcol sel"/g) || []).length, 1);
});

console.log('— xlsx: 合成工作簿解析 —');
function makeZip(entries) {
  // entries: [{name, data:Buffer}] 使用 deflate-raw 压缩，生成最小可解析 zip
  const chunks = []; const central = []; let offset = 0;
  for (const e of entries) {
    const nameBuf = Buffer.from(e.name, 'utf8');
    const comp = zlib.deflateRawSync(e.data);
    const crc = zlib.crc32 ? zlib.crc32(e.data) : 0;
    const local = Buffer.alloc(30 + nameBuf.length);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0, 6);
    local.writeUInt16LE(8, 8); local.writeUInt32LE(crc >>> 0, 14);
    local.writeUInt32LE(comp.length, 18); local.writeUInt32LE(e.data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26); local.writeUInt16LE(0, 28);
    nameBuf.copy(local, 30);
    chunks.push(local, comp);
    const cen = Buffer.alloc(46 + nameBuf.length);
    cen.writeUInt32LE(0x02014b50, 0); cen.writeUInt16LE(20, 4); cen.writeUInt16LE(20, 6);
    cen.writeUInt16LE(8, 10); cen.writeUInt32LE(crc >>> 0, 16);
    cen.writeUInt32LE(comp.length, 20); cen.writeUInt32LE(e.data.length, 24);
    cen.writeUInt16LE(nameBuf.length, 28); cen.writeUInt32LE(offset, 42);
    nameBuf.copy(cen, 46);
    central.push(cen);
    offset += local.length + comp.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...chunks, cd, end]);
}
const shared = '<?xml version="1.0"?><sst><si><t>交易时间</t></si><si><t>交易类型</t></si><si><t>交易对方</t></si><si><t>商品</t></si><si><t>收/支</t></si><si><t>金额(元)</t></si><si><t>当前状态</t></si><si><t>美团</t></si><si><t>午餐</t></si><si><t>支出</t></si></sst>';
const sheet = '<?xml version="1.0"?><worksheet><sheetData>' +
  '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c><c r="D1" t="s"><v>3</v></c><c r="E1" t="s"><v>4</v></c><c r="F1" t="s"><v>5</v></c><c r="G1" t="s"><v>6</v></c></row>' +
  '<row r="2"><c r="A2"><v>2026-12-01 10:00:00</v></c><c r="B2"><v>商户消费</v></c><c r="C2" t="s"><v>7</v></c><c r="D2" t="s"><v>8</v></c><c r="E2" t="s"><v>9</v></c><c r="F2"><v>23.50</v></c><c r="G2"><v>支付成功</v></c></row>' +
  '</sheetData></worksheet>';
const zip = makeZip([{ name: 'xl/sharedStrings.xml', data: Buffer.from(shared, 'utf8') }, { name: 'xl/worksheets/sheet1.xml', data: Buffer.from(sheet, 'utf8') }]);
await ta('xlsxToRows 解析合成表（含共享字符串）', async () => {
  if (typeof DecompressionStream === 'undefined') { console.log('    (跳过：本机 Node 无 DecompressionStream)'); return; }
  const rows = await xlsxToRows(zip.buffer.slice(zip.byteOffset, zip.byteOffset + zip.byteLength));
  assert.equal(rows.length, 2);
  assert.equal(rows[0][0], '交易时间');
  assert.equal(rows[1][2], '美团');
  assert.equal(rows[1][5], '23.50');
});

console.log(`\n结果：通过 ${P}，失败 ${F}`);
process.exit(F ? 1 : 0);
