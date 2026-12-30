import { effectiveCents } from '../records/records.js';
import { weekRange, td } from '../date.js';

export function monthProgress(list, month, budgetRow) {
  const b = Number(budgetRow && budgetRow.budgetCents) || 0;
  let spent = 0;
  list.forEach((r) => { if (r.ym === month && r.type === 'expense' && !r.refunded) spent += effectiveCents(r); });
  const pct = b > 0 ? (spent / b) * 100 : 0;
  const state = b <= 0 ? 'none' : spent > b ? 'over' : pct >= 80 ? 'near' : 'ok';
  return { budgetCents: b, spentCents: spent, pct, state };
}

export function catProgress(list, month, budgetRow, catOf) {
  const map = (budgetRow && budgetRow.cats) || {};
  const out = [];
  Object.keys(map).forEach((cid) => {
    const lim = Number(map[cid]) || 0;
    if (lim <= 0) return;
    let spent = 0;
    list.forEach((r) => { if (r.ym === month && r.type === 'expense' && !r.refunded && r.cat === cid) spent += effectiveCents(r); });
    const pct = (spent / lim) * 100;
    out.push({ catId: cid, name: catOf('expense', cid).name, limitCents: lim, spentCents: spent, pct, state: spent > lim ? 'over' : pct >= 80 ? 'near' : 'ok' });
  });
  return out.sort((a, b) => b.pct - a.pct);
}

export function goalProgress(list, month, budgetRow) {
  const target = Number(budgetRow && budgetRow.goalCents) || 0;
  let inc = 0, exp = 0;
  list.forEach((r) => { if (r.ym === month && !r.refunded) { if (r.type === 'income') inc += effectiveCents(r); else exp += effectiveCents(r); } });
  const saved = inc - exp;
  return { targetCents: target, savedCents: saved, pct: target > 0 ? Math.max(0, (saved / target) * 100) : 0, done: target > 0 && saved >= target };
}

export function dayBudget(list, todayStr, limitCents) {
  let spent = 0;
  list.forEach((r) => { if (r.date === todayStr && r.type === 'expense' && !r.refunded) spent += effectiveCents(r); });
  const pct = limitCents > 0 ? (spent / limitCents) * 100 : 0;
  return { limitCents: Number(limitCents) || 0, spentCents: spent, pct, state: !(limitCents > 0) ? 'none' : spent > limitCents ? 'over' : pct >= 80 ? 'near' : 'ok' };
}

export function weekBudget(list, todayStr, limitCents) {
  const wr = weekRange(todayStr);
  let spent = 0;
  list.forEach((r) => { if (r.date >= wr.start && r.date <= wr.end && r.type === 'expense' && !r.refunded) spent += effectiveCents(r); });
  const lim = Number(limitCents) || 0;
  return { ...wr, limitCents: lim, spentCents: spent, remainCents: Math.max(0, lim - spent), pct: lim > 0 ? (spent / lim) * 100 : 0, state: !(lim > 0) ? 'none' : spent > lim ? 'over' : 'ok' };
}
