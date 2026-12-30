import { toCents } from '../money.js';
import { normDate, ymdOf } from '../date.js';
import { guessCat } from '../autoimport/autoimport.js';
import { dedupeKey } from '../records/records.js';

export function csvEscape(v) {
  const s = String(v == null ? '' : v);
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

export function recordsToCsv(records, catOf) {
  const head = ['日期', '类型', '分类', '金额', '备注', '账户', '记账人', 'AA', '已退款', '可报销', '标签'];
  const lines = [head.join(',')];
  records.forEach((r) => {
    const c = catOf(r.type, r.cat);
    lines.push([
      r.date, r.type === 'income' ? '收入' : '支出', c.name, (r.cents / 100).toFixed(2),
      r.note || '', r.account || '', r.member || '我', r.aa || 1,
      r.refunded ? '是' : '', r.reimb ? '是' : '', r.tag || '',
    ].map(csvEscape).join(','));
  });
  return '\ufeff' + lines.join('\r\n');
}

export function parseCsvLine(line) {
  const out = []; let cur = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) {
      if (ch === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; }
      else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { out.push(cur); cur = ''; }
    else cur += ch;
  }
  out.push(cur);
  return out;
}

// 解析 CSV/XLSX 导出的二维行（rows: string[][]）→ 草稿记录
export function rowsToRecords(rows, today) {
  if (!Array.isArray(rows) || !rows.length) return [];
  let header = null, hi = 0;
  for (let i = 0; i < Math.min(rows.length, 30); i++) {
    const r = rows[i].map((c) => String(c || '').trim());
    if (r.some((c) => /交易时间|付款时间|日期|时间/.test(c)) && r.some((c) => /金额|收\/支|收支/.test(c) || /商品|交易对方|备注/.test(c))) { header = r; hi = i; break; }
  }
  if (!header) return [];
  const find = (re) => header.findIndex((c) => re.test(c));
  const iDate = find(/交易时间|付款时间|日期|时间/);
  const iType = find(/收\/支|收支/);
  const iAmt = find(/金额/);
  const iNote = find(/商品|备注|说明/);
  const iMerchant = find(/交易对方|对方/);
  const iStatus = find(/当前状态|状态/);
  const out = [];
  for (let i = hi + 1; i < rows.length; i++) {
    const r = rows[i];
    if (!r || !r.length) continue;
    const rawAmt = String(r[iAmt] || '').replace(/[¥￥,\s]/g, '');
    const cents = Math.abs(toCents(rawAmt));
    if (!(cents > 0)) continue;
    const status = String(r[iStatus] || '');
    if (/退款成功|已全额退款|交易关闭/.test(status)) continue;
    const date = normDate(String(r[iDate] || '').slice(0, 10)) || today;
    const typeTxt = String(r[iType] || '');
    const type = /收入/.test(typeTxt) || (!typeTxt && /收入/.test(status)) ? 'income' : 'expense';
    const note = [String(r[iMerchant] || '').trim(), String(r[iNote] || '').trim()].filter(Boolean).join(' · ').slice(0, 60);
    const draft = { type, cat: guessCat(note, type), cents, date, note, account: '', member: '我', aa: 1, auto: false };
    draft.dedupe = dedupeKey(draft);
    out.push(draft);
  }
  return out;
}

export function draftFromText(text, today) {
  // 粘贴的 CSV 文本 → 行 → 记录
  const lines = String(text || '').replace(/\r/g, '').split('\n').filter((l) => l.trim());
  const rows = lines.map((l) => parseCsvLine(l).map((c) => c.replace(/^"|"$/g, '')));
  return rowsToRecords(rows, today);
}
