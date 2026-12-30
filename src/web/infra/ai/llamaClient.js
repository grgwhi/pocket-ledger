import { ok, err, ERROR_TEXT } from '../../shared/result.js';
import { LIMITS } from '../../shared/constants.js';

// llama-server（OpenAI 兼容 /v1/chat/completions）客户端：统一超时 / 错误码
export function createLlamaClient(deps = {}) {
  const fetchFn = deps.fetch || (typeof fetch === 'function' ? fetch : null);
  return {
    async complete(cfg, messages, opts = {}) {
      if (!cfg || !cfg.enabled) return err('AI_DISABLED', ERROR_TEXT.AI_DISABLED);
      if (!fetchFn) return err('AI_UNSUPPORTED', ERROR_TEXT.AI_UNSUPPORTED);
      if (!cfg.baseUrl) return err('AI_NO_URL', ERROR_TEXT.AI_NO_URL);
      const timeout = Math.max(1000, Number(opts.timeoutMs || cfg.timeoutMs || LIMITS.aiTimeoutMs));
      const Ctl = typeof AbortController !== 'undefined' ? AbortController : null;
      const ctrl = Ctl ? new Ctl() : null;
      const timer = setTimeout(() => { try { ctrl && ctrl.abort(); } catch (e) {} }, timeout);
      const url = String(cfg.baseUrl).replace(/\/+$/, '') + '/v1/chat/completions';
      const body = {
        model: cfg.model || undefined, messages,
        temperature: opts.temperature != null ? opts.temperature : (cfg.temperature != null ? cfg.temperature : 0.3),
        max_tokens: opts.maxTokens || cfg.maxTokens || 512, stream: false,
      };
      try {
        const res = await fetchFn(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: ctrl ? ctrl.signal : undefined });
        clearTimeout(timer);
        if (!res.ok) return err('AI_HTTP', ERROR_TEXT.AI_HTTP + '（HTTP ' + res.status + '）');
        let j;
        try { j = await res.json(); } catch (e) { return err('AI_BAD_RESPONSE', ERROR_TEXT.AI_BAD_RESPONSE); }
        const text = j && j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
        if (!text) return err('AI_BAD_RESPONSE', ERROR_TEXT.AI_BAD_RESPONSE);
        return ok({ text: String(text), usage: j.usage || null });
      } catch (e) {
        clearTimeout(timer);
        const nm = e && e.name;
        if (nm === 'AbortError' || /abort/i.test(String(e))) return err('AI_TIMEOUT', ERROR_TEXT.AI_TIMEOUT);
        return err('AI_OFFLINE', ERROR_TEXT.AI_OFFLINE);
      }
    },
  };
}
