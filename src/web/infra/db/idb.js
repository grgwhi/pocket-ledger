import { DB_NAME, DB_VERSION } from '../../shared/constants.js';

export const SCHEMA = {
  records: { keyPath: 'id', indexes: [['by_date', 'date'], ['by_ym', 'ym'], ['by_ym_type', ['ym', 'type']], ['by_cat', 'cat'], ['by_book', 'book'], ['by_ts', 'ts'], ['by_reimb', 'reimb']] },
  settings: { keyPath: 'key' },
  budgets: { keyPath: 'ym' },
  books: { keyPath: 'id' },
  templates: { keyPath: 'id' },
  recurring: { keyPath: 'id', indexes: [['by_enabled', 'enabled']] },
  debts: { keyPath: 'id', indexes: [['by_settled', 'settled']] },
  tags: { keyPath: 'name' },
  autoCat: { keyPath: 'key' },
  undo: { keyPath: 'seq', autoIncrement: true, indexes: [['by_ts', 'ts']] },
  snapshots: { keyPath: 'date' },
  meta: { keyPath: 'key' },
};

let _db = null;
let _openError = null;

export function isAvailable() {
  return typeof indexedDB !== 'undefined' && indexedDB !== null;
}

export function openDb() {
  if (_db) return Promise.resolve(_db);
  if (!isAvailable()) return Promise.reject(Object.assign(new Error('indexedDB 不可用'), { code: 'DB_OPEN_FAIL' }));
  return new Promise((resolve, reject) => {
    let req;
    try { req = indexedDB.open(DB_NAME, DB_VERSION); } catch (e) { reject(Object.assign(e, { code: 'DB_OPEN_FAIL' })); return; }
    req.onupgradeneeded = () => {
      const db = req.result;
      Object.keys(SCHEMA).forEach((name) => {
        let st;
        if (!db.objectStoreNames.contains(name)) st = db.createObjectStore(name, { keyPath: SCHEMA[name].keyPath, autoIncrement: !!SCHEMA[name].autoIncrement });
        else st = req.transaction.objectStore(name);
        (SCHEMA[name].indexes || []).forEach(([idx, path]) => {
          if (!st.indexNames.contains(idx)) st.createIndex(idx, path, { unique: false });
        });
      });
    };
    req.onsuccess = () => { _db = req.result; resolve(_db); };
    req.onerror = () => reject(Object.assign(req.error || new Error('open fail'), { code: 'DB_OPEN_FAIL' }));
    req.onblocked = () => reject(Object.assign(new Error('blocked'), { code: 'DB_BLOCKED' }));
  });
}

export function closeDb() { if (_db) { try { _db.close(); } catch (e) {} _db = null; } }

// 统一事务包装：tx(['records'], 'readwrite', (stores) => IDBRequest|Promise)
export async function tx(storeNames, mode, fn) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    let t;
    try { t = db.transaction(storeNames, mode); } catch (e) { reject(Object.assign(e, { code: 'DB_WRITE_FAIL' })); return; }
    const stores = {};
    storeNames.forEach((n) => { stores[n] = t.objectStore(n); });
    let result;
    let failed = null;
    t.oncomplete = () => resolve(result);
    t.onerror = () => { const e = t.error || new Error('tx error'); reject(Object.assign(e, { code: mapErr(e) })); };
    t.onabort = () => { const e = failed || t.error || new Error('tx abort'); reject(Object.assign(e, { code: mapErr(e) })); };
    try {
      const p = fn(stores, t);
      if (p && typeof p.then === 'function') {
        p.then((v) => { result = v; }).catch((e) => { failed = e; try { t.abort(); } catch (e2) {} reject(Object.assign(e, { code: mapErr(e) })); });
      } else result = p;
    } catch (e) { failed = e; try { t.abort(); } catch (e2) {} reject(Object.assign(e, { code: mapErr(e) })); }
  });
}

function mapErr(e) {
  const n = (e && e.name) || '';
  if (n === 'QuotaExceededError') return 'DB_QUOTA';
  if (n === 'ConstraintError') return 'CONFLICT';
  return 'DB_WRITE_FAIL';
}

export function reqOf(r) {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(Object.assign(r.error || new Error('req fail'), { code: 'DB_READ_FAIL' }));
  });
}

export async function getAll(storeName) { return tx([storeName], 'readonly', (s) => reqOf(s[storeName].getAll())); }
export async function getOne(storeName, key) { return tx([storeName], 'readonly', (s) => reqOf(s[storeName].get(key))); }
export async function putOne(storeName, val) { return tx([storeName], 'readwrite', (s) => reqOf(s[storeName].put(val))); }
export async function delOne(storeName, key) { return tx([storeName], 'readwrite', (s) => reqOf(s[storeName].delete(key))); }
export async function clearAll(storeNames) { return tx(storeNames, 'readwrite', (s) => { storeNames.forEach((n) => s[n].clear()); }); }
export async function count(storeName) { return tx([storeName], 'readonly', (s) => reqOf(s[storeName].count())); }

// 按索引范围查询
export async function getAllByIndex(storeName, indexName, range) {
  return tx([storeName], 'readonly', (s) => reqOf(s[storeName].index(indexName).getAll(range)));
}
export async function keysByStore(storeName) { return tx([storeName], 'readonly', (s) => reqOf(s[storeName].getAllKeys())); }
