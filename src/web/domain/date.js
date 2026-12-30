// 日期工具（纯函数，时钟由调用方传入）
export const pad2 = (n) => String(n).padStart(2, '0');
export function ymdOf(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
export function mk(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1); }
export function td(clock) { return ymdOf((clock && clock.now && clock.now()) || new Date()); }
export function parseYmd(s) { const a = String(s).split('-').map(Number); return new Date(a[0], (a[1] || 1) - 1, a[2] || 1); }
export function addDays(s, n) { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymdOf(d); }
export function shiftMonth(month, delta) {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1);
}
export function daysInMonth(month) { const [y, m] = month.split('-').map(Number); return new Date(y, m, 0).getDate(); }
export function normDate(s) {
  const t = String(s || '').trim().replace(/[./年]/g, '-').replace(/月/g, '-').replace(/日/g, '');
  const m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (!m) return '';
  return m[1] + '-' + pad2(Number(m[2])) + '-' + pad2(Number(m[3]));
}
export function isYm(s) { return /^\d{4}-\d{2}$/.test(String(s || '')); }
export function isYmd(s) { return /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')); }
export function weekdayOf(dateStr) { return '日一二三四五六'[parseYmd(dateStr).getDay()]; }
// 周一为一周起点：返回 {start,end,daysLeft,days}
export function weekRange(baseDate) {
  const d = parseYmd(baseDate); const wd = (d.getDay() + 6) % 7; // 周一=0
  const st = new Date(d); st.setDate(d.getDate() - wd);
  const en = new Date(st); en.setDate(st.getDate() + 6);
  return { start: ymdOf(st), end: ymdOf(en), days: 7, daysLeft: 7 - wd };
}
export function daysBetween(a, b) { return Math.round((parseYmd(b) - parseYmd(a)) / 86400000); }
