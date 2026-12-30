import { ok, err, ERROR_TEXT, textOf } from '../../shared/result.js';
import { list as catList, resolve as catResolve } from '../../domain/categories/categories.js';
import * as agg from '../../domain/analytics/aggregate.js';
import * as bud from '../../domain/budget/budget.js';
import { shiftMonth, td } from '../../domain/date.js';

const safe = async (fn, code = 'DB_READ_FAIL') => {
  try { return await fn(); } catch (e) { return err(e && e.code ? e.code : code, (e && e.code && textOf(e.code)) || textOf(code)); }
};

/* ---------------- 分类 / 账户 / 账本 / 标签 ---------------- */
export function createCategoryService({ settings, bus }) {
  return {
    async list(type) { const s = (await settings.get()).data; return ok(catList(type, s.customCats)); },
    async resolve(type, idOrName) { const s = (await settings.get()).data; return ok(catResolve(type, idOrName, s.customCats)); },
    async all(type) { return ok(catList(type, (await settings.get()).data.customCats)); },
    async custom(type) { const s = (await settings.get()).data; return ok(((s.customCats || {})[type] || []).slice()); },
    async create(type, { name, emo }) {
      if (!name || !String(name).trim()) return err('INVALID_ARG', '请输入分类名称');
      const s = (await settings.get()).data;
      const cc = Object.assign({ expense: [], income: [] }, s.customCats || {});
      const id = 'c' + String(name).trim().slice(0, 6) + Math.random().toString(36).slice(2, 5);
      cc[type] = (cc[type] || []).concat([{ id, name: String(name).trim().slice(0, 8), emo: emo || '🏷️' }]);
      const r = await settings.patch({ customCats: cc });
      if (r.ok) bus.emit('settings:changed', { keys: ['customCats'] });
      return r.ok ? ok({ id }) : r;
    },
    async rename(type, id, name) {
      const s = (await settings.get()).data;
      const cc = Object.assign({ expense: [], income: [] }, s.customCats || {});
      const item = (cc[type] || []).find((c) => c.id === id);
      if (!item) return err('NOT_FOUND', ERROR_TEXT.NOT_FOUND);
      item.name = String(name).trim().slice(0, 8);
      const r = await settings.patch({ customCats: cc });
      return r.ok ? ok(item) : r;
    },
    async remove(type, id) {
      const s = (await settings.get()).data;
      const cc = Object.assign({ expense: [], income: [] }, s.customCats || {});
      cc[type] = (cc[type] || []).filter((c) => c.id !== id);
      const r = await settings.patch({ customCats: cc });
      return r.ok ? ok(true) : r;
    },
  };
}

export function createAccountService({ settings, bus }) {
  async function list() { const s = (await settings.get()).data; return (s.accounts && s.accounts.length) ? s.accounts.slice() : ['现金', '微信', '支付宝', '银行卡']; }
  return {
    list: async () => ok(await list()),
    async add(name) {
      const n = String(name || '').trim().slice(0, 8);
      if (!n) return err('INVALID_ARG', '请输入账户名');
      const cur = await list();
      if (cur.indexOf(n) >= 0) return err('CONFLICT', '账户已存在');
      const next = cur.concat([n]);
      const r = await settings.patch({ accounts: next });
      if (r.ok) bus.emit('settings:changed', { keys: ['accounts'] });
      return r.ok ? ok(next) : r;
    },
    async rename(oldName, newName) {
      const cur = await list(); const i = cur.indexOf(oldName);
      if (i < 0) return err('NOT_FOUND', ERROR_TEXT.NOT_FOUND);
      cur[i] = String(newName || '').trim().slice(0, 8) || oldName;
      const r = await settings.patch({ accounts: cur });
      return r.ok ? ok(cur) : r;
    },
    async remove(name) {
      const cur = await list();
      if (cur.length <= 1) return err('CONFLICT', '至少保留一个账户');
      const next = cur.filter((a) => a !== name);
      const r = await settings.patch({ accounts: next });
      return r.ok ? ok(next) : r;
    },
  };
}

export function createBookService({ books, settings, records, bus, clock }) {
  return {
    async list() { const r = await books.list(); return r; },
    async current() { const s = (await settings.get()).data; return ok(s.curBookId || 'b0'); },
    async create(name) {
      const n = String(name || '').trim().slice(0, 12);
      if (!n) return err('INVALID_ARG', '请输入账本名称');
      const b = { id: 'b' + Date.now().toString(36), name: n, order: 0, createdAt: clock.now(), updatedAt: clock.now() };
      const r = await books.put(b);
      if (r.ok) bus.emit(EVENTS_BOOKS());
      return r.ok ? ok(b) : r;
    },
    async rename(id, name) {
      const all = await books.list(); const b = (all.data || []).find((x) => x.id === id);
      if (!b) return err('NOT_FOUND', ERROR_TEXT.NOT_FOUND);
      b.name = String(name || '').trim().slice(0, 12) || b.name;
      return books.put(b);
    },
    async switch(id) {
      const all = await books.list();
      if (!(all.data || []).some((b) => b.id === id)) return err('NOT_FOUND', ERROR_TEXT.NOT_FOUND);
      const r = await settings.setMeta('curBookId', id);
      if (r.ok) { bus.emit('settings:changed', { keys: ['curBookId'] }); bus.emit(EVENTS_BOOKS()); }
      return r.ok ? ok(id) : r;
    },
    async remove(id) {
      const all = (await books.list()).data || [];
      if (all.length <= 1) return err('CONFLICT', '至少保留一个账本');
      const d = await books.delete(id);
      if (!d.ok) return d;
      const s = (await settings.get()).data;
      if (s.curBookId === id) await settings.setMeta('curBookId', all[0].id);
      bus.emit(EVENTS_BOOKS());
      return ok(true);
    },
  };
  function EVENTS_BOOKS() { return 'books:changed'; }
}

export function createTagService({ plans, bus, clock }) {
  return {
    async list() { const r = await plans.list('tags'); return ok(((r.ok ? r.data : []) || []).map((t) => t.name)); },
    async add(name) {
      const n = String(name || '').trim().slice(0, 12); if (!n) return err('INVALID_ARG', '请输入标签');
      const cur = await this.list();
      if (cur.data.indexOf(n) >= 0) return ok(cur.data);
      const r = await plans.put('tags', { name: n, createdAt: clock.now() });
      if (r.ok) bus.emit('settings:changed', { keys: ['tags'] });
      return r.ok ? ok(cur.data.concat([n])) : r;
    },
    async remove(name) {
      const r = await plans.delete('tags', name);
      if (r.ok) bus.emit('settings:changed', { keys: ['tags'] });
      return r.ok ? ok(true) : r;
    },
  };
}

/* ---------------- 预算 ---------------- */
export function createBudgetService({ budgets, settings, records, bus, clock }) {
  return {
    async get(ym) { return budgets.get(ym); },
    async setMonth(ym, cents) { if (!/^\d{4}-\d{2}$/.test(ym)) return err('INVALID_MONTH', ERROR_TEXT.INVALID_MONTH); const row = Object.assign({}, (await budgets.get(ym)).data, { budgetCents: Math.max(0, Math.round(Number(cents) || 0)) }); const r = await budgets.put(row); if (r.ok) bus.emit('budget:changed', { ym }); return r.ok ? ok(row) : r; },
    async setGoal(ym, cents) { if (!/^\d{4}-\d{2}$/.test(ym)) return err('INVALID_MONTH', ERROR_TEXT.INVALID_MONTH); const row = Object.assign({}, (await budgets.get(ym)).data, { goalCents: Math.max(0, Math.round(Number(cents) || 0)) }); const r = await budgets.put(row); if (r.ok) bus.emit('budget:changed', { ym }); return r.ok ? ok(row) : r; },
    async setCat(ym, map) { const row = Object.assign({}, (await budgets.get(ym)).data, { cats: Object.assign({}, map || {}) }); const r = await budgets.put(row); if (r.ok) bus.emit('budget:changed', { ym }); return r.ok ? ok(row) : r; },
    async progress(ym, allRecords, catOf) {
      const row = (await budgets.get(ym)).data;
      const s = (await settings.get()).data;
      const today = clock.today();
      return ok({
        month: bud.monthProgress(allRecords, ym, row),
        cat: bud.catProgress(allRecords, ym, row, catOf),
        goal: bud.goalProgress(allRecords, ym, row),
        day: bud.dayBudget(allRecords, today, s.dayBudgetCents || 0),
        week: bud.weekBudget(allRecords, today, s.weekBudgetCents || 0),
      });
    },
  };
}

/* ---------------- 统计 ---------------- */
export function createAnalyticsService({ records, clock }) {
  let cache = null, cacheVer = 0;
  async function all() {
    const r = await records.all();
    return r.ok ? r.data || [] : [];
  }
  return {
    async monthSummary(ym, catOf) {
      const list = await all();
      const prev = list.filter((r) => r.ym === shiftMonth(ym, -1));
      return ok(agg.monthSummary(list, ym, prev));
    },
    async byCategory(ym, type, catOf) { return ok(agg.byCategory(await all(), ym, type, catOf)); },
    async heat(ym) { return ok(agg.heat(await all(), ym)); },
    async trend(from, to, granularity) { return ok(agg.trend(await all(), from, to, granularity)); },
    async insights(ym, catOf) { return ok(agg.insights(await all(), ym, clock.today(), catOf)); },
    async accountStats(ym, accounts) { return ok(agg.accountStats(await all(), ym, accounts)); },
    async compare(ym, catOf) { return ok(agg.compare(await all(), ym, catOf)); },
  };
}
