import { toCents } from '../money.js';
import { normDate, isYmd } from '../date.js';
import { ok, err, ERROR_TEXT } from '../../shared/result.js';

// 校验草稿（不落库）
export function validate(draft) {
  if (!draft || typeof draft !== 'object') return err('INVALID_RECORD', ERROR_TEXT.INVALID_RECORD);
  if (draft.type !== 'expense' && draft.type !== 'income') return err('INVALID_TYPE', ERROR_TEXT.INVALID_TYPE);
  const c = draft.cents != null ? Number(draft.cents) : toCents(draft.amount);
  if (!(c > 0) || Math.abs(c - Math.round(c)) > 1e-6) return err('INVALID_AMOUNT', ERROR_TEXT.INVALID_AMOUNT);
  const date = draft.date || '';
  if (!isYmd(date)) return err('INVALID_DATE', ERROR_TEXT.INVALID_DATE);
  return ok(true);
}

export function uid(prefix = 'r') { return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

// 归一化：补全字段、金额以分为准、强制派生 ym
export function normalize(draft, ctx = {}) {
  const c = draft.cents != null ? Math.round(Number(draft.cents)) : toCents(draft.amount);
  const now = ctx.now || Date.now();
  const r = {
    id: draft.id || uid('r'),
    type: draft.type === 'income' ? 'income' : 'expense',
    cat: draft.cat || 'other',
    cents: c,
    amount: c / 100,
    date: normDate(draft.date) || (ctx.today || ''),
    ym: '',
    ts: Number(draft.ts) || now,
    note: String(draft.note || '').slice(0, 80),
    account: draft.account || '',
    member: draft.member || '我',
    aa: Math.max(1, Math.min(99, parseInt(draft.aa, 10) || 1)),
    refunded: !!draft.refunded,
    reimb: !!draft.reimb,
    tag: draft.tag || '',
    auto: !!draft.auto,
    catLearned: !!draft.catLearned,
    book: draft.book || ctx.book || 'b0',
    createdAt: Number(draft.createdAt) || now,
    updatedAt: now,
  };
  r.ym = r.date.slice(0, 7);
  return r;
}

// 去重键：导入账单/自动记账/备份合并用
export function dedupeKey(r) {
  return [r.date, r.type, r.cents, String(r.note || '').trim().slice(0, 16), r.account || ''].join('|');
}

// 统计口径：退款不计入
export function effectiveCents(r) { return r.refunded ? 0 : (r.cents != null ? r.cents : toCents(r.amount)); }
