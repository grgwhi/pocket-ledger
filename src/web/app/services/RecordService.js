import { ok, err, ERROR_TEXT } from '../../shared/result.js';
import { validate, normalize, dedupeKey } from '../../domain/records/records.js';
import { EVENTS } from '../bus.js';

export function createRecordService({ records, settings, clock, bus, undo }) {
  async function curBookId() {
    const s = await settings.get();
    if (s && s.curBookId) return s.curBookId;
    return 'b0';
  }
  const svc = {
    async list(query = {}) {
      const r = await records.list(query);
      if (!r.ok) return r;
      return r;
    },
    async get(id) {
      const r = await records.get(id);
      if (!r.ok) return r;
      if (!r.data) return err('NOT_FOUND', ERROR_TEXT.NOT_FOUND);
      return ok(r.data);
    },
    async create(draft) {
      const v = validate(draft);
      if (!v.ok) return v;
      const rec = normalize(draft, { now: clock.now(), today: clock.today(), book: draft.book || await curBookId() });
      if (undo) await undo.push('新增 1 笔记录');
      const w = await records.put(rec);
      if (!w.ok) return w;
      bus.emit(EVENTS.RECORDS, { ids: [rec.id], op: 'create' });
      return ok(rec);
    },
    async update(id, patch) {
      const cur = await records.get(id);
      if (!cur.ok) return cur;
      if (!cur.data) return err('NOT_FOUND', ERROR_TEXT.NOT_FOUND);
      const merged = Object.assign({}, cur.data, patch || {}, { updatedAt: clock.now() });
      const v = validate(merged);
      if (!v.ok) return v;
      merged.cents = merged.cents != null ? Math.round(Number(merged.cents)) : merged.cents;
      merged.amount = merged.cents / 100;
      merged.ym = merged.date.slice(0, 7);
      if (undo) await undo.push('修改 1 笔记录');
      const w = await records.put(merged);
      if (!w.ok) return w;
      bus.emit(EVENTS.RECORDS, { ids: [id], op: 'update' });
      return ok(merged);
    },
    async remove(id) {
      const cur = await records.get(id);
      if (!cur.ok) return cur;
      if (!cur.data) return err('NOT_FOUND', ERROR_TEXT.NOT_FOUND);
      if (undo) await undo.push('删除 1 笔记录');
      const d = await records.delete(id);
      if (!d.ok) return d;
      bus.emit(EVENTS.RECORDS, { ids: [id], op: 'delete' });
      return ok(cur.data);
    },
    async bulkCreate(list, opts = {}) {
      if (!Array.isArray(list)) return err('INVALID_ARG', ERROR_TEXT.INVALID_ARG);
      const added = []; const failed = [];
      const book = await curBookId();
      const now = clock.now(); const today = clock.today();
      const exist = opts.dedupe ? (await records.all()).data || [] : [];
      const keys = new Set(exist.map(dedupeKey));
      const toPut = [];
      list.forEach((d, idx) => {
        const v = validate(d);
        if (!v.ok) { failed.push({ index: idx, error: v.error }); return; }
        const rec = normalize(d, { now, today, book: d.book || book });
        if (opts.dedupe) { const k = dedupeKey(rec); if (keys.has(k)) { failed.push({ index: idx, error: { code: 'CONFLICT', message: '重复' } }); return; } keys.add(k); }
        toPut.push(rec); added.push(rec);
      });
      if (toPut.length) {
        if (undo) await undo.push('批量新增 ' + toPut.length + ' 笔');
        const w = await records.bulkPut(toPut);
        if (!w.ok) return w;
        bus.emit(EVENTS.RECORDS, { ids: toPut.map((r) => r.id), op: 'bulk' });
      }
      return ok({ added: added.length, failed });
    },
    async search(kw) { return svc.list({ q: kw, pageSize: 60 }); },
    async all() { return records.all(); },
  };
  return svc;
}
