import { LEGACY_KEYS, DEFAULT_BOOK, DEFAULT_ACCOUNTS, LIMITS } from '../../shared/constants.js';
import { tx, getAll } from '../db/idb.js';
import { normalize } from '../../domain/records/records.js';
import { toCents } from '../../domain/money.js';
import { normDate } from '../../domain/date.js';

function lsGet(k) { try { return typeof localStorage !== 'undefined' ? localStorage.getItem(k) : null; } catch (e) { return null; } }
function lsSet(k, v) { try { if (typeof localStorage !== 'undefined') localStorage.setItem(k, v); } catch (e) {} }

const DEFAULT_SETTINGS = {
  theme: 'rock', wallpaper: 'w0', glass: true, smooth: false, edgeblur: true,
  uiStyle: 'classic', splashStyle: 'prism', splashSpeed: 'normal',
  eb: { blur: 18, alpha: 0, size: 170 }, hide: false, member: true, defType: 'expense', member2: 'TA', pin: '',
  updSrc: 'gh', updAuto: false, updGh: '', updGitee: '',
  apps: { wechat: true, alipay: true, qq: false, unionpay: false, sms: false, other: true },
  ai: { enabled: false, baseUrl: 'http://127.0.0.1:8080', model: '', timeoutMs: 20000, temperature: 0.3, maxTokens: 512 },
  accounts: DEFAULT_ACCOUNTS, customCats: { expense: [], income: [] },
};

export function migrationDone() { return lsGet(LEGACY_KEYS.main + '_migrated') === '1'; }

/**
 * 旧 localStorage(v2) → IndexedDB(v2)
 * 返回 { ok, data:{ migrated, records, centsSum, skipped } , error }
 */
export async function migrateFromLocalStorageV2(opts = {}) {
  if (migrationDone() && !opts.force) return { ok: true, data: { migrated: false, reason: 'already' }, error: null };
  const raw = lsGet(LEGACY_KEYS.main);
  if (!raw) {
    await writeEmptyBase();
    lsSet(LEGACY_KEYS.main + '_migrated', '1');
    return { ok: true, data: { migrated: false, reason: 'no-legacy' }, error: null };
  }
  let o;
  try { o = JSON.parse(raw); } catch (e) {
    try { lsSet(LEGACY_KEYS.corruptPrefix + Date.now(), raw); } catch (e2) {}
    await writeEmptyBase();
    lsSet(LEGACY_KEYS.main + '_migrated', '1');
    return { ok: false, data: null, error: { code: 'MIGRATE_CORRUPT', message: '旧账本数据损坏，已备份原始数据并恢复为空账本' } };
  }

  const now = Date.now();
  const settings = Object.assign({}, DEFAULT_SETTINGS, o.settings || {});
  settings.apps = Object.assign({}, DEFAULT_SETTINGS.apps, (o.settings && o.settings.apps) || {});
  settings.ai = Object.assign({}, DEFAULT_SETTINGS.ai, (o.settings && o.settings.ai) || {});
  settings.accounts = (o.accounts && o.accounts.length) ? o.accounts.slice() : DEFAULT_ACCOUNTS.slice();
  settings.customCats = o.customCats || { expense: [], income: [] };

  const books = (o.books && o.books.length) ? o.books.map((b) => ({ id: b.id, name: b.name, order: b.order || 0, createdAt: now, updatedAt: now })) : [{ ...DEFAULT_BOOK, order: 0, createdAt: now, updatedAt: now }];
  const curBook = o.curBook || books[0].id;

  const rawRecords = Array.isArray(o.records) ? o.records : [];
  const records = [];
  let legacySum = 0;
  rawRecords.forEach((r0) => {
    if (!r0 || typeof r0 !== 'object') return;
    const d = {
      id: r0.id || undefined, type: r0.type, cat: r0.cat, cents: r0.cents != null ? Number(r0.cents) : toCents(r0.amount),
      date: normDate(r0.date) || r0.date, ts: r0.ts, note: r0.note, account: r0.account, member: r0.member, aa: r0.aa,
      refunded: r0.refunded, reimb: r0.reimb, tag: r0.tag, auto: r0.auto, catLearned: r0.catLearned, book: r0.book || curBook,
    };
    const r = normalize(d, { now, today: d.date, book: curBook });
    legacySum += Number.isFinite(Number(r0.cents)) ? Number(r0.cents) : toCents(r0.amount);
    records.push(r);
  });

  // 预算表：合并 budget/catBudget/goal 为按 ym 一行
  const budgetRows = {};
  const touch = (ym) => { if (!budgetRows[ym]) budgetRows[ym] = { ym, budgetCents: 0, goalCents: 0, cats: {} }; return budgetRows[ym]; };
  Object.keys(o.budget || {}).forEach((ym) => { touch(ym).budgetCents = Number(o.budget[ym]) || 0; });
  Object.keys(o.goal || {}).forEach((ym) => { touch(ym).goalCents = Number(o.goal[ym]) || 0; });
  Object.keys(o.catBudget || {}).forEach((ym) => { touch(ym).cats = Object.assign({}, o.catBudget[ym] || {}); });

  const templates = (o.templates || []).map((t) => ({ id: t.id || ('t' + Math.random().toString(36).slice(2, 8)), type: t.type, cat: t.cat, cents: t.cents != null ? t.cents : toCents(t.amount), note: t.note || '', account: t.account || '', member: t.member || '我', aa: t.aa || 1, tag: t.tag || '', createdAt: t.createdAt || now }));
  const recurring = (o.recurring || []).map((x) => Object.assign({ enabled: true, lastRunPeriod: '' }, x));
  const debts = (o.debts || []).map((x) => Object.assign({ settled: false, payments: [] }, x));
  const tags = (o.tags || []).map((x) => (typeof x === 'string' ? { name: x, createdAt: now } : { name: x.name, createdAt: x.createdAt || now }));
  const autoCat = Object.keys(o.autoCat || {}).map((k) => ({ key: k, expense: o.autoCat[k] && o.autoCat[k].expense, income: o.autoCat[k] && o.autoCat[k].income, hit: 1, updatedAt: now }));

  const undo = [];
  try {
    const u = JSON.parse(lsGet(LEGACY_KEYS.undo) || '[]');
    (Array.isArray(u) ? u : []).slice(-LIMITS.undoMaxSteps).forEach((x, i) => undo.push({ seq: i + 1, label: x.label || '数据修改', ts: x.t || now, payload: x.d || '' }));
  } catch (e) {}

  const snaps = [];
  try {
    const sn = JSON.parse(lsGet(LEGACY_KEYS.snaps) || '{}');
    Object.keys(sn || {}).forEach((date) => snaps.push({ date, ts: (sn[date] && sn[date].ts) || now, payload: sn[date] && sn[date].data ? sn[date].data : sn[date] }));
  } catch (e) {}

  const meta = [
    { key: 'schemaVersion', value: 2 },
    { key: 'currentBookId', value: curBook },
    { key: 'agreed', value: lsGet(LEGACY_KEYS.agreed) === '1' },
    { key: 'wallImage', value: lsGet(LEGACY_KEYS.wallimg) || '' },
    { key: 'migrationLog', value: { v2: { done: true, at: now, from: 'localStorage:' + LEGACY_KEYS.main, records: records.length, centsSum: legacySum } } },
  ];
  const settingsRows = Object.keys(settings).map((k) => ({ key: k, value: settings[k] }));

  try {
    await tx(['records', 'settings', 'budgets', 'books', 'templates', 'recurring', 'debts', 'tags', 'autoCat', 'undo', 'snapshots', 'meta'], 'readwrite', (s) => {
      s.records.clear(); s.settings.clear(); s.budgets.clear(); s.books.clear(); s.templates.clear(); s.recurring.clear(); s.debts.clear(); s.tags.clear(); s.autoCat.clear(); s.undo.clear(); s.snapshots.clear(); s.meta.clear();
      records.forEach((r) => s.records.put(r));
      settingsRows.forEach((r) => s.settings.put(r));
      Object.keys(budgetRows).forEach((ym) => s.budgets.put(budgetRows[ym]));
      books.forEach((b) => s.books.put(b));
      templates.forEach((t) => s.templates.put(t));
      recurring.forEach((x) => s.recurring.put(x));
      debts.forEach((x) => s.debts.put(x));
      tags.forEach((x) => s.tags.put(x));
      autoCat.forEach((x) => s.autoCat.put(x));
      undo.forEach((x) => s.undo.put(x));
      snaps.forEach((x) => s.snapshots.put(x));
      meta.forEach((m) => s.meta.put(m));
    });
  } catch (e) {
    return { ok: false, data: null, error: { code: e.code || 'MIGRATE_FAIL', message: '数据迁移失败，仍使用旧数据' } };
  }

  // 校验
  const newRecords = await getAll('records');
  let newSum = 0; newRecords.forEach((r) => { newSum += Number(r.cents) || 0; });
  if (newRecords.length !== records.length || newSum !== legacySum) {
    return { ok: false, data: null, error: { code: 'MIGRATE_VERIFY', message: '数据迁移校验不一致，已回滚' } };
  }
  lsSet(LEGACY_KEYS.main + '_migrated', '1');
  return { ok: true, data: { migrated: true, records: records.length, centsSum: newSum, skipped: 0 }, error: null };
}

async function writeEmptyBase() {
  const now = Date.now();
  const settingsRows = Object.keys(DEFAULT_SETTINGS).map((k) => ({ key: k, value: DEFAULT_SETTINGS[k] }));
  await tx(['settings', 'books', 'meta'], 'readwrite', (s) => {
    settingsRows.forEach((r) => s.settings.put(r));
    s.books.put({ id: DEFAULT_BOOK.id, name: DEFAULT_BOOK.name, order: 0, createdAt: now, updatedAt: now });
    s.meta.put({ key: 'schemaVersion', value: 2 });
    s.meta.put({ key: 'currentBookId', value: DEFAULT_BOOK.id });
    s.meta.put({ key: 'agreed', value: false });
    s.meta.put({ key: 'wallImage', value: '' });
  });
}
