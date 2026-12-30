// 应用内输入 / 确认弹层（替代 window.prompt / confirm，file:// 下系统弹窗体验差且会暂停页面）
let _resolver = null;

function ensure() {
  const $ = (id) => document.getElementById(id);
  if ($('dlgMask')) return;
  const html = document.createElement('div');
  html.className = 'mask';
  html.id = 'dlgMask';
  html.innerHTML = `<div class="sheet dlg-sheet">
    <h2 id="dlgTitle">提示</h2>
    <div id="dlgMsg" class="dlg-msg hidden"></div>
    <input id="dlgInput" type="text" autocomplete="off">
    <div class="sheet-actions">
      <button class="btn ghost" id="dlgCancel" style="flex:1">取消</button>
      <button class="btn" id="dlgOk" style="flex:1">确定</button>
    </div>
  </div>`;
  document.body.appendChild(html);
  $('dlgCancel').addEventListener('click', () => close(null));
  $('dlgOk').addEventListener('click', () => close($('dlgInput').classList.contains('hidden') ? true : $('dlgInput').value));
  html.addEventListener('click', (e) => { if (e.target === html) close(null); });
  $('dlgInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') close($('dlgInput').value); });
}

function close(val) {
  const m = document.getElementById('dlgMask');
  if (m) m.classList.remove('on');
  const r = _resolver; _resolver = null;
  if (r) r(val);
}

function open(title, msg, inputVal, placeholder, numeric) {
  ensure();
  const $ = (id) => document.getElementById(id);
  if (_resolver) close(null);
  $('dlgTitle').textContent = title || '提示';
  const msgEl = $('dlgMsg');
  if (msg) { msgEl.textContent = msg; msgEl.classList.remove('hidden'); } else msgEl.classList.add('hidden');
  const inp = $('dlgInput');
  if (inputVal == null) inp.classList.add('hidden');
  else {
    inp.classList.remove('hidden');
    inp.type = numeric ? 'number' : 'text';
    if (numeric) inp.setAttribute('inputmode', 'decimal'); else inp.removeAttribute('inputmode');
    inp.value = inputVal; inp.placeholder = placeholder || '';
  }
  $('dlgMask').classList.add('on');
  if (inputVal != null) setTimeout(() => { try { inp.focus(); } catch (e) {} }, 60);
  return new Promise((resolve) => { _resolver = resolve; });
}

// 输入弹层：返回 string | null（取消）
export function promptDialog(title, defVal = '', placeholder = '', numeric = true) {
  return open(title, '', defVal, placeholder, numeric);
}
// 确认弹层：返回 true | null
export function confirmDialog(title, msg = '') {
  return open(title, msg, null);
}
export function closeDialog() { close(null); }
