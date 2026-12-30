import { esc } from '../views/listView.js';
import { fmtC, toCents } from '../../domain/money.js';
import { promptDialog } from '../components/dialog.js';

// 功能中心（九宫格面板）+ 筛选弹层 + 导入/快照/AI 面板
export function createFuncController({ services: S, ctrl, catOf }) {
  const $ = (id) => document.getElementById(id);
  const state = ctrl.state;
  function toast(m) { ctrl.toast(m); }
  function panel(title, html) {
    $('funcTitle').textContent = title;
    $('funcBody').innerHTML = html;
    $('funcMask').classList.add('on');
  }
  function close() { $('funcMask').classList.remove('on'); }

  const F = {
    books: async () => {
      const list = ((await S.book.list()).data) || [];
      const cur = (await S.book.current()).data;
      panel('账本管理', `<div class="chips" style="margin:0 0 10px;flex-wrap:wrap;overflow:visible">${list.map((b) => `<button class="chip${b.id === cur ? ' on' : ''}" data-fb="${esc(b.id)}">${esc(b.name)}</button>`).join('')}</div>
        <div style="display:flex;gap:8px"><input type="text" id="fbName" placeholder="新账本名称" maxlength="12"><button class="btn mini" data-fact="bookAdd">添加</button></div>
        <div class="fld">删除当前账本</div><button class="btn mini ghost" data-fact="bookDel">删除当前账本（至少保留 1 本）</button>`);
    },
    cats: async () => {
      const ex = (await S.category.all('expense')).data, inc = (await S.category.all('income')).data;
      panel('分类管理', `<div class="fld" style="margin-top:0">支出分类</div><div class="chips" style="margin:0;flex-wrap:wrap;overflow:visible">${ex.map((c) => `<span class="chip">${esc(c.emo)} ${esc(c.name)}${c.custom ? ' <b data-delcat="expense:' + esc(c.id) + '" style="color:var(--t-exp)">×</b>' : ''}</span>`).join('')}</div>
        <div class="fld">收入分类</div><div class="chips" style="margin:0;flex-wrap:wrap;overflow:visible">${inc.map((c) => `<span class="chip">${esc(c.emo)} ${esc(c.name)}${c.custom ? ' <b data-delcat="income:' + esc(c.id) + '" style="color:var(--t-exp)">×</b>' : ''}</span>`).join('')}</div>
        <div class="fld">新增自定义分类</div><div style="display:flex;gap:8px"><select id="ncType" style="flex:none"><option value="expense">支出</option><option value="income">收入</option></select><input type="text" id="ncName" placeholder="分类名" maxlength="8"><input type="text" id="ncEmo" placeholder="图标" maxlength="2" style="width:60px;flex:none"><button class="btn mini" data-fact="catAdd">添加</button></div>`);
    },
    budget: async () => {
      const p = state.budget || {};
      const cat = (p.cat || []).map((c) => `<div class="row"><div><div class="lbl">${esc(c.name)}</div><div class="sub2">${fmtC(c.spentCents)} / ${fmtC(c.limitCents)} · ${c.pct.toFixed(0)}%</div></div><button class="btn mini ghost" data-delcatbud="${esc(c.catId)}">清除</button></div>`).join('');
      panel('预算中心', `<div class="row"><div><div class="lbl">月预算</div><div class="sub2">${p.month && p.month.budgetCents ? fmtC(p.month.spentCents) + ' / ' + fmtC(p.month.budgetCents) : '未设置'}</div></div><button class="btn mini" data-fact="setBudget">设置</button></div>
        <div class="row"><div><div class="lbl">存钱目标</div><div class="sub2">${p.goal && p.goal.targetCents ? fmtC(p.goal.savedCents) + ' / ' + fmtC(p.goal.targetCents) : '未设置'}</div></div><button class="btn mini" data-fact="setGoal">设置</button></div>
        <div class="row"><div><div class="lbl">每日预算</div><div class="sub2">${p.day && p.day.limitCents ? fmtC(p.day.spentCents) + ' / ' + fmtC(p.day.limitCents) : '未设置'}</div></div><button class="btn mini" data-fact="setDayBudget">设置</button></div>
        <div class="row"><div><div class="lbl">每周预算</div><div class="sub2">${p.week && p.week.limitCents ? fmtC(p.week.spentCents) + ' / ' + fmtC(p.week.limitCents) : '未设置'}</div></div><button class="btn mini" data-fact="setWeekBudget">设置</button></div>
        <div class="fld">分类预算（本月）</div>${cat || '<div class="sub2">暂无分类预算</div>'}`);
    },
    tpl: async () => {
      const list = ((await S.plans.templates()).data) || [];
      panel('快记模板', `${list.length ? list.map((t) => `<div class="row"><div><div class="lbl">${t.type === 'income' ? '收入' : '支出'} ${fmtC(t.cents)}</div><div class="sub2">${esc(t.note || '（无备注）')}</div></div><div style="display:flex;gap:6px"><button class="btn mini" data-applytpl="${esc(t.id)}">用</button><button class="btn mini ghost" data-deltpl="${esc(t.id)}">删</button></div></div>`).join('') : '<div class="sub2">还没有模板：在记一笔弹层里保存当前金额与分类为模板</div>'}
        <div class="fld">保存当前记一笔草稿为模板</div><button class="btn mini" data-fact="saveTpl">存为模板</button>`);
    },
    recur: async () => {
      const rules = ((await S.plans.recurring()).data) || [];
      panel('周期分期', `${rules.length ? rules.map((r) => `<div class="row"><div><div class="lbl">${r.type === 'income' ? '收入' : '支出'} ${fmtC(r.cents)} · ${r.freq === 'week' ? '每周' : '每月'} ${r.day} 日</div><div class="sub2">${esc(r.note || '')}${r.lastRunPeriod ? ' · 已执行 ' + esc(r.lastRunPeriod) : ''}</div></div><button class="btn mini ghost" data-delrec="${esc(r.id)}">删</button></div>`).join('') : '<div class="sub2">还没有周期规则</div>'}
        <div class="fld">新增规则</div>
        <div style="display:flex;gap:8px"><select id="rcType"><option value="expense">支出</option><option value="income">收入</option></select><select id="rcFreq"><option value="month">每月</option><option value="week">每周</option></select><input type="number" id="rcDay" placeholder="日" value="1" style="width:70px;flex:none"></div>
        <div style="display:flex;gap:8px;margin-top:8px"><input type="number" id="rcAmt" placeholder="金额" inputmode="decimal"><input type="text" id="rcNote" placeholder="备注" maxlength="40"></div>
        <div style="display:flex;gap:8px;margin-top:10px"><button class="btn mini" data-fact="recAdd">添加</button><button class="btn mini ghost" data-fact="recRun">立即按今天检查到期</button></div>`);
    },
    reimb: async () => {
      const r = (await S.plans.reimbSummary(state.month)).data;
      panel('报销管理', `<div class="sub2" style="margin-bottom:8px">本月可报销 ${fmtC(r.totalCents)} · 待报销 ${fmtC(r.pendingCents)}</div>${r.items.length ? r.items.map((x) => `<div class="row"><div><div class="lbl">${esc(catOf('expense', x.cat).name)} ${fmtC(x.cents)}</div><div class="sub2">${x.date} ${esc(x.note || '')}</div></div><button class="btn mini ghost" data-unreimb="${esc(x.id)}">取消标记</button></div>`).join('') : '<div class="sub2">没有可报销记录</div>'}`);
    },
    debt: async () => {
      const d = (await S.plans.debts()).data;
      panel('应收应付', `<div class="sub2" style="margin-bottom:8px">应收未收 ${fmtC(d.lendOpen)} · 应付未付 ${fmtC(d.borrowOpen)}</div>
        ${d.items.length ? d.items.map((x) => { const paid = (x.payments || []).reduce((a, p) => a + p.cents, 0); return `<div class="row"><div><div class="lbl">${x.kind === 'lend' ? '借出' : '借入'} · ${esc(x.who)} ${fmtC(x.cents)}</div><div class="sub2">${x.date} ${esc(x.note || '')} ${paid ? '· 已还 ' + fmtC(paid) : ''}${x.settled ? ' · 已结清' : ''}</div></div><div style="display:flex;gap:6px"><button class="btn mini" data-repaydebt="${esc(x.id)}">还</button><button class="btn mini ghost" data-deldbt="${esc(x.id)}">删</button></div></div>`; }).join('') : '<div class="sub2">暂无记录</div>'}
        <div class="fld">新增</div>
        <div style="display:flex;gap:8px"><select id="dbKind"><option value="lend">借出</option><option value="borrow">借入</option></select><input type="text" id="dbWho" placeholder="对方" maxlength="12"><input type="number" id="dbAmt" placeholder="金额" inputmode="decimal"></div>
        <div style="display:flex;gap:8px;margin-top:8px"><input type="text" id="dbNote" placeholder="备注" maxlength="40"><button class="btn mini" data-fact="debtAdd">添加</button></div>`);
    },
    tags: async () => {
      const list = (await S.tag.list()).data;
      panel('标签管理', `<div class="chips" style="margin:0;flex-wrap:wrap;overflow:visible">${list.map((n) => `<span class="chip">#${esc(n)} <b data-deltag="${esc(n)}" style="color:var(--t-exp)">×</b></span>`).join('') || '<span class="sub2">还没有标签</span>'}</div>
        <div style="display:flex;gap:8px;margin-top:10px"><input type="text" id="tgName" placeholder="标签名" maxlength="12"><button class="btn mini" data-fact="tagAdd">添加</button></div>`);
    },
    photo: async () => {
      panel('照片识账', `<div class="sub2">选择相册里的账单/支付截图，离线 OCR 识别后生成候选记录（可多笔）</div>
        <input type="file" id="ocrFile" accept="image/*" class="hidden">
        <div style="display:flex;gap:8px;margin-top:12px"><button class="btn mini" data-fact="ocrPick">选择图片</button></div>
        <div class="fld">或直接粘贴账单文本（每行一笔）</div>
        <textarea id="ocrText" rows="4" placeholder="例如：2026-12-01 美团 23.50 支出"></textarea>
        <button class="btn mini" data-fact="ocrParseText" style="margin-top:8px">解析文本</button>
        <div id="ocrOut" style="margin-top:10px;font-size:12px;color:var(--t-sub)"></div>`);
    },
    autoimport: async () => {
      const st = (await S.autoImport.status()).data;
      const s = state.settings;
      const apps = [{ id: 'wechat', name: '微信' }, { id: 'alipay', name: '支付宝' }, { id: 'qq', name: 'QQ 钱包' }, { id: 'unionpay', name: '云闪付' }, { id: 'sms', name: '短信' }, { id: 'other', name: '其他 App' }];
      panel('自动记账', `<div class="sub2">通知使用权：${st.hasAccess ? '已开启' : '未开启'} · 监听服务：${st.alive ? '运行中' : '未运行'}</div>
        <div style="display:flex;gap:8px;margin-top:10px"><button class="btn mini" data-fact="openNotif">去开启通知使用权</button><button class="btn mini ghost" data-fact="openStart">去开启自启动</button></div>
        <div class="fld">监听的应用</div>
        <div class="chips" style="margin:0;flex-wrap:wrap;overflow:visible">${apps.map((a) => `<button class="chip${(s.apps && s.apps[a.id]) ? ' on' : ''}" data-app="${a.id}">${a.name}</button>`).join('')}</div>
        <div style="display:flex;gap:8px;margin-top:10px"><button class="btn mini" data-fact="saveApps">保存应用选择</button><button class="btn mini ghost" data-fact="autoDebug">查看捕获记录</button><button class="btn mini ghost" data-fact="autoClear">清空</button></div>
        <pre id="autoDbg" style="display:none;white-space:pre-wrap;font-size:11px;color:var(--t-sub);margin-top:8px"></pre>`);
    },
  };

  async function open(name) { close(); if (F[name]) await F[name](); }

  /* 面板内事件委托 */
  document.addEventListener('click', async (ev) => {
    const t = ev.target.closest('[data-fact],[data-fb],[data-delcat],[data-applytpl],[data-deltpl],[data-delrec],[data-unreimb],[data-repaydebt],[data-deldbt],[data-deltag],[data-app],[data-delcatbud],[data-fcell]');
    if (!t) return;
    const fact = t.dataset.fact;
    if (t.dataset.fcell) { await open(t.dataset.fcell); return; }
    if (t.dataset.fb) { await S.book.switch(t.dataset.fb); await ctrl.reload(false); await open('books'); return; }
    if (t.dataset.delcat) { const [ty, id] = t.dataset.delcat.split(':'); await S.category.remove(ty, id); await ctrl.reload(false); await open('cats'); return; }
    if (t.dataset.applytpl) { const list = (await S.plans.templates()).data; const x = list.find((y) => y.id === t.dataset.applytpl); if (x) { close(); ctrl.openEntry(Object.assign({}, x, { id: null, date: clockToday(), expr: (x.cents / 100).toFixed(2) })); } return; }
    if (t.dataset.deltpl) { await S.plans.removeTemplate(t.dataset.deltpl); await open('tpl'); return; }
    if (t.dataset.delrec) { await S.plans.removeRecurring(t.dataset.delrec); await open('recur'); return; }
    if (t.dataset.unreimb) { await S.plans.setReimb(t.dataset.unreimb, false); await ctrl.reload(false); await open('reimb'); return; }
    if (t.dataset.repaydebt) { const v = await promptDialog('本次还款金额（元）', '', '输入金额', true); if (v === null) return; const r = await S.plans.repayDebt(t.dataset.repaydebt, toCents(v)); if (!r.ok) toast(r.error.message); else toast('已记录还款'); await open('debt'); return; }
    if (t.dataset.deldbt) { await S.plans.removeDebt(t.dataset.deldbt); await open('debt'); return; }
    if (t.dataset.deltag) { await S.tag.remove(t.dataset.deltag); await open('tags'); return; }
    if (t.dataset.delcatbud) { const row = (await S.budget.get(state.month)).data; const cats = Object.assign({}, row.cats || {}); delete cats[t.dataset.delcatbud]; await S.budget.setCat(state.month, cats); await ctrl.reload(false); await open('budget'); return; }
    if (t.dataset.app) { const s = state.settings; const apps = Object.assign({}, s.apps || {}); apps[t.dataset.app] = !apps[t.dataset.app]; await S.settings.patch({ apps }); state.settings.apps = apps; await open('autoimport'); return; }
    if (!fact) return;
    const $v = (id) => { const el = $(id); return el ? el.value : ''; };
    switch (fact) {
      case 'bookAdd': { const r = await S.book.create($v('fbName')); if (!r.ok) toast(r.error.message); await ctrl.reload(false); await open('books'); break; }
      case 'bookDel': { const cur = (await S.book.current()).data; const r = await S.book.remove(cur); if (!r.ok) toast(r.error.message); await ctrl.reload(false); await open('books'); break; }
      case 'catAdd': { const r = await S.category.create($v('ncType'), { name: $v('ncName'), emo: $v('ncEmo') || '🏷️' }); if (!r.ok) toast(r.error.message); await ctrl.reload(false); await open('cats'); break; }
      case 'setBudget': case 'setGoal': case 'setDayBudget': case 'setWeekBudget': close(); await ctrl.promptBudget(fact); break;
      case 'saveTpl': { const e = state.entry; const r = await S.plans.saveTemplate({ type: e.type, cat: e.cat, cents: toCents(e.expr || 0), note: e.note }); toast(r.ok ? '已存为模板' : r.error.message); await open('tpl'); break; }
      case 'recAdd': { const r = await S.plans.saveRecurring({ type: $v('rcType'), freq: $v('rcFreq'), day: $v('rcDay'), cents: toCents($v('rcAmt')), note: $v('rcNote') }); if (!r.ok) toast(r.error.message); await open('recur'); break; }
      case 'recRun': { const r = await S.plans.runDue(); toast(r.ok ? ('到期生成 ' + r.data.generated + ' 笔') : r.error.message); await ctrl.reload(false); await open('recur'); break; }
      case 'debtAdd': { const r = await S.plans.addDebt({ kind: $v('dbKind'), who: $v('dbWho'), cents: toCents($v('dbAmt')), note: $v('dbNote') }); if (!r.ok) toast(r.error.message); await open('debt'); break; }
      case 'tagAdd': { const r = await S.tag.add($v('tgName')); if (!r.ok) toast(r.error.message); await open('tags'); break; }
      case 'ocrPick': $('ocrFile').click(); break;
      case 'ocrParseText': {
        const r = await parseOcrText($v('ocrText'));
        $('ocrOut').innerHTML = r.length ? r.map((d, i) => `<div class="row"><div><div class="lbl">${d.type === 'income' ? '收入' : '支出'} ${fmtC(d.cents)}</div><div class="sub2">${esc(d.date)} ${esc(d.note || '')}</div></div></div>`).join('') + `<button class="btn mini" data-fact="ocrImport" style="margin-top:8px">导入 ${r.length} 笔</button>` : '没有解析到记录';
        state._ocrDrafts = r; break;
      }
      case 'ocrImport': { const r = await S.records.bulkCreate(state._ocrDrafts || [], { dedupe: true }); toast(r.ok ? ('已导入 ' + r.data.added + ' 笔') : r.error.message); close(); await ctrl.reload(false); break; }
      case 'openNotif': S.nativePort.openNotificationAccess(); break;
      case 'openStart': S.nativePort.openAutoStart(); break;
      case 'saveApps': await S.autoImport.setAppFilter(state.settings.apps || {}); toast('已保存'); break;
      case 'autoDebug': { const r = await S.autoImport.debug(); const pre = $('autoDbg'); pre.style.display = 'block'; pre.textContent = (r.data || '（无记录）').slice(0, 4000); break; }
      case 'autoClear': await S.autoImport.clearDebug(); toast('已清空'); break;
    }
  });
  document.addEventListener('change', async (ev) => {
    if (ev.target.id === 'ocrFile' && ev.target.files && ev.target.files[0]) {
      const f = ev.target.files[0]; const rd = new FileReader();
      rd.onload = async () => {
        $('ocrOut').textContent = '识别中…';
        const r = await S.nativePort.ocrImage(rd.result);
        if (!r.ok) { $('ocrOut').textContent = r.error.message; return; }
        const drafts = await parseOcrText(r.data);
        state._ocrDrafts = drafts;
        $('ocrOut').innerHTML = drafts.length ? drafts.map((d) => `<div class="row"><div><div class="lbl">${d.type === 'income' ? '收入' : '支出'} ${fmtC(d.cents)}</div><div class="sub2">${esc(d.date)} ${esc(d.note || '')}</div></div></div>`).join('') + `<button class="btn mini" data-fact="ocrImport" style="margin-top:8px">导入 ${drafts.length} 笔</button>` : '没有识别到记录';
      };
      rd.readAsDataURL(f);
    }
  });

  async function parseOcrText(text) {
    const lines = String(text || '').split(/\n+/).map((l) => l.trim()).filter(Boolean);
    const out = [];
    lines.forEach((l) => {
      const m = l.match(/(?:¥|￥)?\s*(\d+(?:\.\d{1,2})?)\s*元?/);
      const dm = l.match(/(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})/);
      if (!m) return;
      const cents = toCents(m[1]); if (!(cents > 0)) return;
      const date = dm ? (dm[1] + '-' + String(dm[2]).padStart(2, '0') + '-' + String(dm[3]).padStart(2, '0')) : clockToday();
      const type = /收入|收款|到账|退款/.test(l) ? 'income' : 'expense';
      const note = l.replace(m[0], '').replace(dm ? dm[0] : '', '').replace(/(支出|收入|收款|到账|退款)/g, '').trim().slice(0, 40);
      out.push({ type, cat: 'other', cents, date, note, account: '', member: '我', aa: 1, auto: false });
    });
    return out;
  }
  function clockToday() { return S.clock ? S.clock.today() : new Date().toISOString().slice(0, 10); }

  return { open, close, parseOcrText };
}
