import { tx, reqOf, getAll, getOne, putOne, delOne, getAllByIndex, clearAll } from '../db/idb.js';
import { PAGE_SIZE } from '../../shared/constants.js';
import { ok, err, ERROR_TEXT } from '../../shared/result.js';
import { matchRecord } from '../../domain/query/query.js';

const wrap = async (fn, code = 'DB_READ_FAIL') => {
  try { return ok(await fn()); } catch (e) { return err(e && e.code ? e.code : code, (e && e.code && ERROR_TEXT[e.code]) || (e && e.message) || ERROR_TEXT[code]); }
};

/* ---------------- Records ---------------- */
export function createRecordsRepository() {
  return {
    async list(query = {}) {
      return wrap(async () => {
        let rows;
        if (query.month) {
          const range = IDBKeyRange.bound(query.month, query.month + '\uffff');
          rows = query.type ? await getAllByIndex('records', 'by_ym_type', IDBKeyRange.bound([query.month, query.type], [query.month, query.type])) : await getAllByIndex('records', 'by_ym', range);
        } else {
          rows = await getAll('records');
        }
        if (query.book) rows = rows.filter((r) => r.book === query.book);
        rows = rows.filter((r) => matchRecord(r, Object.assign({ min: '', max: '', start: '', end: '', cats: [], member: '', acc: '', auto: false, big: false, refund: false, reimb: false, tag: '' }, query)));
        if (query.q) {
          const kw = String(query.q).toLowerCase();
          rows = rows.filter((r) => String(r.note || '').toLowerCase().indexOf(kw) >= 0 || String(r.cents / 100).indexOf(kw) >= 0 || String(r.cat || '').indexOf(kw) >= 0);
        }
        const sort = query.sort || 'date_desc';
        rows.sort((a, b) => {
          if (sort === 'date_asc') return a.date.localeCompare(b.date) || (a.ts - b.ts);
          if (sort === 'amount_desc') return b.cents - a.cents;
          if (sort === 'amount_asc') return a.cents - b.cents;
          return b.date.localeCompare(a.date) || ((b.ts || 0) - (a.ts || 0));
        });
        const total = rows.length;
        const page = Math.max(1, parseInt(query.page, 10) || 1);
        const pageSize = Math.max(1, Math.min(200, parseInt(query.pageSize, 10) || PAGE_SIZE));
        const start = (page - 1) * pageSize;
        const items = rows.slice(start, start + pageSize);
        return { items, total, page, pageSize, hasMore: start + items.length < total };
      });
    },
    async get(id) { return wrap(async () => (await getOne('records', id)) || null); },
    async put(rec) { return wrap(() => tx(['records'], 'readwrite', (s) => { s.records.put(rec); }), 'DB_WRITE_FAIL'); },
    async bulkPut(list) { return wrap(() => tx(['records'], 'readwrite', (s) => { list.forEach((r) => s.records.put(r)); }), 'DB_WRITE_FAIL'); },
    async delete(id) { return wrap(() => delOne('records', id), 'DB_WRITE_FAIL'); },
    async deleteMany(ids) { return wrap(() => tx(['records'], 'readwrite', (s) => { ids.forEach((id) => s.records.delete(id)); }), 'DB_WRITE_FAIL'); },
    async count() { return wrap(() => tx(['records'], 'readonly', (s) => reqOf(s.records.count()))); },
    async all() { return wrap(() => getAll('records')); },
    async bulkReplace(list, removeIds) {
      return wrap(() => tx(['records'], 'readwrite', (s) => { (removeIds || []).forEach((id) => s.records.delete(id)); list.forEach((r) => s.records.put(r)); }), 'DB_WRITE_FAIL');
    },
  };
}

/* ---------------- Settings ---------------- */
export function createSettingsRepository() {
  let cache = null; const subs = [];
  return {
    async get() {
      return wrap(async () => {
        if (cache) return cache;
        const rows = await getAll('settings');
        cache = {}; rows.forEach((r) => { cache[r.key] = r.value; });
        return cache;
      });
    },
    async patch(obj) {
      const r = await wrap(() => tx(['settings'], 'readwrite', (s) => {
        Object.keys(obj).forEach((k) => s.settings.put({ key: k, value: obj[k] }));
      }), 'DB_WRITE_FAIL');
      if (r.ok) { if (cache) Object.assign(cache, obj); subs.forEach((fn) => { try { fn(Object.keys(obj)); } catch (e) {} }); }
      return r;
    },
    subscribe(fn) { subs.push(fn); return () => { const i = subs.indexOf(fn); if (i >= 0) subs.splice(i, 1); }; },
    invalidate() { cache = null; },
  };
}

/* ---------------- Budgets ---------------- */
export function createBudgetRepository() {
  return {
    async get(ym) { return wrap(async () => (await getOne('budgets', ym)) || { ym, budgetCents: 0, goalCents: 0, cats: {} }); },
    async put(row) { return wrap(() => putOne('budgets', row), 'DB_WRITE_FAIL'); },
    async all() { return wrap(() => getAll('budgets')); },
  };
}

/* ---------------- Books ---------------- */
export function createBooksRepository() {
  return {
    async list() { return wrap(() => getAll('books')); },
    async put(b) { return wrap(() => putOne('books', b), 'DB_WRITE_FAIL'); },
    async delete(id) { return wrap(() => delOne('books', id), 'DB_WRITE_FAIL'); },
  };
}

/* ---------------- Plans (templates/recurring/debts/tags/autoCat) ---------------- */
export function createPlansRepository() {
  return {
    async list(store) { return wrap(() => getAll(store)); },
    async put(store, val) { return wrap(() => putOne(store, val), 'DB_WRITE_FAIL'); },
    async delete(store, key) { return wrap(() => delOne(store, key), 'DB_WRITE_FAIL'); },
    async clear(store) { return wrap(() => clearAll([store]), 'DB_WRITE_FAIL'); },
  };
}

/* ---------------- Backup (undo/snapshots) ---------------- */
export function createBackupRepository() {
  return {
    async undoList() { return wrap(() => getAll('undo')); },
    async undoPush(entry) { return wrap(() => putOne('undo', entry), 'DB_WRITE_FAIL'); },
    async undoDelete(seq) { return wrap(() => delOne('undo', seq), 'DB_WRITE_FAIL'); },
    async undoTrim(maxSteps) {
      return wrap(async () => {
        const rows = await getAll('undo');
        rows.sort((a, b) => a.seq - b.seq);
        const drop = rows.slice(0, Math.max(0, rows.length - maxSteps));
        await tx(['undo'], 'readwrite', (s) => { drop.forEach((r) => s.undo.delete(r.seq)); });
        return rows.length - drop.length;
      }, 'DB_WRITE_FAIL');
    },
    async undoClear() { return wrap(() => clearAll(['undo']), 'DB_WRITE_FAIL'); },
    async snapsList() { return wrap(() => getAll('snapshots')); },
    async snapPut(snap) { return wrap(() => putOne('snapshots', snap), 'DB_WRITE_FAIL'); },
    async snapDelete(date) { return wrap(() => delOne('snapshots', date), 'DB_WRITE_FAIL'); },
  };
}

/* ---------------- Meta ---------------- */
export function createMetaRepository() {
  return {
    async get(key) { return wrap(async () => { const r = await getOne('meta', key); return r ? r.value : null; }); },
    async set(key, value) { return wrap(() => putOne('meta', { key, value }), 'DB_WRITE_FAIL'); },
    async all() { return wrap(async () => { const rows = await getAll('meta'); const o = {}; rows.forEach((r) => { o[r.key] = r.value; }); return o; }); },
  };
}
