// 金额：全链路整数分
export function toCents(v) {
  if (v == null || v === '') return 0;
  if (typeof v === 'number') return Math.round(v * 100);
  const s = String(v).trim();
  if (!/^-?\d+(\.\d+)?$/.test(s)) return NaN;
  return Math.round(parseFloat(s) * 100);
}
export function fmt(n) { // 元 → ¥1,234.56
  const x = Number(n) || 0;
  const neg = x < 0;
  const s = Math.abs(x).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return (neg ? '-¥' : '¥') + s;
}
export function fmtC(c) { return fmt((Number(c) || 0) / 100); }
export function fmtPct(p) { return (Math.round(p * 10) / 10).toFixed(p < 10 ? 1 : 0) + '%'; }

// 键盘输入：支持 + - * / 四则，非法输入返回 null
export function evalKeypad(expr) {
  const s = String(expr || '').replace(/[^0-9+\-*/.()]/g, '');
  if (!s) return null;
  // 只允许数字与运算符的简洁表达式：用递归下降解析，避免 eval
  let i = 0;
  const peek = () => s[i], next = () => s[i++];
  function num() {
    let st = i;
    if (next() === '(') { const v = add(); if (peek() !== ')') throw new Error('bad'); next(); return v; }
    i = st;
    let d = '';
    while (i < s.length && /[0-9.]/.test(s[i])) d += next();
    if (!d || d === '.') throw new Error('bad');
    return parseFloat(d);
  }
  function mul() { let v = num(); while (peek() === '*' || peek() === '/') { const op = next(); const r = num(); v = op === '*' ? v * r : v / r; } return v; }
  function add() { let v = mul(); while (peek() === '+' || peek() === '-') { const op = next(); const r = mul(); v = op === '+' ? v + r : v - r; } return v; }
  try { const v = add(); if (i !== s.length || !isFinite(v)) return null; return v; } catch (e) { return null; }
}
