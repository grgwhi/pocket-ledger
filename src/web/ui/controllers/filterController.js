import { esc } from '../views/listView.js';
import { emptyAdv } from '../../domain/query/query.js';
import { xlsxToRows } from '../../domain/import/xlsx.js';
import { draftFromText } from '../../domain/import/import.js';

// 筛选弹层 + 导入（CSV/XLSX 文件、粘贴 CSV）+ 备份合并 / 快照恢复 / 撤回 UI
export function createFilterController({ services: S, ctrl }) {
  const $ = (id) => document.getElementById(id);
  const state = ctrl.state;
  let draft = null;

  function open() {
    draft = JSON.parse(JSON.stringify(Object.assign(emptyAdv(), state.query)));
    render();
    $('filterMask').classList.add('on');
  }
  function close() { $('filterMask').classList.remove('on'); }

  function render() {
    const cats = (state.catsForCache && state.catsForCache.expense) || [];
    const accounts = state.accounts || [];
    const tags = state._tags || [];
    $('filterBody').innerHTML = `
      <div class="fld" style="margin-top:0">金额范围（元）</div>
      <div style="display:flex;gap:8px"><input type="number" inputmode="decimal" id="fMin" placeholder="最低" value="${esc(draft.min)}"><input type="number" inputmode="decimal" id="fMax" placeholder="最高" value="${esc(draft.max)}"></div>
      <div class="fld">日期范围</div>
      <div style="display:flex;gap:8px">
        <button type="button" class="sel-btn" data-sel-date="fStart"><span class="sel-txt">${esc(draft.start || '开始日期')}</span><i>▾</i></button><input type="hidden" id="fStart" value="${esc(draft.start)}">
        <button type="button" class="sel-btn" data-sel-date="fEnd"><span class="sel-txt">${esc(draft.end || '结束日期')}</span><i>▾</i></button><input type="hidden" id="fEnd" value="${esc(draft.end)}">
      </div>
      <div class="fld">分类（可多选，不选=全部）</div>
      <div class="cats" id="fCats">${cats.map((c) => `<button class="cat${draft.cats.indexOf(c.id) >= 0 ? ' sel' : ''}" data-fcat="${esc(c.id)}"><span class="e">${esc(c.emo)}</span>${esc(c.name)}</button>`).join('')}</div>
      <div class="fld">记账人 / 账户</div>
      <div style="display:flex;gap:8px">
        <button type="button" class="sel-btn" data-sel="fMember" data-sel-title="记账人" data-sel-opts="全部|我|TA"><span class="sel-txt">${esc(draft.member || '全部')}</span><i>▾</i></button><input type="hidden" id="fMember" value="${esc(draft.member || '')}">
        <button type="button" class="sel-btn" data-sel="fAcc" data-sel-title="账户" data-sel-opts="全部|${esc(accounts.join('|'))}"><span class="sel-txt">${esc(draft.acc || '全部')}</span><i>▾</i></button><input type="hidden" id="fAcc" value="${esc(draft.acc || '')}">
      </div>
      <div class="fld">标签</div>
      <button type="button" class="sel-btn" data-sel="fTag" data-sel-title="标签" data-sel-opts="全部|${esc(tags.join('|'))}"><span class="sel-txt">${esc(draft.tag || '全部')}</span><i>▾</i></button><input type="hidden" id="fTag" value="${esc(draft.tag || '')}">
      <div class="fld">其他</div>
      <div class="chips" style="margin:0;flex-wrap:wrap;overflow:visible">
        ${[['auto', '仅自动记账'], ['big', '仅大额（≥100）'], ['refund', '仅已退款'], ['reimb', '仅可报销']].map(([k, l]) => `<button class="chip${draft[k] ? ' on' : ''}" data-fflag="${k}">${l}</button>`).join('')}
      </div>
      <div class="sheet-actions"><button class="btn ghost" data-fact="fReset" style="flex:1">重置</button><button class="btn" data-fact="fApply" style="flex:1">应用筛选</button></div>`;
  }

  function collect() {
    const v = (id) => { const el = $(id); return el ? el.value : ''; };
    draft.min = v('fMin'); draft.max = v('fMax'); draft.start = v('fStart'); draft.end = v('fEnd');
    draft.member = v('fMember'); draft.acc = v('fAcc'); draft.tag = v('fTag');
    return draft;
  }

  document.addEventListener('click', async (ev) => {
    const t = ev.target.closest('[data-fcat],[data-fflag],[data-fact]');
    if (!t) return;
    if (t.dataset.fcat) {
      collect();
      const id = t.dataset.fcat;
      const i = draft.cats.indexOf(id);
      if (i >= 0) draft.cats.splice(i, 1); else draft.cats.push(id);
      render(); return;
    }
    if (t.dataset.fflag) { collect(); const k = t.dataset.fflag; draft[k] = !draft[k]; render(); return; }
    const fact = t.dataset.fact;
    if (fact === 'fClose') { close(); return; }
    if (fact === 'fReset') { draft = emptyAdv(); render(); return; }
    if (fact === 'fApply') {
      collect();
      const q = state.query;
      ['min', 'max', 'start', 'end', 'member', 'acc', 'tag', 'auto', 'big', 'refund', 'reimb'].forEach((k) => { q[k] = draft[k]; });
      q.cats = draft.cats.slice();
      state.pageNo = 1;
      close();
      await ctrl.reload(false);
      return;
    }
    /* ---- 导入 / 备份 / 快照 / 撤回 ---- */
    if (fact === 'csvPick') { $('csvFile').click(); return; }
    if (fact === 'reimbRestore') return null;
    if (fact === 'impJsonGo') {
      const code = ($('impJsonText') || {}).value || '';
      const r = await S.backup.importBackupCode(code);
      $('dataOut').textContent = r.ok ? ('合并完成：新增 ' + r.data.added + '，合并 ' + r.data.merged + '，跳过 ' + r.data.skipped) : r.error.message;
      await ctrl.reload(false);
      return;
    }
    if (fact === 'impCsvGo') {
      const text = ($('impCsvText') || {}).value || '';
      const drafts = draftFromText(text, S.clock.today());
      if (!drafts.length) { $('dataOut').textContent = '没有解析到账单记录'; return; }
      const r = await S.records.bulkCreate(drafts, { dedupe: true });
      $('dataOut').textContent = r.ok ? ('导入完成：新增 ' + r.data.added + ' 笔，跳过 ' + r.data.failed.length + ' 笔') : r.error.message;
      await ctrl.reload(false);
      return;
    }
    if (fact === 'snapList') {
      const list = (await S.backup.snapshots()).data || [];
      $('dataOut').innerHTML = list.length
        ? list.map((s) => `<div class="row"><span>${esc(s.date)}</span><button class="btn mini ghost" data-restore="${esc(s.date)}">恢复</button></div>`).join('')
        : '还没有快照';
      return;
    }
    if (fact === 'undoList') {
      const list = (await S.undo.list()).data || [];
      $('dataOut').innerHTML = list.length ? ('最近操作：' + list.slice(-8).reverse().map((x) => esc(x.label)).join('、')) : '没有可撤回的步骤';
      return;
    }
  });

  document.addEventListener('click', async (ev) => {
    const t = ev.target.closest('[data-restore]');
    if (!t) return;
    const r = await S.backup.restore(t.dataset.restore);
    $('dataOut').textContent = r.ok ? ('已恢复到 ' + t.dataset.restore + '（' + r.data.restored + ' 笔）') : r.error.message;
    await ctrl.reload(false);
  });

  document.addEventListener('change', async (ev) => {
    if (ev.target.id !== 'csvFile' || !ev.target.files || !ev.target.files[0]) return;
    const f = ev.target.files[0];
    $('dataOut').textContent = '解析中…';
    try {
      let rows;
      if (/\.xlsx$/i.test(f.name)) {
        rows = await xlsxToRows(await f.arrayBuffer());
      } else {
        const text = await f.text();
        rows = text.replace(/\r/g, '').split('\n').filter((l) => l.trim()).map((l) => l.split(','));
      }
      const drafts = draftFromText(rows.map((r) => r.map((c) => '"' + String(c).replace(/"/g, '""') + '"').join(',')).join('\n'), S.clock.today());
      if (!drafts.length) { $('dataOut').textContent = '文件里没有识别到账单记录（支持微信/支付宝 CSV/XLSX）'; return; }
      const r = await S.records.bulkCreate(drafts, { dedupe: true });
      $('dataOut').textContent = r.ok ? ('导入完成：新增 ' + r.data.added + ' 笔，跳过 ' + r.data.failed.length + ' 笔') : r.error.message;
      await ctrl.reload(false);
    } catch (e) {
      $('dataOut').textContent = '解析失败：' + (e && e.message === 'unsupported' ? '当前系统不支持 XLSX，请改用 CSV' : (e && e.message) || '格式不正确');
    }
    ev.target.value = '';
  });

  return { open, close };
}
