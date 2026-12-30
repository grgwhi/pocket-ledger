// 备份码：Base64(JSON)，带版本与校验
const VERSION = 2;
const b64 = {
  enc(str) {
    if (typeof btoa === 'function') {
      try { return btoa(unescape(encodeURIComponent(str))); } catch (e) { /* fallthrough */ }
    }
    return Buffer.from(str, 'utf8').toString('base64');
  },
  dec(b) {
    if (typeof atob === 'function') {
      try { return decodeURIComponent(escape(atob(b))); } catch (e) { /* fallthrough */ }
    }
    return Buffer.from(b, 'base64').toString('utf8');
  },
};

export function encodeBackup(payload) {
  const obj = { app: 'pocket-ledger', v: VERSION, at: Date.now(), data: payload };
  return b64.enc(JSON.stringify(obj));
}

export function decodeBackup(code) {
  const s = String(code || '').trim().replace(/\s+/g, '');
  if (!s || s.length > 2000000) return { ok: false, error: { code: 'BACKUP_TOO_LARGE', message: '备份码太大' } };
  let obj;
  try { obj = JSON.parse(b64.dec(s)); } catch (e) { return { ok: false, error: { code: 'BACKUP_INVALID', message: '备份码不正确或已损坏' } }; }
  if (!obj || obj.app !== 'pocket-ledger' || !obj.data) return { ok: false, error: { code: 'BACKUP_INVALID', message: '备份码不正确或已损坏' } };
  if (Number(obj.v) > VERSION) return { ok: false, error: { code: 'BACKUP_VERSION', message: '备份码来自更新版本，请先升级应用' } };
  return { ok: true, data: obj.data, meta: { v: obj.v, at: obj.at } };
}

// 合并策略：id 相同取 updatedAt 新者；无 id 用 dedupeKey 去重
export function mergeRecords(local, incoming, dedupeKey) {
  const byId = {}, byKey = {};
  local.forEach((r) => { byId[r.id] = r; byKey[dedupeKey(r)] = r.id; });
  let added = 0, merged = 0, skipped = 0;
  const out = local.slice();
  incoming.forEach((r) => {
    if (!r || !r.date || !r.cents) { skipped++; return; }
    if (byId[r.id]) {
      if ((r.updatedAt || 0) > (byId[r.id].updatedAt || 0)) { Object.assign(byId[r.id], r); merged++; }
      else skipped++;
      return;
    }
    const k = dedupeKey(r);
    if (byKey[k]) { skipped++; return; }
    out.push(r); byId[r.id] = r; byKey[k] = r.id; added++;
  });
  return { records: out, added, merged, skipped };
}
