export function createBus() {
  const map = {};
  return {
    on(evt, fn) { (map[evt] = map[evt] || []).push(fn); return () => { const a = map[evt]; const i = a.indexOf(fn); if (i >= 0) a.splice(i, 1); }; },
    emit(evt, payload) {
      (map[evt] || []).slice().forEach((fn) => { try { fn(payload); } catch (e) { /* 事件回调不抛 */ } });
      (map['*'] || []).slice().forEach((fn) => { try { fn(evt, payload); } catch (e) {} });
    },
    clear() { Object.keys(map).forEach((k) => { delete map[k]; }); },
  };
}

export const EVENTS = {
  RECORDS: 'records:changed', BUDGET: 'budget:changed', SETTINGS: 'settings:changed', THEME: 'theme:changed',
  AUTO_IMPORT: 'autoimport:applied', IMPORT_DONE: 'import:done', UPDATE_STATE: 'update:state', UNDO: 'undo:changed',
  ERROR_TOAST: 'error:toast', TOAST: 'toast',
};
