import { ok, err, ERROR_TEXT } from '../../shared/result.js';
import { EVENTS } from '../bus.js';

export function createSettingsService({ settings, meta, bus, clock }) {
  let cache = null;
  async function load() {
    if (cache) return cache;
    const s = await settings.get();
    const m = await meta.all();
    const base = (s && s.ok ? s.data : {}) || {};
    const mv = (m && m.ok ? m.data : {}) || {};
    cache = Object.assign({}, base, {
      curBookId: mv.currentBookId || 'b0', agreed: !!mv.agreed, wallImage: mv.wallImage || '',
    });
    return cache;
  }
  return {
    async get() { return ok(await load()); },
    async patch(obj) {
      if (!obj || typeof obj !== 'object') return err('INVALID_ARG', ERROR_TEXT.INVALID_ARG);
      const s = await load();
      Object.assign(s, obj);
      const keys = Object.keys(obj);
      const plain = {}; keys.forEach((k) => { plain[k] = obj[k]; });
      const r = await settings.patch(plain);
      if (!r.ok) return r;
      bus.emit(EVENTS.SETTINGS, { keys });
      return ok(s);
    },
    async getMeta(key) { return meta.get(key); },
    async setMeta(key, val) { const r = await meta.set(key, val); if (r.ok) { if (cache && key === 'curBookId') cache.curBookId = val; if (cache && key === 'agreed') cache.agreed = !!val; if (cache && key === 'wallImage') cache.wallImage = val; } return r; },
    invalidate() { cache = null; },
  };
}

export function createUndoService({ backupRepo, clock, bus }) {
  return {
    async push(label) {
      // 撤回栈仅记录轻量快照元信息（真正的撤销由 BackupService.undoTo 处理）
      try {
        const list = await backupRepo.undoList();
        const rows = (list.ok ? list.data : []) || [];
        const seq = rows.reduce((m, r) => Math.max(m, r.seq || 0), 0) + 1;
        await backupRepo.undoPush({ seq, label: label || '数据修改', ts: clock.now(), payload: '' });
        await backupRepo.undoTrim(20);
        bus.emit(EVENTS.UNDO, { depth: Math.min(20, rows.length + 1) });
      } catch (e) {}
      return ok(true);
    },
    async list() { const r = await backupRepo.undoList(); return ok(((r.ok ? r.data : []) || []).sort((a, b) => a.seq - b.seq)); },
  };
}
