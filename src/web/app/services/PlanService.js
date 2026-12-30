import { ok, err, ERROR_TEXT } from '../../shared/result.js';
import { EVENTS } from '../bus.js';
import { normalize } from '../../domain/records/records.js';

// 模板 / 周期规则 / 报销 / 应收应付
export function createPlanService({ plans, records, settings, clock, bus }) {
  return {
    /* ---- 模板 ---- */
    async templates() { const r = await plans.list('templates'); return ok(((r.ok ? r.data : []) || []).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))); },
    async saveTemplate(d) {
      const t = { id: 't' + Date.now().toString(36), type: d.type === 'income' ? 'income' : 'expense', cat: d.cat || 'other', cents: Math.round(Number(d.cents) || 0), note: String(d.note || '').slice(0, 40), account: d.account || '', member: d.member || '我', aa: 1, tag: d.tag || '', createdAt: clock.now() };
      if (!(t.cents > 0)) return err('INVALID_AMOUNT', ERROR_TEXT.INVALID_AMOUNT);
      const r = await plans.put('templates', t);
      return r.ok ? ok(t) : r;
    },
    async removeTemplate(id) { const r = await plans.delete('templates', id); return r.ok ? ok(true) : r; },

    /* ---- 周期规则 ---- */
    async recurring() { const r = await plans.list('recurring'); return ok((r.ok ? r.data : []) || []); },
    async saveRecurring(d) {
      const rule = { id: d.id || ('rc' + Date.now().toString(36)), type: d.type === 'income' ? 'income' : 'expense', cat: d.cat || 'other', cents: Math.round(Number(d.cents) || 0), note: String(d.note || '').slice(0, 40), account: d.account || '', member: d.member || '我', freq: d.freq === 'week' ? 'week' : 'month', day: Math.max(1, Math.min(31, parseInt(d.day, 10) || 1)), lastRunPeriod: d.lastRunPeriod || '', enabled: d.enabled !== false, createdAt: d.createdAt || clock.now() };
      if (!(rule.cents > 0)) return err('INVALID_AMOUNT', ERROR_TEXT.INVALID_AMOUNT);
      if (rule.freq === 'week' && rule.day > 7) rule.day = 7;
      const r = await plans.put('recurring', rule);
      return r.ok ? ok(rule) : r;
    },
    async removeRecurring(id) { const r = await plans.delete('recurring', id); return r.ok ? ok(true) : r; },
    async runDue(today) {
      const rules = ((await plans.list('recurring')).data) || [];
      const ymd = today || clock.today();
      const [y, m] = ymd.split('-').map(Number);
      const dnum = Number(ymd.slice(8, 10));
      const firstDow = new Date(y, m - 1, 1).getDay();
      const wk = Math.ceil((dnum + firstDow) / 7);
      const dowMon = ((new Date(y, m - 1, dnum).getDay() + 6) % 7) + 1;
      let generated = 0;
      for (const rule of rules) {
        if (rule.enabled === false) continue;
        const period = rule.freq === 'week' ? y + 'W' + String(m).padStart(2, '0') + 'w' + wk : ymd.slice(0, 7);
        if (rule.lastRunPeriod === period) continue;
        const due = rule.freq === 'week' ? (rule.day === dowMon) : (dnum === Math.min(rule.day, new Date(y, m, 0).getDate()));
        if (!due) continue;
        const rec = normalize({ type: rule.type, cat: rule.cat, cents: rule.cents, date: ymd, note: rule.note || '周期记账', account: rule.account, member: rule.member, book: (await settings.get()).data.curBookId || 'b0' }, { now: clock.now(), today: ymd });
        await records.put(rec);
        rule.lastRunPeriod = period;
        await plans.put('recurring', rule);
        generated++;
      }
      if (generated) bus.emit(EVENTS.RECORDS, { op: 'recurring', count: generated });
      return ok({ generated, today: ymd });
    },

    /* ---- 报销 ---- */
    async reimbSummary(ym) {
      const list = ((await records.all()).data) || [];
      let totalCents = 0, pendingCents = 0;
      const items = list.filter((r) => r.reimb && r.type === 'expense' && (!ym || r.ym === ym)).sort((a, b) => b.date.localeCompare(a.date));
      items.forEach((r) => { totalCents += r.cents || 0; if (!r.refunded) pendingCents += r.cents || 0; });
      return ok({ items, totalCents, pendingCents });
    },
    async setReimb(id, val) { const got = await records.get(id); if (!got.ok) return got; return records.put(Object.assign({}, got.data, { reimb: !!val, updatedAt: clock.now() })).then((r) => (r.ok ? ok(true) : r)); },

    /* ---- 应收应付 ---- */
    async debts() {
      const rows = ((await plans.list('debts')).data) || [];
      const sum = (k) => rows.filter((d) => d.kind === k).reduce((a, d) => { const paid = (d.payments || []).reduce((x, p) => x + p.cents, 0); return a + Math.max(0, (d.cents || 0) - paid); }, 0);
      return ok({ items: rows.slice().sort((a, b) => (b.date || '').localeCompare(a.date || '')), lendOpen: sum('lend'), borrowOpen: sum('borrow') });
    },
    async addDebt(d) {
      const debt = { id: 'd' + Date.now().toString(36), kind: d.kind === 'borrow' ? 'borrow' : 'lend', who: String(d.who || '').trim().slice(0, 12), cents: Math.round(Number(d.cents) || 0), date: d.date || clock.today(), due: d.due || '', note: String(d.note || '').slice(0, 40), settled: false, payments: [], createdAt: clock.now() };
      if (!debt.who) return err('INVALID_ARG', '请填写对方');
      if (!(debt.cents > 0)) return err('INVALID_AMOUNT', ERROR_TEXT.INVALID_AMOUNT);
      const r = await plans.put('debts', debt);
      return r.ok ? ok(debt) : r;
    },
    async repayDebt(id, cents) {
      const rows = ((await plans.list('debts')).data) || [];
      const d = rows.find((x) => x.id === id); if (!d) return err('NOT_FOUND', ERROR_TEXT.NOT_FOUND);
      const c = Math.round(Number(cents) || 0); if (!(c > 0)) return err('INVALID_AMOUNT', ERROR_TEXT.INVALID_AMOUNT);
      d.payments = (d.payments || []).concat([{ date: clock.today(), cents: c }]);
      d.settled = d.payments.reduce((a, p) => a + p.cents, 0) >= d.cents;
      const r = await plans.put('debts', d);
      return r.ok ? ok(d) : r;
    },
    async removeDebt(id) { const r = await plans.delete('debts', id); return r.ok ? ok(true) : r; },
  };
}
