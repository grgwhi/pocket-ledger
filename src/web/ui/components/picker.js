// 应用内选择器 / 日期选择器（替代系统白底单选对话框与系统日历）
// 用法：
//   const v = await pickList('账户', ['现金','微信'], '现金');  // 返回选中项字符串，取消返回 null
//   const d = await pickDate('2026-12-31');                    // 返回 'YYYY-MM-DD'；点「清除」返回 ''；取消返回 null
// 页面上用 <button class="sel-btn" data-sel="隐藏input的id" data-sel-title="标题" data-sel-opts="a|b|c">
import { esc } from '../views/listView.js';

let _resolver = null;
const WD = ['一', '二', '三', '四', '五', '六', '日'];

function ensure() {
  const $ = (id) => document.getElementById(id);
  if ($('pkMask')) return;
  const html = document.createElement('div');
  html.className = 'mask';
  html.id = 'pkMask';
  html.innerHTML = `<div class="sheet pk-sheet"><h2 id="pkTitle">请选择</h2><div id="pkBody"></div></div>`;
  document.body.appendChild(html);
  html.addEventListener('click', (e) => {
    if (e.target === html) { close(null); return; }
    const t = e.target.closest('[data-pkv],[data-pkday],[data-pknav],[data-pkact]');
    if (!t) return;
    if (t.dataset.pkv !== undefined) { close(t.dataset.pkv); return; }
    if (t.dataset.pkday !== undefined) {
      const v = t.dataset.pkday;
      _date.sel = _date.sel === v ? '' : v;
      renderDate();
      return;
    }
    if (t.dataset.pknav !== undefined) {
      const d = Number(t.dataset.pknav);
      let y = _date.y, m = _date.m + d;
      if (m < 0) { m = 11; y--; } else if (m > 11) { m = 0; y++; }
      _date.y = y; _date.m = m;
      renderDate();
      return;
    }
    if (t.dataset.pkact === 'cancel') { close(null); return; }
    if (t.dataset.pkact === 'clear') { close(''); return; }
    if (t.dataset.pkact === 'ok') { close(_date.sel || ''); return; }
  });
}

function close(v) {
  const m = document.getElementById('pkMask');
  if (m) m.classList.remove('on');
  const r = _resolver; _resolver = null;
  if (r) r(v);
}

const _date = { y: 2026, m: 0, sel: '' };
const pad2 = (n) => String(n).padStart(2, '0');
const ymd = (y, m, d) => y + '-' + pad2(m + 1) + '-' + pad2(d);

function todayStr() {
  const d = new Date();
  return ymd(d.getFullYear(), d.getMonth(), d.getDate());
}

function parseYmd(s) {
  const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  return { y: Number(m[1]), m: Number(m[2]) - 1, d: Number(m[3]) };
}

function renderDate() {
  const $ = (id) => document.getElementById(id);
  const body = $('pkBody'); if (!body) return;
  const first = new Date(_date.y, _date.m, 1);
  const startWd = (first.getDay() + 6) % 7; // 周一为一周开头
  const days = new Date(_date.y, _date.m + 1, 0).getDate();
  const today = todayStr();
  const sel = _date.sel;
  let cells = '';
  for (let i = 0; i < startWd; i++) cells += '<div class="pk-day blank"></div>';
  for (let d = 1; d <= days; d++) {
    const k = ymd(_date.y, _date.m, d);
    const cls = 'pk-day' + (k === sel ? ' sel' : '') + (k === today ? ' today' : '');
    cells += `<button class="${cls}" data-pkday="${k}">${d}</button>`;
  }
  const headSel = sel || '';
  body.innerHTML = `
    <div class="pk-datehead">${esc(headSel ? headSel.slice(0, 4) + ' 年' : _date.y + ' 年')}</div>
    <div class="pk-datebig">${esc(headSel || '请选择日期')}</div>
    <div class="pk-cal">
      <div class="pk-calbar">
        <button class="pk-nav" data-pknav="-1" aria-label="上个月">‹</button>
        <b>${_date.y}年${_date.m + 1}月</b>
        <button class="pk-nav" data-pknav="1" aria-label="下个月">›</button>
      </div>
      <div class="pk-wd">${WD.map((w) => `<span>${w}</span>`).join('')}</div>
      <div class="pk-grid">${cells}</div>
    </div>
    <div class="sheet-actions pk-acts">
      <button class="btn ghost" data-pkact="clear">清除</button>
      <button class="btn ghost" data-pkact="cancel">取消</button>
      <button class="btn" data-pkact="ok">确定</button>
    </div>`;
}

function openList(title, options, value) {
  ensure();
  const $ = (id) => document.getElementById(id);
  if (_resolver) close(null);
  $('pkTitle').textContent = title || '请选择';
  $('pkBody').innerHTML = `<div class="pk-list">${options.map((o) => `<button class="pk-item${o === value ? ' on' : ''}" data-pkv="${esc(o)}"><span>${esc(o)}</span><i>${o === value ? '✓' : ''}</i></button>`).join('')}</div>
    <div class="sheet-actions"><button class="btn ghost" data-pkact="cancel" style="flex:1">取消</button></div>`;
  $('pkMask').classList.add('on');
  return new Promise((resolve) => { _resolver = resolve; });
}

// 列表单选：返回选中项（string）或 null
export function pickList(title, options, value) {
  return openList(title, options || [], value == null ? '' : String(value));
}

// 日期选择：返回 'YYYY-MM-DD'；点「清除」返回 ''；取消返回 null
export function pickDate(current) {
  ensure();
  const $ = (id) => document.getElementById(id);
  if (_resolver) close(null);
  const cur = parseYmd(current) || parseYmd(todayStr());
  _date.y = cur.y; _date.m = cur.m; _date.sel = parseYmd(current) ? ymd(cur.y, cur.m, cur.d) : '';
  $('pkTitle').textContent = '选择日期';
  renderDate();
  $('pkMask').classList.add('on');
  return new Promise((resolve) => { _resolver = resolve; });
}

export function closePicker() { close(null); }
