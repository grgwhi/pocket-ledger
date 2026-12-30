import { esc, heroView, ieRowView, listView, statsView } from '../views/listView.js';
import { settingsView, entrySheetView } from '../views/settingsView.js';
import { updateView } from '../views/updateView.js';
import { toCents, evalKeypad } from '../../domain/money.js';
import { ymdOf, mk, shiftMonth } from '../../domain/date.js';
import { monthRange } from '../../domain/analytics/aggregate.js';
import { EVENTS } from '../../app/bus.js';
import { APP_ICONS, APP_NAMES, parseAppearance, UI_STYLES, SPLASH_STYLES, SPLASH_SPEEDS, splashMeta } from '../../domain/appearance/appearance.js';
import { promptDialog, confirmDialog, closeDialog } from '../components/dialog.js';
import { pickList, pickDate, closePicker } from '../components/picker.js';

export function createMainController({ services, bus, clock }) {
  const S = services;
  const state = {
    page: 'list', month: clock.today().slice(0, 7), dayDiv: 1, monthLabel: '',
    summary: { expCents: 0, incCents: 0, netCents: 0, expN: 0, incN: 0, totalN: 0, deltaCents: 0, deltaDir: 'none' },
    budget: null, list: [], listTotal: 0, listHasMore: false, pageNo: 1,
    query: { type: 'all', q: '', cats: [], min: '', max: '', day: '', start: '', end: '', member: '', acc: '', tag: '', auto: false, big: false, refund: false, reimb: false }, hasFilter: false,
    stats: null, settings: {}, themes: [], accounts: [], catsForType: [],
    entry: { type: 'expense', expr: '', cat: 'other', date: clock.today(), note: '', account: '', member: '我', refunded: false, reimb: false, keepOpen: false, id: null },
    hideAmount: false,
    appIcon: 0, appName: 0,
    upd: { curName: '', curCode: 0, msg: '', msgBad: false },
  };
  let raf = 0;
  let updBusy = false;
  let updFocusGuard = false; // 刚点开更新页的瞬间：手指落点可能误触页内输入框，屏蔽自动聚焦
  const $ = (id) => document.getElementById(id);
  function toast(msg) {
    const el = $('toast'); if (!el) return;
    el.textContent = msg; el.classList.add('on');
    clearTimeout(toast._t); toast._t = setTimeout(() => el.classList.remove('on'), 1800);
  }
  const catOf = (type, id) => S.categoryCache ? S.categoryCache(type, id) : { id, name: id, emo: '📦' };

  function scheduleRender() { if (raf) return; raf = requestAnimationFrame(() => { raf = 0; render(); }); }

  async function refreshBase() {
    const s = (await S.settings.get()).data;
    state.settings = s;
    state.hideAmount = !!s.hide;
    state.accounts = s.accounts || [];
    S.appearance.applyToBody(Object.assign({}, s, { wallImage: s.wallImage }));
    try {
      const ap = S.nativePort && S.nativePort.getAppearance ? S.nativePort.getAppearance() : null;
      if (ap && ap.ok) { const p = parseAppearance(ap.data); state.appIcon = p.icon; state.appName = p.name; }
    } catch (e) {}
    try {
      const vr = await S.update.version();
      if (vr && vr.ok) { state.upd.curName = vr.data.name || ''; state.upd.curCode = Number(vr.data.code) || 0; }
    } catch (e) {}
    const th = (await S.appearance.themes()).data; state.themes = th;
    state.catsForCache = { expense: (await S.category.list('expense')).data, income: (await S.category.list('income')).data };
    S.categoryCache = (type, id) => {
      const arr = type === 'income' ? state.catsForCache.income : state.catsForCache.expense;
      return arr.find((c) => c.id === id) || arr[arr.length - 1];
    };
    state.catsForType = state.settings.defType === 'income' && state.page !== 'list' ? state.catsForCache.income : state.catsForCache.expense;
    state.catOf = (type, id) => { const arr = type === 'income' ? state.catsForCache.income : state.catsForCache.expense; return arr.find((c) => c.id === id) || arr[arr.length - 1]; };
  }

  async function refreshMonth() {
    state.monthLabel = state.month.slice(0, 4) + '年' + Number(state.month.slice(5, 7)) + '月';
    const isCur = state.month === clock.today().slice(0, 7);
    state.dayDiv = isCur ? new Date().getDate() : new Date(Number(state.month.slice(0, 4)), Number(state.month.slice(5, 7)), 0).getDate();
    state.summary = (await S.analytics.monthSummary(state.month)).data;
    state.budget = (await S.budget.progress(state.month, (await S.records.all()).data || [], catOf)).data;
  }

  async function refreshList(append) {
    const qa = state.query;
    const q = { month: state.month, page: append ? state.pageNo + 1 : 1, pageSize: 40 };
    if (qa.type !== 'all') q.type = qa.type;
    if (qa.q) q.q = qa.q;
    if (qa.min !== '' && qa.min != null) q.min = qa.min;
    if (qa.max !== '' && qa.max != null) q.max = qa.max;
    if (qa.cats && qa.cats.length) q.cats = qa.cats;
    if (qa.member) q.member = qa.member;
    if (qa.acc) q.acc = qa.acc;
    if (qa.tag) q.tag = qa.tag;
    if (qa.auto) q.auto = true;
    if (qa.big) q.big = true;
    if (qa.refund) q.refund = true;
    if (qa.reimb) q.reimb = true;
    if (qa.start) q.start = qa.start;
    if (qa.end) q.end = qa.end;
    if (qa.day) { q.start = qa.day; q.end = qa.day; }
    const r = await S.records.list(q);
    if (!r.ok) { toast(r.error.message); return; }
    state.pageNo = r.data.page;
    state.list = append ? state.list.concat(r.data.items) : r.data.items;
    state.listTotal = r.data.total;
    state.listHasMore = r.data.hasMore;
    state.query.hasFilter = !!(qa.q || qa.type !== 'all' || (qa.cats && qa.cats.length) || (qa.min !== '' && qa.min != null) || (qa.max !== '' && qa.max != null) || qa.day || qa.start || qa.end || qa.member || qa.acc || qa.tag || qa.auto || qa.big || qa.refund || qa.reimb);
  }

  async function refreshStats() {
    const ym = state.month;
    // 趋势窗口固定以「最近的一个月」收尾（选看老月份时窗口不跟着跑，右边始终能划到最新月）；
    // 12 个月逐月补零，没有记录的月份也占一列，保证图表永远 12 列、可滑动
    const curYm = clock.today().slice(0, 7);
    const endYm = ym > curYm ? ym : curYm;
    const startYm = shiftMonth(endYm, -11);
    const rawTrend = (await S.analytics.trend(startYm + '-01', endYm + '-31', 'month')).data || [];
    const byKey = {}; rawTrend.forEach((x) => { byKey[x.key] = x; });
    const trend = monthRange(startYm, endYm).map((k) => byKey[k] || { key: k, expCents: 0, incCents: 0 });
    state.stats = {
      cats: (await S.analytics.byCategory(ym, 'expense', catOf)).data,
      heat: (await S.analytics.heat(ym)).data,
      insights: (await S.analytics.insights(ym, catOf)).data,
      trend,
      trendEnd: endYm,
      budget: state.budget,
    };
  }

  function render() {
    const top = $('heroWrap'); if (top) top.innerHTML = heroView(state) + ieRowView(state);
    const listEl = $('listWrap'); if (listEl) listEl.innerHTML = listView(state);
    const statsEl = $('statsWrap');
    if (statsEl) statsEl.innerHTML = statsView(state);
    const setEl = $('settingsWrap'); if (setEl) setEl.innerHTML = settingsView(state);
    // 软件更新页：仅在打开且用户没在输入地址时重绘（下载进度 / 检查结果都靠这里刷新）
    const upEl = $('updateBody');
    const upPage = $('updatePage');
    if (upEl && upPage && upPage.classList.contains('on')) {
      const ae = document.activeElement;
      if (!ae || !ae.id || ae.id.indexOf('upd') !== 0) {
        const keepTop = upEl.scrollTop;
        state.updState = S.update.state();
        upEl.innerHTML = updateView(state);
        if (keepTop > 0) upEl.scrollTop = keepTop;
      }
    }
    const lc = $('listCount'); if (lc) lc.textContent = state.listTotal ? (state.list.length + ' / ' + state.listTotal + ' 笔') : '';
    const af = $('activeFilters');
    if (af) {
      const qa = state.query; const tags = [];
      if (qa.day) tags.push(['day', '日期 ' + qa.day]);
      if (qa.min !== '' || qa.max !== '') tags.push(['amt', '金额 ' + (qa.min === '' ? '0' : qa.min) + '–' + (qa.max === '' ? '∞' : qa.max)]);
      if (qa.start || qa.end) tags.push(['date', (qa.start || '最早') + ' ~ ' + (qa.end || '最新')]);
      if (qa.cats.length) tags.push(['cats', '分类×' + qa.cats.length]);
      if (qa.member) tags.push(['member', '记账人 ' + qa.member]);
      if (qa.acc) tags.push(['acc', '账户 ' + qa.acc]);
      if (qa.tag) tags.push(['tag', '标签 ' + qa.tag]);
      if (qa.auto) tags.push(['auto', '仅自动']);
      if (qa.big) tags.push(['big', '大额']);
      if (qa.refund) tags.push(['refund', '已退款']);
      if (qa.reimb) tags.push(['reimb', '可报销']);
      af.style.display = tags.length ? 'flex' : 'none';
      af.innerHTML = tags.map(([k, l]) => `<button class="chip on" data-clr="${k}">${esc(l)} ✕</button>`).join('') + (tags.length ? '<button class="chip" data-clr="all">清除全部</button>' : '');
    }
    const fb = $('filtBtn'); if (fb) fb.classList.toggle('on', !!state.query.hasFilter);
    const title = $('curMonth'); if (title) title.textContent = (state.month === clock.today().slice(0, 7) ? '本月 · ' : '') + state.monthLabel;
    document.querySelectorAll('.nav button').forEach((b) => b.classList.toggle('on', b.dataset.p === state.page));
    document.querySelectorAll('.filter-chip').forEach((b) => b.classList.toggle('on', (b.dataset.f || 'all') === (state.query.type || 'all')));
    ['list', 'stats', 'tool'].forEach((p) => { const el = $('page-' + p); if (el) el.classList.toggle('hidden', p !== state.page); });
    const nav = document.querySelector('.nav'); if (nav) nav.style.setProperty('--ni', String(Math.max(0, ['list', 'stats', 'tool'].indexOf(state.page))));
    const fab = $('fab'); if (fab) fab.classList.toggle('hidden', state.page !== 'list');
    // 趋势图每次重绘都会重建 DOM（scrollLeft 归零）→ 这里恢复滚动位置：
    // 窗口（trendEnd）不变就保持用户当前位置，变了或首次进入就滚到最右（最新月）
    const ts = $('trendScroll');
    if (ts) {
      const end = (state.stats && state.stats.trendEnd) || state.month;
      if (state._trendEnd !== end) { state._trendEnd = end; state._trendLeft = null; }
      if (state._trendLeft == null) { ts.scrollLeft = ts.scrollWidth; state._trendLeft = ts.scrollLeft; }
      else ts.scrollLeft = state._trendLeft;
    }
    syncBack();
  }

  async function reload(append) {
    await refreshBase();
    await refreshMonth();
    await refreshList(append);
    if (state.page === 'stats') await refreshStats();
    scheduleRender();
  }

  /* ---------- 软件更新页 ---------- */
  function updSrcLabel() { return (state.settings.updSrc || 'gh') === 'gitee' ? 'Gitee 镜像' : 'GitHub 主仓库'; }
  async function openUpdate() {
    state.upd.msg = ''; state.upd.msgBad = false;
    try {
      const vr = await S.update.version();
      if (vr && vr.ok) { state.upd.curName = vr.data.name || ''; state.upd.curCode = Number(vr.data.code) || 0; }
    } catch (e) {}
    openPage('updatePage', true);
    updFocusGuard = true;
    setTimeout(() => { updFocusGuard = false; const sc = $('updateBody'); if (sc) sc.scrollTop = 0; }, 400);
    scheduleRender();
    // 等这一下点击手势收尾，避免系统把手势落点处的页内输入框自动聚焦（弹键盘）
    setTimeout(() => {
      try {
        const ae = document.activeElement;
        if (ae && ae.id && ae.id.indexOf('upd') === 0 && ae.blur) ae.blur();
        const sc = $('updateBody'); if (sc) sc.scrollTop = 0;
      } catch (e) {}
    }, 60);
    updCheck();
  }
  async function updCheck() {
    if (updBusy) return;
    updBusy = true;
    state.upd.msg = '正在连接 ' + updSrcLabel() + '…'; state.upd.msgBad = false;
    scheduleRender();
    try {
      const r = await S.update.check({ force: true });
      if (!r.ok) { state.upd.msg = '检查失败：' + r.error.message; state.upd.msgBad = true; }
      else if (r.data.hasNew) { state.upd.msg = '发现新版本 v' + r.data.latest.name; state.upd.msgBad = false; }
      else { state.upd.msg = '已是最新版本 v' + (state.upd.curName || r.data.latest.name); state.upd.msgBad = false; }
    } catch (e) { state.upd.msg = '检查失败：' + (e && e.message ? e.message : e); state.upd.msgBad = true; }
    finally { updBusy = false; scheduleRender(); }
  }
  async function updDownload() {
    if (updBusy) return;
    updBusy = true;
    state.upd.msg = '正在下载…'; state.upd.msgBad = false;
    scheduleRender();
    try {
      const r = await S.update.download();
      if (!r.ok) { state.upd.msg = '下载失败：' + r.error.message; state.upd.msgBad = true; }
      else { state.upd.msg = '下载完成，点「立即安装」'; state.upd.msgBad = false; }
    } catch (e) { state.upd.msg = '下载失败：' + (e && e.message ? e.message : e); state.upd.msgBad = true; }
    finally { updBusy = false; scheduleRender(); }
  }
  async function updInstall() {
    if (updBusy) return;
    updBusy = true;
    try {
      const r = await S.update.install();
      if (!r.ok) { state.upd.msg = '安装失败：' + r.error.message; state.upd.msgBad = true; }
      else if (r.data === 'need_perm') { state.upd.msg = '请打开「允许安装未知应用」后返回，会自动继续安装'; state.upd.msgBad = false; }
      else { state.upd.msg = '已调起系统安装器，按提示完成安装'; state.upd.msgBad = false; }
    } catch (e) { state.upd.msg = '安装失败：' + (e && e.message ? e.message : e); state.upd.msgBad = true; }
    finally { updBusy = false; scheduleRender(); }
  }

  /* ---------- 交互 ---------- */
  function openSheet(id) { const el = $(id); if (el) el.classList.add('on'); }
  function closeSheet(id) { const el = $(id); if (el) el.classList.remove('on'); }
  function openEntry(rec) {
    const s = state.settings;
    state.entry = rec ? Object.assign({}, rec, { expr: rec.expr != null ? rec.expr : (rec.cents / 100).toFixed(2), keepOpen: false, id: rec.id || null }) : { type: s.defType || 'expense', expr: '', cat: 'other', date: clock.today(), note: '', account: state.accounts[0] || '', member: '我', refunded: false, reimb: false, keepOpen: false, id: null };
    state.catsForType = state.catsForCache[state.entry.type];
    $('entryBody').innerHTML = entrySheetView(state);
    openSheet('entryMask');
  }

  async function svcToast(r) { if (r && r.ok === false) toast((r.error && r.error.message) || '操作失败'); return r && r.ok; }

  // 界面风格：瞬时换 body 类 + 只更新 chip / 说明文字，不整页重绘（避免闪一下 + 滚动跳动）
  let uiStyleBusy = false;
  async function applyUiStyleQuick(id) {
    const prev = state.settings.uiStyle || 'classic';
    if (id === prev || uiStyleBusy) return;
    if (!UI_STYLES.some((u) => u.id === id)) return;
    uiStyleBusy = true;
    state.settings.uiStyle = id;
    try {
      S.appearance.applyToBody(Object.assign({}, state.settings, { wallImage: state.settings.wallImage }));
      // 180ms 颜色/描边过渡层，只在切换瞬间挂上
      document.body.classList.add('ui-anim');
      clearTimeout(applyUiStyleQuick._t);
      applyUiStyleQuick._t = setTimeout(() => document.body.classList.remove('ui-anim'), 240);
      document.querySelectorAll('[data-uistyle]').forEach((b) => b.classList.toggle('on', b.dataset.uistyle === id));
      const descEl = $('uiStyleDesc');
      if (descEl) descEl.textContent = '当前：' + (UI_STYLES.find((u) => u.id === id) || UI_STYLES[0]).desc;
      quietRender = true;
      try { const r = await S.appearance.setUiStyle(id); if (r && r.ok === false) toast((r.error && r.error.message) || '切换失败'); }
      finally { quietRender = false; }
    } finally { uiStyleBusy = false; }
  }

  // 开屏动画风格 / 时长：同样只更新 chip 与说明，不整页重绘
  async function applySplashQuick(style, speed) {
    const st = state.settings.splashStyle || 'prism';
    const sp = state.settings.splashSpeed || 'normal';
    if (style === st && speed === sp) return;
    state.settings.splashStyle = style;
    state.settings.splashSpeed = speed;
    document.querySelectorAll('[data-splash]').forEach((b) => b.classList.toggle('on', b.dataset.splash === style));
    document.querySelectorAll('[data-splashspeed]').forEach((b) => b.classList.toggle('on', b.dataset.splashspeed === speed));
    const m = splashMeta(style, speed);
    const d = (SPLASH_STYLES.find((x) => x.id === m.style) || SPLASH_STYLES[0]).desc;
    const descEl = $('splashDesc');
    if (descEl) descEl.textContent = '当前：' + m.styleName + ' · ' + m.speedName + '（约 ' + ((m.holdMs + m.fadeMs) / 1000).toFixed(2) + ' 秒）— ' + d;
    quietRender = true;
    try {
      const r = await S.appearance.setSplash(style, speed);
      if (r && r.ok === false) { toast((r.error && r.error.message) || '切换失败'); return; }
    } finally { quietRender = false; }
    // 选完立即重播一次，直接看到这套风格与时长
    if (window.__replaySplash) window.__replaySplash();
  }

  // 应用图标与名称：走原生 activity-alias 切换（仅安装版可用）
  function applyAppearance(icon, name) {
    const p = parseAppearance(icon + ',' + name);
    state.appIcon = p.icon; state.appName = p.name;
    if (!S.nativePort || !S.nativePort.available('setAppearance')) {
      toast('仅安装版 App 可切换图标/名称');
      scheduleRender();
      return;
    }
    const r = S.nativePort.setAppearance(state.appIcon, state.appName);
    if (!r || r.ok === false) { toast('切换失败'); scheduleRender(); return; }
    scheduleRender();
    toast('已切换为「' + APP_NAMES[state.appName] + '」· ' + APP_ICONS[state.appIcon].name + ' 图标');
  }

  async function saveEntry() {
    const e = state.entry;
    const val = evalKeypad(e.expr);
    if (!(val > 0)) { toast('请输入正确的金额'); return; }
    const draft = { type: e.type, cat: e.cat, cents: toCents(val), date: $('dateIn').value || clock.today(), note: $('noteIn').value.trim(), account: $('accSel').value, member: $('memberSel').value, refunded: e.refunded, reimb: e.reimb, aa: 1 };
    let r;
    if (e.id) r = await S.records.update(e.id, draft); else r = await S.records.create(draft);
    if (!r.ok) { toast(r.error.message); return; }
    if (e.id && e.cat !== undefined) await S.autoImport.learn(draft.note, draft.type, draft.cat).catch(() => {});
    toast((draft.type === 'expense' ? '支出 ' : '收入 ') + (draft.cents / 100).toFixed(2) + ' 已记录');
    state.month = draft.date.slice(0, 7);
    if (e.keepOpen && !e.id) { state.entry.expr = ''; state.entry.note = ''; $('entryBody').innerHTML = entrySheetView(state); }
    else closeSheet('entryMask');
    await reload(false);
    S.backup.takeSnapshot(false).catch(() => {});
  }

  /* 事件委托 */
  function bind() {
    document.addEventListener('click', async (ev) => {
      const t = ev.target.closest('[data-act],[data-key],[data-cat],[data-entry-type],[data-flag],[data-theme],[data-toggle],[data-id],[data-date],[data-trend],[data-close],[data-p],[data-appicon],[data-appname],[data-clr],[data-uistyle],[data-splash],[data-splashspeed],[data-sel],[data-sel-date]');
      if (!t) return;
      const act = t.dataset.act;
      // 应用内选择器：替代系统白底单选对话框 / 系统日历
      if (t.dataset.sel) {
        const key = t.dataset.sel;
        const raw = String(t.dataset.selOpts || '');
        const pairs = raw.split('|').filter(Boolean).map((it) => { const i = it.indexOf(':'); return i > 0 ? [it.slice(0, i), it.slice(i + 1)] : [it, it]; });
        const labels = pairs.map((p) => p[1]);
        const curEl = $(key);
        const curLabel = t.querySelector('.sel-txt') ? t.querySelector('.sel-txt').textContent : '';
        const picked = await pickList(t.dataset.selTitle || '请选择', labels, curLabel);
        if (picked == null) return;
        const pair = pairs.find((p) => p[1] === picked) || [picked, picked];
        const val = picked === '全部' ? '' : pair[0];
        if (curEl) curEl.value = val;
        const lbl = t.querySelector('.sel-txt'); if (lbl) lbl.textContent = picked;
        if (key === 'accSel') state.entry.account = val;
        else if (key === 'memberSel') state.entry.member = val;
        else if (key === 'fMember' && window.__filter) { /* 筛选草稿在 collect() 时读取 */ }
        return;
      }
      if (t.dataset.selDate) {
        const key = t.dataset.selDate;
        const curEl = $(key);
        const cur = curEl ? curEl.value : '';
        const picked = await pickDate(cur || clock.today());
        if (picked == null) return;
        if (curEl) curEl.value = picked;
        const lbl = t.querySelector('.sel-txt'); if (lbl) lbl.textContent = picked || '选择日期';
        if (key === 'dateIn') state.entry.date = picked || clock.today();
        return;
      }
      if (t.dataset.close) { const ce = $(t.dataset.close); if (ce) ce.classList.remove('on'); syncBack(); return; }
      if (t.dataset.clr) {
        const k = t.dataset.clr;
        const q0 = state.query;
        if (k === 'all') { state.query = { type: q0.type, q: q0.q, cats: [], min: '', max: '', day: '', start: '', end: '', member: '', acc: '', tag: '', auto: false, big: false, refund: false, reimb: false }; }
        else if (k === 'amt') { q0.min = ''; q0.max = ''; }
        else if (k === 'date') { q0.start = ''; q0.end = ''; }
        else if (k === 'cats') q0.cats = [];
        else if (k === 'day') q0.day = '';
        else q0[k] = (k === 'auto' || k === 'big' || k === 'refund' || k === 'reimb') ? false : '';
        state.pageNo = 1; await refreshList(false); scheduleRender(); return;
      }
      if (act === 'openFilter') { if (window.__filter) window.__filter.open(); return; }
      if (act === 'toggleHide') {
        await S.settings.patch({ hide: !state.hideAmount });
        await reload(false);
        toast(state.settings.hide ? '金额已隐藏' : '金额已显示');
        return;
      }
      if (act === 'openEntryEmpty') { openEntry(null); return; }
      if (act === 'clearFilter') { state.query = { type: 'all', q: '', cats: [], min: '', max: '', day: '' }; state.pageNo = 1; await refreshList(false); await refreshMonth(); scheduleRender(); return; }
      if (t.dataset.p) { state.page = t.dataset.p; await reload(false); window.scrollTo({ top: 0 }); return; }
      if (t.dataset.key) { kpad(t.dataset.key); return; }
      if (t.dataset.entryType) { state.entry.type = t.dataset.entryType; state.catsForType = state.catsForCache[state.entry.type]; state.entry.cat = state.catsForType[state.catsForType.length - 1].id; $('entryBody').innerHTML = entrySheetView(state); return; }
      if (t.dataset.cat) { state.entry.cat = t.dataset.cat; $('entryBody').innerHTML = entrySheetView(state); return; }
      if (t.dataset.flag) { state.entry[t.dataset.flag] = !state.entry[t.dataset.flag]; $('entryBody').innerHTML = entrySheetView(state); return; }
      if (t.dataset.theme) { await svcToast(await S.appearance.setTheme(t.dataset.theme)); await reload(false); return; }
      if (t.dataset.uistyle) return applyUiStyleQuick(t.dataset.uistyle);
      if (t.dataset.splash) return applySplashQuick(t.dataset.splash, state.settings.splashSpeed || 'normal');
      if (t.dataset.splashspeed) return applySplashQuick(state.settings.splashStyle || 'prism', t.dataset.splashspeed);

      if (t.dataset.appicon !== undefined) return applyAppearance(Number(t.dataset.appicon) || 0, state.appName);
      if (t.dataset.appname !== undefined) return applyAppearance(state.appIcon, Number(t.dataset.appname) || 0);
      if (t.dataset.toggle) { await toggleSetting(t.dataset.toggle, !t.classList.contains('on')); return; }
      if (t.dataset.date) {
        const same = state.query.day === t.dataset.date;
        state.query.day = same ? '' : t.dataset.date;
        state.pageNo = 1;
        if (!same) { state.page = 'list'; await reload(false); toast('已筛选 ' + t.dataset.date + ' 当天的明细'); }
        else { await reload(false); }
        return;
      }
      if (t.dataset.trend) {
        const ym = String(t.dataset.trend).slice(0, 7);
        if (/^\d{4}-\d{2}$/.test(ym)) { state.month = ym; state.query.day = ''; await reload(false); toast('已切换到 ' + ym.slice(0, 4) + '年' + Number(ym.slice(5, 7)) + '月'); }
        return;
      }
      if (act === 'setBudget' || act === 'setGoal' || act === 'setDayBudget' || act === 'setWeekBudget') return promptBudget(act);
      if (act === 'aiAnalyze') return aiAnalyze();
      if (act === 'aiConfig') return null;
      if (act === 'aiSave') return aiSave();
      if (act === 'aiTest') return aiTest();
      if (act === 'saveEntry') return saveEntry();
      if (act === 'delEntry') { if (state.entry.id) { await svcToast(await S.records.remove(state.entry.id)); closeSheet('entryMask'); await reload(false); } return; }
      if (act === 'closeEntry') return closeSheet('entryMask');
      if (act === 'wallPick') return $('wallFile').click();
      if (act === 'csvPick') return $('csvFile').click();
      if (act === 'wallClear') { await S.appearance.setWallImage(''); await S.appearance.setWallpaper('w0'); await svcToast(await S.appearance.setEffects({})); await reload(false); return; }
      if (act === 'expCsv') { const r = await S.backup.exportCsv({ month: state.month }, catOf); if (r.ok) { const w = await S.nativePort.saveCsv(r.data.name, r.data.csv); $('dataOut').textContent = '已导出 ' + r.data.name + (w.ok ? '' : '（浏览器：请手动复制）'); } return; }
      if (act === 'expJson') { const r = await S.backup.exportJson(); if (r.ok) { $('dataOut').textContent = '备份码已生成（长按复制）：'; const ta = document.createElement('textarea'); ta.value = r.data; ta.style.width = '100%'; ta.style.marginTop = '6px'; $('dataOut').appendChild(ta); ta.select(); try { document.execCommand('copy'); } catch (e) {} } return; }
      if (act === 'snapNow') { const r = await S.backup.takeSnapshot(true); toast(r.ok ? '已保存快照' : r.error.message); return; }
      if (act === 'togglePin') { if (state.settings.pin) { await S.privacy.clearPin(); toast('已关闭隐私锁'); } else { const p = $('pinIn').value; const r = await S.privacy.setPin(p); toast(r.ok ? '已开启隐私锁' : r.error.message); } await reload(false); return; }
      if (act === 'openAbout') { openPage('aboutPage', true); return; }
      if (act === 'openChangelog') { openPage('changelogPage', true); return; }
      if (act === 'openDonate') { openPage('donatePage', true); return; }
      if (act === 'replaySplash') { if (window.__replaySplash) window.__replaySplash(); return; }
      if (act === 'openUpdate') return openUpdate();
      if (act === 'checkUpdate') return openUpdate();
      if (act === 'updCheck') return updCheck();
      if (act === 'updSrc') { const v = t.dataset.v === 'gitee' ? 'gitee' : 'gh'; if ((state.settings.updSrc || 'gh') === v) return; await S.settings.patch({ updSrc: v }); state.upd.msg = '已切换到 ' + (v === 'gitee' ? 'Gitee 国内镜像' : 'GitHub 主仓库'); state.upd.msgBad = false; await reload(false); return; }
      if (act === 'updOpenPage') {
        const gitee = (state.settings.updSrc || 'gh') === 'gitee';
        const url = gitee ? 'https://gitee.com/kak007/pocket-ledger/releases' : 'https://github.com/grgwhi/pocket-ledger/releases';
        const r = S.nativePort && S.nativePort.openUrl ? S.nativePort.openUrl(url) : null;
        if (!r || r.ok === false) { state.upd.msg = '打不开浏览器，请手动访问：' + url; state.upd.msgBad = true; scheduleRender(); }
        return;
      }
      if (act === 'updDownload') return updDownload();
      if (act === 'updInstall') return updInstall();
      if (act === 'updSaveCfg') {
        const a = String(($('updGhIn') || {}).value || '').trim();
        const b = String(($('updGiteeIn') || {}).value || '').trim();
        const okUrl = (v) => v === '' || /^https?:\/\//.test(v);
        if (!okUrl(a) || !okUrl(b)) { state.upd.msg = '地址需以 https:// 开头'; state.upd.msgBad = true; scheduleRender(); return; }
        await S.settings.patch({ updGh: a, updGitee: b });
        state.upd.msg = '更新地址已保存'; state.upd.msgBad = false;
        if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
        await reload(false);
        return;
      }
      if (t.dataset.id) { const r = await S.records.get(t.dataset.id); if (r.ok) openEntry(r.data); return; }
    });
    document.addEventListener('focusin', (ev) => {
      if (updFocusGuard && ev.target && ev.target.id && ev.target.id.indexOf('upd') === 0) {
        try { ev.target.blur(); } catch (e) {}
        const sc = $('updateBody'); if (sc) sc.scrollTop = 0;
      }
    });
    document.addEventListener('scroll', (ev) => {
      if (ev.target && ev.target.id === 'trendScroll') state._trendLeft = ev.target.scrollLeft;
    }, true);
    document.addEventListener('input', async (ev) => {
      if (ev.target.id === 'searchInput') { state.query.q = ev.target.value.trim(); state.pageNo = 1; await refreshList(false); scheduleRender(); }
      if (ev.target.id === 'wallColor') { await S.appearance.setWallpaper('custom:' + ev.target.value); await reload(false); }
    });
    document.addEventListener('change', async (ev) => {
      if (ev.target.id === 'wallFile' && ev.target.files && ev.target.files[0]) {
        const f = ev.target.files[0]; const rd = new FileReader();
        rd.onload = async () => { await S.appearance.setWallImage(rd.result); await S.appearance.setWallpaper('image'); await reload(false); toast('自定义壁纸已设置'); };
        rd.readAsDataURL(f);
      }
    });
    $('fab').addEventListener('click', () => openEntry(null));
    $('prevM').addEventListener('click', async () => { state.month = shiftMonth(state.month, -1); await reload(false); });
    $('nextM').addEventListener('click', async () => { state.month = shiftMonth(state.month, 1); await reload(false); });
    document.querySelectorAll('.filter-chip').forEach((b) => b.addEventListener('click', async () => {
      document.querySelectorAll('.filter-chip').forEach((x) => x.classList.toggle('on', x === b));
      state.query.type = b.dataset.f; state.pageNo = 1; await refreshList(false); scheduleRender();
    }));
    window.addEventListener('scroll', async () => {
      if (!state.listHasMore) return;
      if (window.innerHeight + window.scrollY > document.documentElement.scrollHeight - 300) { await refreshList(true); scheduleRender(); }
    }, { passive: true });
    window.__handleBack = () => {
      try { return handleBack(); } catch (e) { return false; }
    };
    // 弹层/页面状态变化时同步原生返回键拦截开关
    try {
      if (typeof MutationObserver !== 'undefined') {
        let pending = false;
        const mo = new MutationObserver(() => { if (pending) return; pending = true; requestAnimationFrame(() => { pending = false; syncBack(); }); });
        mo.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['class'] });
      }
    } catch (e) {}
    syncBack();
  }

  /* ---------- 返回键逻辑 ---------- */
  function anyFilterOn() {
    const q = state.query;
    return !!(q.day || q.q || q.type !== 'all' || (q.cats && q.cats.length) || (q.min !== '' && q.min != null) || (q.max !== '' && q.max != null) || q.start || q.end || q.member || q.acc || q.tag || q.auto || q.big || q.refund || q.reimb);
  }
  function backNeeded() {
    if (document.querySelector('.mask.on, .about-page.on')) return true;
    const fr = document.getElementById('firstRun'); if (fr && fr.classList.contains('on')) return true;
    const pl = document.getElementById('pinLock'); if (pl && pl.classList.contains('on')) return true;
    if (state.page !== 'list') return true;
    if (anyFilterOn()) return true;
    return false;
  }
  function syncBack() {
    try { const np = S.nativePort; if (np && np.setBackIntercept) np.setBackIntercept(backNeeded()); } catch (e) {}
    syncScrollLock();
  }
  // 有弹层 / 全屏页盖在上面时锁住底层页面，滑动只作用在上层，不再带动底层
  let _lockY = 0;
  function syncScrollLock() {
    try {
      const on = !!document.querySelector('.mask.on, .about-page.on, .first-run.on, .pin-lock.on');
      const locked = document.body.classList.contains('scroll-lock');
      if (on && !locked) {
        _lockY = window.scrollY || 0;
        document.body.classList.add('scroll-lock');
        document.documentElement.style.overflow = 'hidden';
      } else if (!on && locked) {
        document.body.classList.remove('scroll-lock');
        document.documentElement.style.overflow = '';
        if (_lockY) window.scrollTo(0, _lockY);
      }
    } catch (e) {}
  }
  function handleBack() {
    const $ = (id) => document.getElementById(id);
    // 1) 应用内弹层（优先，含输入/确认框）
    const dlg = $('dlgMask');
    if (dlg && dlg.classList.contains('on')) { closeDialog(); syncBack(); return true; }
    const pk = $('pkMask');
    if (pk && pk.classList.contains('on')) { closePicker(); syncBack(); return true; }
    const masks = [...document.querySelectorAll('.mask.on')];
    if (masks.length) {
      const top = masks[masks.length - 1];
      top.classList.remove('on');
      syncBack();
      return true;
    }
    // 2) 全屏页（关于/更新日志/捐赠）
    const pages = [...document.querySelectorAll('.about-page.on')];
    if (pages.length) { pages[pages.length - 1].classList.remove('on'); syncBack(); return true; }
    // 3) 非流水页 → 回流水
    if (state.page !== 'list') { state.page = 'list'; reload(false); syncBack(); return true; }
    // 4) 流水页有筛选 → 清筛选
    if (anyFilterOn()) {
      state.query = { type: state.query.type === 'all' ? 'all' : 'all', q: '', cats: [], min: '', max: '', day: '', start: '', end: '', member: '', acc: '', tag: '', auto: false, big: false, refund: false, reimb: false };
      const si = $('searchInput'); if (si) si.value = '';
      state.pageNo = 1;
      reload(false);
      toast('已清除筛选');
      syncBack();
      return true;
    }
    // 5) 首启 / PIN 锁：不退出也不处理
    const fr = $('firstRun'); if (fr && fr.classList.contains('on')) return false;
    const pl = $('pinLock'); if (pl && pl.classList.contains('on')) return false;
    return false;
  }

  function kpad(k) {
    const e = state.entry;
    if (k === '⌫') e.expr = e.expr.slice(0, -1);
    else if (k === '=') { const v = evalKeypad(e.expr); if (v != null) e.expr = String(Math.round(v * 100) / 100); }
    else if (k === '完成') { saveEntry(); return; }
    else if ('+-'.indexOf(k) >= 0) { if (!e.expr) return; if ('+-*/'.indexOf(e.expr.slice(-1)) >= 0) e.expr = e.expr.slice(0, -1) + k; else e.expr += k; }
    else if (k === '.') { const last = e.expr.split(/[+\-*/]/).pop(); if (last.indexOf('.') < 0) e.expr += (last ? '.' : '0.'); }
    else e.expr += k;
    const amt = $('amtIn'); if (amt) amt.value = e.expr;
  }

  async function toggleSetting(key, val) {
    if (key === 'ai.enabled') { const cur = state.settings.ai || {}; await S.ai.configure({ enabled: val }); state.settings.ai = Object.assign({}, cur, { enabled: val }); await reload(false); return; }
    await S.settings.patch({ [key]: val });
    await reload(false);
  }

  async function aiSave() {
    const url = $('aiUrl').value.trim(); const model = $('aiModel').value.trim();
    const r = await S.ai.configure({ baseUrl: url, model });
    $('aiCfgOut').textContent = r.ok ? '已保存' : r.error.message;
  }
  async function aiTest() {
    const r = await S.ai.testConnection();
    $('aiCfgOut').textContent = r.ok ? '连接正常（' + r.data.latencyMs + ' ms）' : r.error.message;
  }
  async function aiAnalyze() {
    const out = $('aiOut'); if (out) out.textContent = '分析中…';
    const r = await S.ai.analyze(state.month, '', catOf);
    if (out) out.innerHTML = esc(r.data.text) + (r.data.source === 'local' ? `<div style="color:var(--t-sub);font-size:11.5px;margin-top:6px">本地摘要${r.error ? '（' + esc(r.error.message) + '）' : ''}</div>` : '<div style="color:var(--t-sub);font-size:11.5px;margin-top:6px">来自本地 AI</div>');
  }
  async function promptBudget(kind) {
    const row = (await S.budget.get(state.month)).data;
    const cur = kind === 'setBudget' ? row.budgetCents : kind === 'setGoal' ? row.goalCents : kind === 'setDayBudget' ? (state.settings.dayBudgetCents || 0) : (state.settings.weekBudgetCents || 0);
    const label = kind === 'setBudget' ? (state.monthLabel + ' 月预算') : kind === 'setGoal' ? (state.monthLabel + ' 存钱目标') : kind === 'setDayBudget' ? '每日预算' : '每周预算';
    const v = await promptDialog(label, cur ? (cur / 100).toFixed(2) : '', '输入金额（元），留空清除', true);
    if (v === null) return;
    const cents = v === '' ? 0 : toCents(v);
    if (!isFinite(cents) || cents < 0) { toast('请输入正确的金额'); return; }
    if (kind === 'setBudget') await S.budget.setMonth(state.month, cents);
    else if (kind === 'setGoal') await S.budget.setGoal(state.month, cents);
    else await S.settings.patch(kind === 'setDayBudget' ? { dayBudgetCents: cents } : { weekBudgetCents: cents });
    await reload(false);
    toast(label + ' 已保存');
  }
  function openPage(id, on) { const el = $(id); if (el) el.classList.toggle('on', on); }

  // quietRender：外观类切换期间不排队整页重绘（否则页面会闪一下、滚动位置跳动）
  let quietRender = false;
  bus.on('*', () => { if (quietRender) return; scheduleRender(); });

  return {
    state, reload, bind, toast, openEntry, promptBudget,
    async start() { await this.reload(false); this.bind(); },
  };
}
