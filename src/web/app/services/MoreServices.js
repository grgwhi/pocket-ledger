import { ok, err, ERROR_TEXT, textOf } from '../../shared/result.js';
import { EVENTS } from '../bus.js';
import { encodeBackup, decodeBackup, mergeRecords } from '../../domain/backup/backup.js';
import { dedupeKey, normalize } from '../../domain/records/records.js';
import { recordsToCsv, draftFromText } from '../../domain/import/import.js';
import { bodyClasses, wallpaperCss, THEMES, THEME_IDS, UI_STYLES, UI_STYLE_IDS, SPLASH_STYLES, SPLASH_STYLE_IDS, SPLASH_SPEEDS, SPLASH_SPEED_IDS, splashLocalConfig, SPLASH_LS_KEY } from '../../domain/appearance/appearance.js';
import { buildPrompt, localSummary, cleanAnswer } from '../../domain/ai/ai.js';

/* ---------------- 备份 / 快照 ---------------- */
export function createBackupService({ records, backupRepo, settings, clock, bus, undo }) {
  async function allRecords() { const r = await records.all(); return r.ok ? r.data || [] : []; }
  return {
    async exportJson() {
      const s = (await settings.get()).data;
      const data = { records: await allRecords(), settings: s, at: clock.now() };
      return ok(encodeBackup(data));
    },
    async importBackupCode(code) {
      const d = decodeBackup(code);
      if (!d.ok) return d;
      const incoming = (d.data.records || []).map((r) => normalize(r, { now: clock.now(), today: clock.today() }));
      const local = await allRecords();
      const m = mergeRecords(local, incoming, dedupeKey);
      if (undo) await undo.push('合并导入备份（+' + m.added + '）');
      const w = await records.bulkPut(m.records.filter((r) => !local.some((l) => l.id === r.id) || true));
      if (!w.ok) return w;
      bus.emit(EVENTS.RECORDS, { op: 'import' });
      bus.emit(EVENTS.IMPORT_DONE, { added: m.added, merged: m.merged, skipped: m.skipped });
      return ok({ added: m.added, merged: m.merged, skipped: m.skipped });
    },
    async exportCsv(query, catOf) {
      const r = await records.list(Object.assign({ pageSize: 200 }, query || {}));
      const rows = r.ok ? r.data.items : [];
      const csv = recordsToCsv(rows, catOf);
      return ok({ csv, name: '口袋账本-' + clock.today() + '.csv' });
    },
    async takeSnapshot(force) {
      const today = clock.today();
      const exists = (await backupRepo.snapsList()).data || [];
      if (!force && exists.some((s) => s.date === today)) return ok({ skipped: true });
      const snap = { date: today, ts: clock.now(), payload: JSON.stringify({ records: await allRecords() }) };
      const p = await backupRepo.snapPut(snap);
      // 只保留最近 7 天
      const all = (await backupRepo.snapsList()).data || [];
      all.sort((a, b) => String(a.date).localeCompare(String(b.date)));
      while (all.length > 7) { const old = all.shift(); await backupRepo.snapDelete(old.date); }
      return p.ok ? ok({ date: today }) : p;
    },
    async snapshots() { const r = await backupRepo.snapsList(); return ok(((r.ok ? r.data : []) || []).sort((a, b) => String(b.date).localeCompare(String(a.date)))); },
    async restore(date) {
      const all = (await backupRepo.snapsList()).data || [];
      const snap = all.find((s) => s.date === date);
      if (!snap) return err('NOT_FOUND', ERROR_TEXT.NOT_FOUND);
      let payload; try { payload = JSON.parse(snap.payload); } catch (e) { return err('BACKUP_INVALID', '快照损坏'); }
      const rs = payload.records || [];
      const w = await records.bulkReplace(rs, (await allRecords()).map((r) => r.id));
      if (!w.ok) return w;
      if (undo) await undo.push('恢复快照 ' + date);
      bus.emit(EVENTS.RECORDS, { op: 'restore' });
      return ok({ restored: rs.length });
    },
    async parseCsvText(text) { return ok(draftFromText(text, clock.today())); },
  };
}

/* ---------------- 外观 / 隐私 ---------------- */
// 开屏风格/时长落到 html 类，并写一份 localStorage 给启动首帧用
function applySplash(style, speed) {
  try {
    const cfg = splashLocalConfig({ splashStyle: style, splashSpeed: speed });
    const h = document.documentElement;
    if (h) {
      SPLASH_STYLE_IDS.forEach((id) => h.classList.remove('sp-' + id));
      SPLASH_SPEED_IDS.forEach((id) => h.classList.remove('spd-' + id));
      h.classList.add('sp-' + cfg.style);
      h.classList.add('spd-' + cfg.speed);
    }
    if (typeof localStorage !== 'undefined') localStorage.setItem(SPLASH_LS_KEY, JSON.stringify(cfg));
    if (typeof window !== 'undefined') window.__splashCfg = cfg;
  } catch (e) {}
}

export function createAppearanceService({ settings, bus, clock }) {
  return {
    themes: () => ok(THEMES),
    async current() { const s = (await settings.get()).data; return ok({ theme: s.theme || 'rock', wallpaper: s.wallpaper || 'w0', wallImage: s.wallImage || '', glass: s.glass !== false, edgeblur: s.edgeblur !== false, smooth: !!s.smooth, hide: !!s.hide, uiStyle: s.uiStyle || 'classic', eb: s.eb || { blur: 18, alpha: 0, size: 170 } }); },
    async setTheme(id) { const r = await settings.patch({ theme: id }); if (r.ok) bus.emit(EVENTS.THEME, { theme: id }); return r; },
    async setWallpaper(wp) { const r = await settings.patch({ wallpaper: wp }); return r; },
    async setEffects(patch) { const r = await settings.patch(patch); return r; },
    async setWallImage(dataUrl) { return settings.setMeta('wallImage', dataUrl || ''); },
    async setHide(v) { return settings.patch({ hide: !!v }); },
    uiStyles: () => ok(UI_STYLES),
    async setUiStyle(id) {
      if (UI_STYLE_IDS.indexOf(id) < 0) return err('INVALID_ARG', '未知的界面风格');
      const r = await settings.patch({ uiStyle: id });
      if (r.ok) bus.emit(EVENTS.THEME, { uiStyle: id });
      return r;
    },
    splashStyles: () => ok(SPLASH_STYLES),
    splashSpeeds: () => ok(SPLASH_SPEEDS),
    async setSplash(style, speed) {
      if (SPLASH_STYLE_IDS.indexOf(style) < 0) return err('INVALID_ARG', '未知的开屏风格');
      if (SPLASH_SPEED_IDS.indexOf(speed) < 0) return err('INVALID_ARG', '未知的开屏时长');
      const r = await settings.patch({ splashStyle: style, splashSpeed: speed });
      if (r.ok) { applySplash(style, speed); bus.emit(EVENTS.THEME, { splashStyle: style, splashSpeed: speed }); }
      return r;
    },
    applyToBody(st, doc) {
      applySplash(st && st.splashStyle, st && st.splashSpeed);
      const body = (doc || (typeof document !== 'undefined' ? document.body : null));
      if (!body) return;
      THEME_IDS.forEach((id) => body.classList.remove('theme-' + id));
      UI_STYLE_IDS.forEach((id) => body.classList.remove('ui-' + id));
      ['theme-paper', 'theme-cool', 'theme-nebula', 'theme-aurora', 'theme-steel', 'theme-cream', 'wall-img', 'wall-custom', 'noglass', 'edgeblur', 'smooth'].forEach((c) => body.classList.remove(c));
      bodyClasses(st).forEach((c) => body.classList.add(c));
      const css = wallpaperCss(st.wallpaper, st.wallImage, (st.theme || 'rock') !== 'paper');
      if (css) body.style.setProperty('background', css, 'important'); else body.style.removeProperty('background');
    },
  };
}

export function createPrivacyService({ settings, bus }) {
  const enc = (pin) => { const s = 'ledger_salt_' + pin; let out = ''; for (let i = 0; i < s.length; i++) out += String.fromCharCode(s.charCodeAt(i) ^ 0x5a); return btoa(out); };
  const dec = (e) => { try { const s = atob(e); let out = ''; for (let i = 0; i < s.length; i++) out += String.fromCharCode(s.charCodeAt(i) ^ 0x5a); return out.replace('ledger_salt_', ''); } catch (x) { return ''; } };
  return {
    async hasPin() { return ok(!!((await settings.get()).data.pin || '')); },
    async setPin(pin) { if (!/^\d{4}$/.test(String(pin))) return err('INVALID_ARG', '请输入 4 位数字'); return settings.patch({ pin: enc(pin) }); },
    async clearPin() { return settings.patch({ pin: '' }); },
    async verify(pin) { const s = (await settings.get()).data; if (!s.pin) return ok(true); const v = dec(s.pin) === String(pin); return v ? ok(true) : err('NATIVE_DENIED', '密码不正确'); },
    async setHide(v) { return settings.patch({ hide: !!v }); },
    async hasAgreed() { const s = (await settings.get()).data; return ok(!!s.agreed); },
    async agree() { return settings.setMeta('agreed', true); },
  };
}

/* ---------------- AI ---------------- */
export function createAiService({ settings, analytics, llama, category, bus }) {
  const cache = new Map();
  return {
    async status() { const s = (await settings.get()).data; const ai = s.ai || {}; return ok({ enabled: !!ai.enabled, baseUrl: ai.baseUrl || '', model: ai.model || '' }); },
    async configure(patch) {
      const s = (await settings.get()).data;
      const ai = Object.assign({ enabled: false, baseUrl: 'http://127.0.0.1:8080', model: '', timeoutMs: 20000, temperature: 0.3, maxTokens: 512 }, s.ai || {}, patch || {});
      const r = await settings.patch({ ai });
      return r.ok ? ok(ai) : r;
    },
    async testConnection() { const s = (await settings.get()).data; const cfg = Object.assign({ enabled: true }, s.ai || {}); const t0 = Date.now(); const r = await llama.complete(cfg, [{ role: 'user', content: 'hi' }], { timeoutMs: 5000, maxTokens: 8 }); return r.ok ? ok({ ok: true, latencyMs: Date.now() - t0 }) : r; },
    async analyze(ym, question, catOf) {
      const s = (await settings.get()).data; const ai = s.ai || {};
      const sum = (await analytics.monthSummary(ym)).data;
      const cats = (await analytics.byCategory(ym, 'expense', catOf)).data;
      const fallback = { ok: false, data: { text: localSummary(ym, sum, cats), source: 'local' }, error: null };
      if (!ai.enabled) return Object.assign({}, fallback, { error: { code: 'AI_DISABLED', message: ERROR_TEXT.AI_DISABLED } });
      const key = ym + '|' + (question || '');
      if (cache.has(key)) return cache.get(key);
      const r = await llama.complete(ai, buildPrompt(ym, sum, cats, question));
      let out;
      if (r.ok) out = { ok: true, data: { text: cleanAnswer(r.data.text), source: 'ai', usage: r.data.usage || null }, error: null };
      else out = { ok: false, data: { text: localSummary(ym, sum, cats), source: 'local' }, error: r.error };
      if (out.ok) cache.set(key, out);
      return out;
    },
    clearCache() { cache.clear(); },
  };
}

/* ---------------- 自动记账 ---------------- */
export function createAutoImportService({ native, records, settings, bus, clock, plans }) {
  return {
    async status() { const s = (await settings.get()).data; const a = await native.hasNotificationAccess(); const b = await native.isAutoListenerAlive(); return ok({ hasAccess: !!a.data, alive: !!b.data, apps: (s.apps || {}) }); },
    async setAppFilter(apps) { const r = await settings.patch({ apps: apps || {} }); native.setAutoApps(JSON.stringify(apps || {})); return r; },
    async lookup(note, type) {
      const nk = String(note || '').trim().slice(0, 24);
      if (!nk) return ok(null);
      const row = (await plans.list('autoCat')).data || [];
      const hit = row.find((x) => x.key === nk);
      return ok(hit ? (type === 'income' ? hit.income : hit.expense) : null);
    },
    async learn(note, type, cat) {
      const nk = String(note || '').trim().slice(0, 24);
      if (!nk || !cat) return ok(false);
      const row = ((await plans.list('autoCat')).data || []).find((x) => x.key === nk) || { key: nk, hit: 0 };
      if (type === 'income') row.income = cat; else row.expense = cat;
      row.hit = (row.hit || 0) + 1; row.updatedAt = clock.now();
      await plans.put('autoCat', row);
      return ok(true);
    },
    async apply(list) {
      if (!Array.isArray(list) || !list.length) return ok({ applied: 0 });
      const drafts = [];
      for (const n of list) {
        const note = String(n.note || n.title || '').slice(0, 60);
        const t = n.type === 'income' ? 'income' : 'expense';
        // 原生 pending 用 amount（元），这里统一转整数分
        const cents = n.cents != null ? Math.round(Number(n.cents)) : Math.round(Number(n.amount) * 100);
        if (!(cents > 0)) continue;
        const learned = (await this.lookup(note, t)) || (await this.lookup(n.note || n.title, t));
        let cat = n.cat || learned;
        if (!cat) { const r = await this.lookup(note.slice(0, 12), t); cat = r.data || (t === 'income' ? 'otherin' : 'other'); }
        drafts.push({ type: t, cat, cents, date: n.date || clock.today(), note, account: n.account || '', member: '我', aa: 1, auto: true, catLearned: !!learned });
      }
      const r = await records.bulkCreate(drafts, { dedupe: true });
      if (r.ok) bus.emit(EVENTS.AUTO_IMPORT, { count: r.data.added });
      return r.ok ? ok({ applied: r.data.added, failed: r.data.failed }) : r;
    },
    async consumePending() {
      const r = await native.consumePending();
      const list = r.ok && Array.isArray(r.data) ? r.data : (r.ok && r.data && Array.isArray(r.data.records) ? r.data.records : []);
      if (!list.length) return ok({ applied: 0 });
      return this.apply(list);
    },
    async debug() { const r = await native.getAutoDebug(); return ok(r.ok ? r.data : ''); },
    async clearDebug() { return native.clearAutoDebug(); },
  };
}

/* ---------------- 更新 ---------------- */
export function createUpdateService({ native, settings, bus, clock }) {
  let state = { status: 'idle', percent: 0, latest: null, error: null, path: '', source: '', checkedAt: 0 };
  const emit = () => bus.emit(EVENTS.UPDATE_STATE, Object.assign({}, state));
  const DEFAULT_GH = 'https://github.com/grgwhi/pocket-ledger/releases/latest/download/update.json';
  const DEFAULT_GITEE = 'https://gitee.com/kak007/pocket-ledger/raw/master/update.json';
  const CHECK_TTL = 6 * 3600 * 1000; // 6 小时内不重复联网检查

  async function urls() {
    const s = (await settings.get()).data;
    const gh = (s.updGh || DEFAULT_GH).trim();
    const gitee = (s.updGitee || DEFAULT_GITEE).trim();
    return (s.updSrc || 'gh') === 'gitee' ? [gitee, gh] : [gh, gitee];
  }
  function parseManifest(raw) {
    let j;
    try { j = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch (e) { return null; }
    if (!j || typeof j !== 'object') return null;
    const code = Number(j.versionCode);
    if (!isFinite(code) || code <= 0) return null;
    return {
      code, name: String(j.versionName || (String(Math.floor(code)) + '.0')),
      size: Number(j.size) || 0, sha256: String(j.sha256 || ''),
      apk: String(j.apk || ''), apkGitee: String(j.apkGitee || ''),
      page: String(j.page || ''), notes: Array.isArray(j.notes) ? j.notes : [], date: String(j.date || ''),
    };
  }

  return {
    state: () => Object.assign({}, state),
    async version() { const n = await native.getVersionName(); const c = await native.getVersionCode(); return ok({ name: n.data, code: c.data }); },

    /** 检查更新：主源失败自动切备源；非 force 且 6 小时内查过直接返回缓存 */
    async check(opts) {
      const silent = !!(opts && opts.silent);
      const force = !!(opts && opts.force);
      const s = (await settings.get()).data;
      const cur = Number((await native.getVersionCode()).data) || 0;
      const lastAt = Number(s.updLastCheck) || 0;
      if (!force && state.latest && lastAt && Date.now() - lastAt < CHECK_TTL && state.checkedAt === lastAt) {
        return ok({ hasNew: Number(state.latest.code) > cur, latest: state.latest, currentCode: cur, cached: true, source: state.source });
      }
      state = Object.assign({}, state, { status: 'checking', error: null }); emit();
      const list = await urls();
      let lastErr = null, j = null, used = '', lastRaw = '';
      for (let i = 0; i < list.length; i++) {
        const r = await native.checkUpdate(list[i]);
        if (!r.ok) { lastErr = r.error; if (r.error && r.error.code === 'NATIVE_TIMEOUT') lastErr = { code: 'UPDATE_NO_NET', message: ERROR_TEXT.UPDATE_NO_NET }; continue; }
        lastRaw = r.data || '';
        j = parseManifest(lastRaw);
        if (j) { used = list[i]; break; }
        lastErr = { code: 'UPDATE_BAD_JSON', message: ERROR_TEXT.UPDATE_BAD_JSON };
      }
      if (!j) {
        const e = lastErr || { code: 'UPDATE_NO_NET', message: ERROR_TEXT.UPDATE_NO_NET };
        state = Object.assign({}, state, { status: 'fail', error: e }); emit();
        return err(e.code, e.message, lastRaw ? lastRaw.slice(0, 120) : undefined);
      }
      const hasNew = j.code > cur;
      const now = clock.now();
      state = Object.assign({}, state, { status: hasNew ? 'ready' : 'idle', latest: j, error: null, hasNew, source: used, checkedAt: now });
      emit();
      try { await settings.patch({ updLastCheck: now, updLastCode: j.code }); } catch (e) {}
      return ok({ hasNew, latest: j, currentCode: cur, cached: false, source: used, silent });
    },

    /** 下载更新包：主源失败自动切镜像；带进度回调 */
    async download(onProgress) {
      if (!state.latest) return err('NOT_FOUND', '请先检查更新');
      const a = state.latest;
      const urls2 = [a.apk, a.apkGitee].filter(Boolean);
      if (!urls2.length) return err('UPDATE_DOWNLOAD_FAIL', '更新清单里没有安装包地址');
      state = Object.assign({}, state, { status: 'downloading', percent: 0, error: null }); emit();
      let lastErr = null;
      for (let i = 0; i < urls2.length; i++) {
        const r = await native.downloadUpdate(urls2[i], a.file || ('pocket-ledger-v' + a.name + '.apk'), {
          onProgress: (pct) => { state = Object.assign({}, state, { percent: pct }); emit(); if (typeof onProgress === 'function') { try { onProgress(pct); } catch (e) {} } },
        });
        if (r.ok) { state = Object.assign({}, state, { status: 'downloaded', percent: 100, path: r.data || '' }); emit(); return ok(r.data); }
        lastErr = r.error;
      }
      state = Object.assign({}, state, { status: 'fail', error: lastErr }); emit();
      return err((lastErr && lastErr.code) || 'UPDATE_DOWNLOAD_FAIL', (lastErr && lastErr.message) || ERROR_TEXT.UPDATE_DOWNLOAD_FAIL);
    },

    async install() {
      const path = state.path;
      if (!path) return err('NOT_FOUND', '尚未下载更新包');
      const r = await native.installUpdate(path);
      state = Object.assign({}, state, { status: r.ok ? 'installing' : 'fail', error: r.ok ? null : r.error }); emit();
      return r;
    },
  };
}
