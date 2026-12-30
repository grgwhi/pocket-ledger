import { toCents } from '../money.js';

export function emptyAdv() {
  return { min: '', max: '', start: '', end: '', cats: [], member: '', acc: '', auto: false, big: false, refund: false, reimb: false, tag: '' };
}
export function advCount(adv) {
  let n = 0;
  if (adv.min !== '') n++; if (adv.max !== '') n++; if (adv.start) n++; if (adv.end) n++;
  if (adv.cats.length) n++; if (adv.member) n++; if (adv.acc) n++;
  if (adv.auto) n++; if (adv.big) n++; if (adv.refund) n++; if (adv.reimb) n++; if (adv.tag) n++;
  return n;
}
export function matchRecord(r, adv) {
  if (adv.min !== '' && (r.cents || 0) < toCents(adv.min)) return false;
  if (adv.max !== '' && (r.cents || 0) > toCents(adv.max)) return false;
  if (adv.start && r.date < adv.start) return false;
  if (adv.end && r.date > adv.end) return false;
  if (adv.cats.length && adv.cats.indexOf(r.cat) < 0) return false;
  if (adv.member && (r.member || '我') !== adv.member) return false;
  if (adv.acc && (r.account || '') !== adv.acc) return false;
  if (adv.auto && !r.auto) return false;
  if (adv.big && (r.cents || 0) < 10000) return false;
  if (adv.refund && !r.refunded) return false;
  if (adv.reimb && !r.reimb) return false;
  if (adv.tag && (r.tag || '') !== adv.tag) return false;
  return true;
}
export function activeChips(adv, dayFilter) {
  const out = [];
  if (dayFilter) out.push({ key: 'day', label: '📅 ' + dayFilter });
  if (adv.min !== '' || adv.max !== '') out.push({ key: 'amt', label: '金额 ' + (adv.min === '' ? '0' : adv.min) + '–' + (adv.max === '' ? '∞' : adv.max) });
  if (adv.start || adv.end) out.push({ key: 'date', label: (adv.start || '最早') + ' ~ ' + (adv.end || '最新') });
  if (adv.cats.length) out.push({ key: 'cats', label: '分类×' + adv.cats.length });
  if (adv.member) out.push({ key: 'member', label: '记账人 ' + adv.member });
  if (adv.acc) out.push({ key: 'acc', label: '账户 ' + adv.acc });
  if (adv.auto) out.push({ key: 'auto', label: '仅自动记账' });
  if (adv.big) out.push({ key: 'big', label: '仅大额' });
  if (adv.refund) out.push({ key: 'refund', label: '仅已退款' });
  if (adv.reimb) out.push({ key: 'reimb', label: '仅可报销' });
  if (adv.tag) out.push({ key: 'tag', label: '标签 ' + adv.tag });
  return out;
}
