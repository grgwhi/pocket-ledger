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
