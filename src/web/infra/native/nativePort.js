import { ok, err, ERROR_TEXT } from '../../shared/result.js';
import { LIMITS } from '../../shared/constants.js';

const has = (name) => typeof window !== 'undefined' && window.LedgerNative && typeof window.LedgerNative[name] === 'function';

function call(name, args = []) {
  if (!has(name)) return { ok: false, error: { code: 'NATIVE_UNAVAILABLE', message: ERROR_TEXT.NATIVE_UNAVAILABLE } };
  try { const v = window.LedgerNative[name].apply(window.LedgerNative, args); return { ok: true, data: v === undefined ? null : v }; }
  catch (e) { return { ok: false, error: { code: 'NATIVE_UNAVAILABLE', message: String(e && e.message || e) } }; }
}

/**
 * 等待原生回调（可同时监听失败回调）。
 * 回调签名按 MainActivity 实际调用：__updateCheck(err, body) / __photoOCRResult(text) /
 * __updateReady(path) / __updateFail(msg) / __updateInstallState(state, msg) / __updateProgress(pct, got, total)
 * 返回 { ok, args:[...], data: args.length>1 ? args : args[0] }
 */
export function awaitCallback(fnName, timeoutMs, invoke, failName) {
  return new Promise((resolve) => {
    let done = false;
    const prev = window[fnName];
    const prevFail = failName ? window[failName] : undefined;
    const timer = setTimeout(() => finish({ ok: false, args: [], error: { code: 'NATIVE_TIMEOUT', message: ERROR_TEXT.NATIVE_TIMEOUT } }), timeoutMs || LIMITS.nativeTimeoutMs);
    function finish(r) {
      if (done) return; done = true; clearTimeout(timer);
      if (prev === undefined) { try { delete window[fnName]; } catch (e) { window[fnName] = prev; } } else window[fnName] = prev;
      if (failName) { if (prevFail === undefined) { try { delete window[failName]; } catch (e) { window[failName] = prevFail; } } else window[failName] = prevFail; }
      resolve(r);
    }
    window[fnName] = (...args) => {
      finish({ ok: true, args, data: args.length > 1 ? args : args[0], error: null });
      if (typeof prev === 'function') { try { prev(...args); } catch (e) {} }
    };
    if (failName) {
      window[failName] = (...args) => {
        finish({ ok: false, args, data: null, error: { code: 'NATIVE_FAIL', message: String(args[0] || ERROR_TEXT.UNKNOWN) } });
        if (typeof prevFail === 'function') { try { prevFail(...args); } catch (e) {} }
      };
    }
    const r = invoke ? invoke() : ok(null);
    if (r && r.ok === false) finish(Object.assign({ args: [], data: null }, r));
  });
}

export function createNativePort() {
  const p = {
    available: (name) => has(name),
    call,
    toast(msg) { const r = call('toast', [String(msg || '')]); if (!r.ok) return r; return ok(true); },
    saveCsv(name, content) { return call('saveCsv', [name, content]); },
    backupCsv(name, content) { return call('backupCsv', [name, content]); },
    openUrl(url) {
      const r = call('openUrl', [url]);
      if (r.ok) return r;
      try { if (typeof window !== 'undefined' && window.open) { window.open(url, '_blank'); return ok(true); } } catch (e) {}
      return r;
    },
    setBackIntercept(on) { return call('setBackIntercept', [!!on]); },
    setSummary(json) { return call('setSummary', [typeof json === 'string' ? json : JSON.stringify(json)]); },
    setAutoApps(json) { return call('setAutoApps', [typeof json === 'string' ? json : JSON.stringify(json)]); },
    setAppearance(iconIdx, nameIdx) { return call('setAppearance', [iconIdx, nameIdx]); },
    getAppearance() { return call('getAppearance'); },
    getVersionName() { const r = call('getVersionName'); return r.ok ? r : ok('0.0'); },
    getVersionCode() { const r = call('getVersionCode'); return r.ok ? ok(Number(r.data) || 0) : ok(0); },
    quitApp() { return call('quitApp'); },
    hasNotificationAccess() { const r = call('hasNotificationAccess'); return r.ok ? ok(!!r.data) : ok(false); },
    isAutoListenerAlive() { const r = call('isAutoListenerAlive'); return r.ok ? ok(!!r.data) : ok(false); },
    openNotificationAccess() { return call('openNotificationAccess'); },
    openAutoStart() { return call('openAutoStart'); },
    getAutoDebug() { const r = call('getAutoDebug'); return r.ok ? ok(r.data || '') : ok(''); },
    clearAutoDebug() { return call('clearAutoDebug'); },
    getClipboard() { const r = call('getClipboard'); return r.ok ? ok(String(r.data || '')) : ok(''); },
    printLedger(arg) { return call('printLedger', [typeof arg === 'string' ? arg : JSON.stringify(arg)]); },
    getLastBackupDate() { const r = call('getLastBackupDate'); return r.ok ? r : ok(''); },

    // consumePending 是同步返回 JSON 字符串（不是回调）
    async consumePending() {
      const r = call('consumePending');
      if (!r.ok) return r;
      let list = [];
      try {
        const j = JSON.parse(r.data || '[]');
        list = Array.isArray(j) ? j : (j && Array.isArray(j.records) ? j.records : []);
      } catch (e) { list = []; }
      return ok(list);
    },

    // OCR 成功回调 __photoOCRResult(text)，失败回调 __photoOCRFail(msg)
    async ocrImage(dataUrl) {
      const r = await awaitCallback('__photoOCRResult', 60000, () => call('ocrImage', [dataUrl]), '__photoOCRFail');
      if (!r.ok) return err(r.error && r.error.code === 'NATIVE_TIMEOUT' ? 'OCR_FAIL' : 'OCR_FAIL', (r.error && r.error.message) || ERROR_TEXT.OCR_FAIL);
      const text = Array.isArray(r.args) ? r.args[0] : r.data;
      if (!text) return err('OCR_EMPTY', ERROR_TEXT.OCR_EMPTY);
      return ok(String(text));
    },

    // 更新检查回调：window.__updateCheck(err, body) —— 第一参是错误信息，第二参是 JSON 文本
    async checkUpdate(url) {
      const r = await awaitCallback('__updateCheck', 20000, () => call('checkUpdate', [url]));
      if (!r.ok) return err(r.error && r.error.code === 'NATIVE_TIMEOUT' ? 'UPDATE_NO_NET' : r.error.code, (r.error && r.error.message) || ERROR_TEXT.UPDATE_NO_NET);
      const a = Array.isArray(r.args) ? r.args : [r.data];
      const e = a[0] || ''; const body = a[1] == null ? '' : String(a[1]);
      if (e) return err('UPDATE_NO_NET', String(e));
      if (!body) return err('UPDATE_NO_NET', ERROR_TEXT.UPDATE_NO_NET);
      return ok(body);
    },

    // 下载：成功 __updateReady(path)，失败 __updateFail(msg)，进度 __updateProgress(pct, got, total)
    async downloadUpdate(url, name, opts = {}) {
      const prevProg = window.__updateProgress;
      window.__updateProgress = (...args) => {
        if (typeof opts.onProgress === 'function') { try { opts.onProgress(Math.max(0, Math.min(100, Number(args[0]) || 0))); } catch (e) {} }
        if (typeof prevProg === 'function') { try { prevProg(...args); } catch (e) {} }
      };
      const r = await awaitCallback('__updateReady', 300000, () => call('downloadUpdate', [url, name]), '__updateFail');
      if (prevProg === undefined) { try { delete window.__updateProgress; } catch (e) { window.__updateProgress = prevProg; } } else window.__updateProgress = prevProg;
      if (!r.ok) return err('UPDATE_DOWNLOAD_FAIL', (r.error && r.error.message) || ERROR_TEXT.UPDATE_DOWNLOAD_FAIL);
      return ok(Array.isArray(r.args) ? r.args[0] : r.data);
    },

    // 安装：回调 __updateInstallState(state, msg)
    async installUpdate(path) {
      const r = await awaitCallback('__updateInstallState', 60000, () => call('installUpdate', [path]));
      if (!r.ok) return err('UPDATE_INSTALL_FAIL', (r.error && r.error.message) || ERROR_TEXT.UPDATE_INSTALL_FAIL);
      const a = Array.isArray(r.args) ? r.args : [r.data];
      const st = String(a[0] || ''); const msg = String(a[1] || '');
      if (st === 'ok' || st === 'need_perm') return ok(st);
      return err('UPDATE_INSTALL_FAIL', msg || ERROR_TEXT.UPDATE_INSTALL_FAIL);
    },
  };
  return p;
}
