import { effectiveCents } from '../records/records.js';
import { shiftMonth, daysInMonth, weekRange, parseYmd } from '../date.js';

const sum = (arr, f) => arr.reduce((a, x) => a + f(x), 0);

export function monthSummary(list, month, prevList) {
  const cur = list.filter((r) => r.ym === month);
  let expCents = 0, incCents = 0, expN = 0, incN = 0;
  cur.forEach((r) => {
    if (r.refunded) return;
    if (r.type === 'expense') { expCents += effectiveCents(r); expN++; }
    else { incCents += effectiveCents(r); incN++; }
  });
  let prevNet = 0;
  if (prevList) {
    let pe = 0, pi = 0;
    prevList.forEach((r) => { if (r.refunded) return; if (r.type === 'expense') pe += effectiveCents(r); else pi += effectiveCents(r); });
    prevNet = pi - pe;
  }
  const netCents = incCents - expCents;
  return {
    ym: month, expCents, incCents, netCents, expN, incN, totalN: expN + incN,
    deltaCents: prevList ? netCents - prevNet : 0,
    deltaDir: prevList ? (netCents >= prevNet ? 'up' : 'down') : 'none',
  };
}

export function byCategory(list, month, type, catOf) {
  const m = {};
  list.forEach((r) => {
    if (r.ym !== month || r.type !== type || r.refunded) return;
    m[r.cat] = (m[r.cat] || 0) + effectiveCents(r);
  });
  let total = 0; Object.keys(m).forEach((k) => { total += m[k]; });
  if (!total) total = 1;
  return Object.keys(m).map((id) => {
    const c = catOf(type, id);
    return { catId: id, name: c.name, emo: c.emo, cents: m[id], pct: (m[id] / total) * 100 };
  }).sort((a, b) => b.cents - a.cents);
}

export function heat(list, month) {
  const days = daysInMonth(month);
  const dayExp = {};
  list.forEach((r) => { if (r.ym === month && r.type === 'expense' && !r.refunded) dayExp[r.date] = (dayExp[r.date] || 0) + effectiveCents(r); });
  let max = 1; Object.keys(dayExp).forEach((k) => { if (dayExp[k] > max) max = dayExp[k]; });
  const out = [];
  for (let d = 1; d <= days; d++) {
    const ds = month + '-' + String(d).padStart(2, '0');
    const cents = dayExp[ds] || 0;
    const ratio = cents / max;
    out.push({ d, date: ds, cents, ratio, level: cents ? Math.min(4, Math.ceil(ratio * 4)) : 0 });
  }
  return { days: out, firstWeekday: parseYmd(month + '-01').getDay(), maxCents: max, activeDays: Object.keys(dayExp).length };
}

export function trend(list, from, to, granularity) {
  const buckets = {};
  list.forEach((r) => {
    if (r.date < from || r.date > to || r.refunded) return;
    let key = r.date;
    if (granularity === 'month') key = r.ym;
    else if (granularity === 'week') key = weekRange(r.date).start;
    if (!buckets[key]) buckets[key] = { key, expCents: 0, incCents: 0 };
    if (r.type === 'expense') buckets[key].expCents += effectiveCents(r); else buckets[key].incCents += effectiveCents(r);
  });
  return Object.keys(buckets).sort().map((k) => buckets[k]);
}

// 逐月枚举 fromYm..toYm（含两端）
export function monthRange(fromYm, toYm) {
  const out = [];
  let y = Number(String(fromYm).slice(0, 4)), m = Number(String(fromYm).slice(5, 7));
  const ey = Number(String(toYm).slice(0, 4)), em = Number(String(toYm).slice(5, 7));
  let guard = 0;
  while ((y < ey || (y === ey && m <= em)) && guard++ < 120) {
    out.push(y + '-' + String(m).padStart(2, '0'));
    m++; if (m > 12) { m = 1; y++; }
  }
  return out;
}

// 趋势按月补零：没有记录的月份也占一列，保证图表固定 12 列、可左右滑动
export function monthSeries(list, fromYm, toYm) {
  const by = {};
  trend(list, fromYm + '-01', toYm + '-31', 'month').forEach((b) => { by[b.key] = b; });
  return monthRange(fromYm, toYm).map((k) => by[k] || { key: k, expCents: 0, incCents: 0 });
}

export function accountStats(list, month, accounts) {
  const m = {};
  (accounts || []).forEach((a) => { m[a] = { account: a, expCents: 0, incCents: 0, n: 0 }; });
  list.forEach((r) => {
    if (r.ym !== month || r.refunded) return;
    const a = r.account || '未指定';
    if (!m[a]) m[a] = { account: a, expCents: 0, incCents: 0, n: 0 };
    if (r.type === 'expense') m[a].expCents += effectiveCents(r); else m[a].incCents += effectiveCents(r);
    m[a].n++;
  });
  return Object.values(m).filter((x) => x.n > 0 || (accounts || []).indexOf(x.account) >= 0);
}

export function insights(list, month, todayStr, catOf) {
  const cur = list.filter((r) => r.ym === month && !r.refunded);
  const exp = cur.filter((r) => r.type === 'expense');
  const days = (month === String(todayStr).slice(0, 7)) ? Math.max(1, Number(String(todayStr).slice(8, 10))) : daysInMonth(month);
  let total = 0; exp.forEach((r) => { total += effectiveCents(r); });
  const cats = byCategory(list, month, 'expense', catOf);
  const maxRec = exp.slice().sort((a, b) => b.cents - a.cents)[0];
  const active = new Set(exp.map((r) => r.date)).size;
  return [
    { key: 'avgDay', title: '日均支出', value: (total / days / 100).toFixed(2), sub: days + ' 天折算' },
    { key: 'topCat', title: '最多分类', value: cats[0] ? cats[0].name : '—', sub: cats[0] ? cats[0].pct.toFixed(0) + '%' : '' },
    { key: 'maxRec', title: '最大单笔', value: maxRec ? (maxRec.cents / 100).toFixed(2) : '—', sub: maxRec ? maxRec.date : '' },
    { key: 'noSpend', title: '无支出天数', value: String(daysInMonth(month) - active), sub: '共 ' + daysInMonth(month) + ' 天' },
  ];
}

export function compare(list, month, catOf) {
  const cur = byCategory(list, month, 'expense', catOf);
  const prev = byCategory(list, shiftMonth(month, -1), 'expense', catOf);
  const pm = {}; prev.forEach((p) => { pm[p.catId] = p.cents; });
  return cur.map((c) => ({ ...c, prevCents: pm[c.catId] || 0, diffCents: c.cents - (pm[c.catId] || 0) })).sort((a, b) => b.cents - a.cents);
}
