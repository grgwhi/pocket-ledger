import { createBus, EVENTS } from './app/bus.js';
import { createRecordsRepository, createSettingsRepository, createBudgetRepository, createBooksRepository, createPlansRepository, createBackupRepository, createMetaRepository } from './infra/repo/repositories.js';
import { openDb } from './infra/db/idb.js';
import { migrateFromLocalStorageV2 } from './infra/migrate/migrate.js';
import { createNativePort } from './infra/native/nativePort.js';
import { createLlamaClient } from './infra/ai/llamaClient.js';
import { createRecordService } from './app/services/RecordService.js';
import { createSettingsService, createUndoService } from './app/services/SettingsService.js';
import { createCategoryService, createAccountService, createBookService, createTagService, createBudgetService, createAnalyticsService } from './app/services/DomainServices.js';
import { createBackupService, createAppearanceService, createPrivacyService, createAiService, createAutoImportService, createUpdateService } from './app/services/MoreServices.js';
import { createPlanService } from './app/services/PlanService.js';
import { createFuncController } from './ui/controllers/funcController.js';
import { createFilterController } from './ui/controllers/filterController.js';
import { createMainController } from './ui/controllers/mainController.js';

/* ---------- 开屏（棱镜聚光，< 1 秒） ---------- */
const SPLASH_HTML = '<div class="sp-ink"></div><div class="sp-wave"></div><div class="sp-ring"></div><div class="sp-beam"></div><div class="sp-glow"></div><div class="sp-logo">¥</div><div class="sp-name">口袋账本</div><div class="sp-sub">POCKET LEDGER</div>';
const SPLASH_T0 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
const SPLASH_MS = { fast: { inMs: 400, holdMs: 400, fadeMs: 220 }, normal: { inMs: 560, holdMs: 560, fadeMs: 320 }, slow: { inMs: 820, holdMs: 820, fadeMs: 420 } };
function splashDisabled() {
  try {
    if (document.body && document.body.classList.contains('smooth')) return true;
    if (typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return true;
  } catch (e) {}
  return false;
}
function splashTiming() {
  let cfg = (typeof window !== 'undefined' && window.__splashCfg) || null;
  if (!cfg && typeof localStorage !== 'undefined') { try { cfg = JSON.parse(localStorage.getItem('pl_splash') || 'null'); } catch (e) { cfg = null; } }
  const sp = SPLASH_MS[(cfg && cfg.speed) || 'normal'] || SPLASH_MS.normal;
  return sp;
}
// 收起开屏：驻留 = 入场动画时长，随后按档位淡出（快 0.62s / 标准 0.88s / 舒缓 1.24s）
function hideSplash() {
  const s = document.getElementById('splash');
  if (!s) return;
  if (splashDisabled()) { if (s.parentNode) s.parentNode.removeChild(s); return; }
  const t = splashTiming();
  const now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
  const wait = Math.max(0, t.holdMs - (now - SPLASH_T0));
  setTimeout(() => {
    s.classList.add('is-gone');
    setTimeout(() => { if (s.parentNode) s.parentNode.removeChild(s); }, t.fadeMs);
  }, wait);
}
function replaySplash() {
  const old = document.getElementById('splash');
  if (old && old.parentNode) old.parentNode.removeChild(old);
  if (splashDisabled()) return;
  const el = document.createElement('div');
  el.id = 'splash'; el.className = 'splash'; el.setAttribute('aria-hidden', 'true');
  el.innerHTML = SPLASH_HTML;
  document.body.appendChild(el);
  void el.offsetWidth;
  const t = splashTiming();
  setTimeout(() => {
    el.classList.add('is-gone');
    setTimeout(() => { if (el.parentNode && el.parentNode) el.parentNode.removeChild(el); }, t.fadeMs);
  }, t.holdMs);
}
if (typeof window !== 'undefined') window.__replaySplash = replaySplash;

async function boot() {
  const clock = { now: () => Date.now(), today: () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); } };
  const bus = createBus();
  const nativePort = createNativePort();
  const llama = createLlamaClient();

  try { await openDb(); } catch (e) { /* 由迁移与 repo 层转成友好错误 */ }
  let mig = { ok: true };
  try { mig = await migrateFromLocalStorageV2(); } catch (e) { mig = { ok: false, error: { code: 'MIGRATE_FAIL', message: '数据迁移失败，仍使用旧数据' } }; }

  const settingsRepo = createSettingsRepository();
  const recordsRepo = createRecordsRepository();
  const budgetRepo = createBudgetRepository();
  const booksRepo = createBooksRepository();
  const plansRepo = createPlansRepository();
  const backupRepo = createBackupRepository();
  const metaRepo = createMetaRepository();

  const settings = createSettingsService({ settings: settingsRepo, meta: metaRepo, bus, clock });
  const undo = createUndoService({ backupRepo, clock, bus });
  const records = createRecordService({ records: recordsRepo, settings, clock, bus, undo });
  const category = createCategoryService({ settings, bus });
  const account = createAccountService({ settings, bus });
  const book = createBookService({ books: booksRepo, settings, records, bus, clock });
  const tag = createTagService({ plans: plansRepo, bus, clock });
  const budget = createBudgetService({ budgets: budgetRepo, settings, records, bus, clock });
  const analytics = createAnalyticsService({ records, clock });
  const backup = createBackupService({ records, backupRepo, settings, clock, bus, undo });
  const appearance = createAppearanceService({ settings, bus, clock });
  const privacy = createPrivacyService({ settings, bus });
  const ai = createAiService({ settings, analytics, llama, category, bus });
  const autoImport = createAutoImportService({ native: nativePort, records, settings, bus, clock, plans: plansRepo });
  const update = createUpdateService({ native: nativePort, settings, busy: bus, clock, bus });
  const plans = createPlanService({ plans: plansRepo, records: recordsRepo, settings, clock, bus });

  const services = { records, settings, undo, category, account, book, tag, budget, analytics, backup, appearance, privacy, ai, autoImport, update, plans, nativePort, llama, clock, bus };
  const ctrl = createMainController({ services, busy: bus, bus, clock });
  const funcCtrl = createFuncController({ services, ctrl, catOf: (t, id) => (ctrl.state.catOf ? ctrl.state.catOf(t, id) : { id, name: id, emo: '' }) });
  window.__func = funcCtrl;
  const filterCtrl = createFilterController({ services, ctrl });
  window.__filter = filterCtrl;
  document.addEventListener('click', (ev) => { if (ev.target && ev.target.dataset && ev.target.dataset.fact === 'closeFunc') funcCtrl.close(); });
  window.__app = services;
  window.__ctrl = ctrl;

  // 原生回调薄适配（只转接，不写业务）
  window.__autoImport = () => { autoImport.consumePending().then((r) => { if (r.ok && r.data.applied) { ctrl.toast('自动记账 ' + r.data.applied + ' 笔'); ctrl.reload(false); } }); return 'ok'; };

  if (mig && mig.ok === false) ctrl.toast(mig.error.message);

  // 首启 / PIN 门
  const agreed = (await privacy.hasAgreed()).data;
  const hasPin = (await privacy.hasPin()).data;
  if (!agreed) document.getElementById('firstRun').classList.add('on');
  else if (hasPin) document.getElementById('pinLock').classList.add('on');
  document.getElementById('agreeBtn').addEventListener('click', async () => { await privacy.agree(); document.getElementById('firstRun').classList.remove('on'); });
  document.getElementById('pinGo').addEventListener('click', async () => {
    const v = document.getElementById('pinInput').value;
    const r = await privacy.verify(v);
    if (r.ok) document.getElementById('pinLock').classList.remove('on'); else ctrl.toast('密码不正确');
  });

  tag.list().then((r) => { ctrl.state._tags = r.ok ? r.data : []; }).catch(() => {});
  // 周期规则到期自动生成（每天首次打开执行一次，幂等）
  plans.runDue().then((r) => { if (r.ok && r.data.generated) { ctrl.toast('周期记账已生成 ' + r.data.generated + ' 笔'); ctrl.reload(false); } }).catch(() => {});
  await ctrl.start();
  hideSplash();
  autoImport.consumePending().then((r) => { if (r.ok && r.data && r.data.applied) { ctrl.toast('自动记账 ' + r.data.applied + ' 笔'); ctrl.reload(false); } }).catch(() => {});
  try { backup.takeSnapshot(false); } catch (e) {}
  update.version().then((r) => {
    const v = 'v' + r.data.name;
    ['verLine', 'aboutVer', 'aboutVer2', 'dnVer', 'dnVer2'].forEach((id) => { const el = document.getElementById(id); if (el) el.textContent = v; });
  }).catch(() => {});
  // 启动时静默检查更新（设置 → 软件更新 里可关）
  settings.get().then((r) => {
    const st = (r && r.ok && r.data) || {};
    if (!st.updAuto) return null;
    return update.check({ silent: true }).then((res) => {
      if (res && res.ok && res.data && res.data.hasNew) ctrl.toast('发现新版本 v' + res.data.latest.name + '，点「我的 → 检查更新」查看');
      return res;
    });
  }).catch(() => {});
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
}
