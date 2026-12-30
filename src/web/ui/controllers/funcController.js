import { esc } from '../views/listView.js';
import { fmtC, toCents } from '../../domain/money.js';
import { promptDialog } from '../components/dialog.js';
import { parsePhotoText } from '../../domain/photo/bill.js';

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
        <div class="fld">新增自定义分类</div><div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="sel-btn" data-sel="ncType" data-sel-title="分类类型" data-sel-opts="expense:支出|income:收入" style="flex:0 0 96px"><span class="sel-txt">支出</span><i>▾</i></button><input type="hidden" id="ncType" value="expense"><input type="text" id="ncName" placeholder="分类名" maxlength="8" style="flex:1 1 90px;min-width:0"><input type="text" id="ncEmo" placeholder="图标" maxlength="2" style="flex:0 0 56px;width:56px"><button class="btn mini" data-fact="catAdd" style="flex:none">添加</button></div>`);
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
        <div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="sel-btn" data-sel="rcType" data-sel-title="周期类型" data-sel-opts="expense:支出|income:收入" style="flex:1 1 110px"><span class="sel-txt">支出</span><i>▾</i></button><input type="hidden" id="rcType" value="expense"><button type="button" class="sel-btn" data-sel="rcFreq" data-sel-title="重复频率" data-sel-opts="month:每月|week:每周" style="flex:1 1 110px"><span class="sel-txt">每月</span><i>▾</i></button><input type="hidden" id="rcFreq" value="month"><input type="number" id="rcDay" placeholder="日" value="1" style="flex:0 0 80px;width:80px"></div>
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
        <div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="sel-btn" data-sel="dbKind" data-sel-title="类型" data-sel-opts="lend:借出|borrow:借入" style="flex:0 0 96px"><span class="sel-txt">借出</span><i>▾</i></button><input type="hidden" id="dbKind" value="lend"><input type="text" id="dbWho" placeholder="对方" maxlength="12" style="flex:1 1 100px;min-width:0"><input type="number" id="dbAmt" placeholder="金额" inputmode="decimal" style="flex:1 1 100px;min-width:0"></div>
        <div style="display:flex;gap:8px;margin-top:8px"><input type="text" id="dbNote" placeholder="备注" maxlength="40"><button class="btn mini" data-fact="debtAdd">添加</button></div>`);
    },
    tags: async () => {
      const list = (await S.tag.list()).data;
      panel('标签管理', `<div class="chips" style="margin:0;flex-wrap:wrap;overflow:visible">${list.map((n) => `<span class="chip">#${esc(n)} <b data-deltag="${esc(n)}" style="color:var(--t-exp)">×</b></span>`).join('') || '<span class="sub2">还没有标签</span>'}</div>
        <div style="display:flex;gap:8px;margin-top:10px"><input type="text" id="tgName" placeholder="标签名" maxlength="12"><button class="btn mini" data-fact="tagAdd">添加</button></div>`);
    },
    photo: async () => {
      state._ocrDrafts = [];
      panel('照片识账', `<div class="sub2">选择相册里的账单/支付截图，离线 OCR 识别后生成候选记录（支持微信支付长截图多笔）</div>
        <input type="file" id="ocrFile" accept="image/*" class="hidden">
        <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap"><button class="btn mini" data-fact="ocrPick">选择图片</button><button class="btn mini ghost" data-fact="ocrClip">读取剪贴板文字</button></div>
        <div class="fld">或直接粘贴账单文本（微信支付聊天列表 / 账单详情页）</div>
        <textarea id="ocrText" rows="4" placeholder="粘贴 OCR 文字，如：支付时间 2026年12月29日 11:42:16 / 土家酱香饼 / -5.00"></textarea>
        <button class="btn mini ghost" data-fact="ocrParseText" style="margin-top:8px">解析文本</button>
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
      case 'ocrClip': { const r = await S.nativePort.getClipboard(); const t = (r && r.ok ? String(r.data || '') : '').trim(); if (!t) { $('ocrOut').textContent = '剪贴板里没有文字'; break; } $('ocrText').value = t; await ocrHandleText(t); break; }
      case 'ocrParseText': await ocrHandleText($v('ocrText')); break;
      case 'ocriImport': {
        const chosen = (state._ocrDrafts || []).filter((d) => d.sel);
        if (!chosen.length) { $('ocrOut').textContent = '没有勾选任何一笔'; break; }
        await ocrImportDrafts(chosen);
        break;
      }
      case 'openNotif': S.nativePort.openNotificationAccess(); break;
      case 'openStart': S.nativePort.openAutoStart(); break;
      case 'saveApps': await S.autoImport.setAppFilter(state.settings.apps || {}); toast('已保存'); break;
      case 'autoDebug': { const r = await S.autoImport.debug(); const pre = $('autoDbg'); pre.style.display = 'block'; pre.textContent = (r.data || '（无记录）').slice(0, 4000); break; }
      case 'autoClear': await S.autoImport.clearDebug(); toast('已清空'); break;
    }
  });
  document.addEventListener('change', async (ev) => {
    if (ev.target.id === 'ocrFile' && ev.target.files && ev.target.files[0]) {
      const f = ev.target.files[0];
      if (f.size > 12 * 1024 * 1024) { $('ocrOut').textContent = '图片太大（>12MB），请裁剪后再试'; ev.target.value = ''; return; }
      const rd = new FileReader();
      rd.onload = async () => {
        $('ocrOut').textContent = '正在识别图片中的文字…';
        const tk = (state._ocrToken = (state._ocrToken || 0) + 1);
        setTimeout(() => { const el = $('ocrOut'); if (state._ocrToken === tk && el && /正在识别/.test(el.textContent || '')) el.textContent = '识别超时。可点「读取剪贴板文字」或把文字粘贴到上方再点「解析文本」。'; }, 25000);
        const r = await S.nativePort.ocrImage(rd.result);
        if (state._ocrToken !== tk) return;
        if (!r.ok) { $('ocrOut').textContent = '识别失败：' + r.error.message; return; }
        const text = String(r.data || '').trim();
        if (!text) { $('ocrOut').textContent = '没有识别到文字，换一张更清晰 / 更亮的截图试试'; return; }
        $('ocrText').value = text;
        await ocrHandleText(text);
      };
      rd.readAsDataURL(f);
      ev.target.value = '';
    }
  });

  // OCR 文本 / 粘贴文本 → 草稿（多笔显示勾选列表，单笔直接进记账弹层）
  async function ocrHandleText(text) {
    const src = String(text || '').trim();
    if (!src) { $('ocrOut').textContent = '请先选择图片或粘贴账单文本'; return; }
    const accounts = (state.settings && state.settings.accounts) || ['现金', '微信', '支付宝', '银行卡'];
    const drafts = parsePhotoText(src, { accounts });
    state._ocrDrafts = drafts.map((d) => Object.assign({}, d, { sel: true }));
    if (!drafts.length) { $('ocrOut').textContent = '没有解析到记录。请确认截图里有金额（如 ¥4.00 / -5.00）和商户名'; return; }
    if (drafts.length === 1) {
      const d = drafts[0];
      close();
      ctrl.openEntry({ type: d.type, cat: d.cat, expr: (d.cents / 100).toFixed(2), date: d.date, note: d.note, account: d.account, member: '我', ts: d.ts, id: null, refunded: false, reimb: false });
      toast('已识别 ' + (d.note || '') + ' ' + fmtC(d.cents) + '（' + (d.type === 'income' ? '收入' : '支出') + '）');
      return;
    }
    renderOcrDrafts();
  }
  function renderOcrDrafts() {
    const list = state._ocrDrafts || [];
    const box = $('ocrOut'); if (!box) return;
    const sel = list.filter((d) => d.sel);
    let sum = 0; sel.forEach((d) => { sum += d.cents; });
    box.innerHTML = `<div class="row" style="padding:6px 0"><div><div class="lbl">识别到 ${list.length} 笔（已选 ${sel.length}）</div><div class="sub2">点条目可取消/勾选，确认后一次记入 · 合计 ${fmtC(sum)}</div></div></div>` +
      list.map((d, i) => `<div class="row" data-ocri="${i}"><div style="display:flex;align-items:center;gap:10px;min-width:0"><span style="width:20px;height:20px;border-radius:6px;display:inline-flex;align-items:center;justify-content:center;border:1px solid var(--t-line);background:${d.sel ? 'var(--t-accent2)' : 'transparent'};color:#1a1408;font-size:13px;font-weight:800;flex:none">${d.sel ? '✓' : ''}</span><div style="min-width:0"><div class="lbl">${esc(d.note || '未知商户')}</div><div class="sub2">${esc(String(d.date || '').slice(5))} ${esc(d.time || '')} · ${d.type === 'income' ? '收入' : '支出'} · ${esc(catOf(d.type, d.cat).name)}${d.account ? ' · ' + esc(d.account) : ''}</div></div></div><span style="font-weight:800;color:${d.type === 'income' ? 'var(--t-inc)' : 'var(--t-exp)'};white-space:nowrap">${d.type === 'income' ? '+' : '-'}${fmtC(d.cents)}</span></div>`).join('') +
      `<button class="btn mini" data-fact="ocriImport" style="margin-top:10px">记入选中的 ${sel.length} 笔</button>`;
    box.querySelectorAll('[data-ocri]').forEach((el) => { el.onclick = () => { const d = list[Number(el.dataset.ocri)]; if (d) { d.sel = !d.sel; renderOcrDrafts(); } }; });
  }
  async function ocrImportDrafts(chosen) {
    const r = await S.records.bulkCreate(chosen.map((d) => ({ type: d.type, cat: d.cat, cents: d.cents, date: d.date, note: d.note, account: d.account || '', member: '我', aa: 1, auto: false })), { dedupe: true });
    if (!r.ok) { toast(r.error.message); return; }
    const added = r.data.added, skipped = (r.data.skipped || []).length;
    toast('已记入 ' + added + ' 笔' + (skipped ? '（跳过重复 ' + skipped + ' 笔）' : ''));
    close();
    await ctrl.reload(false);
  }
  async function parseOcrText(text) { return parsePhotoText(text, { accounts: (state.settings && state.settings.accounts) || [] }); }
  function clockToday() { return S.clock ? S.clock.today() : new Date().toISOString().slice(0, 10); }

  return { open, close, parseOcrText };
}
