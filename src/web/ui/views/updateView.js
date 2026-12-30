import { esc } from './listView.js';

// 「软件更新」全屏页：当前/最新版本、更新源、检查/下载/安装、自动检查、自定义清单地址
export function updateView(s) {
  const st = (s && s.settings) || {};
  const ui = (s && s.upd) || {};
  const u = (s && s.updState) || {};
  const src = st.updSrc === 'gitee' ? 'gitee' : 'gh';
  const latest = u.latest || null;
  const curName = ui.curName || '';
  const curCode = Number(ui.curCode) || 0;
  const hasNew = !!(latest && Number(latest.code) > curCode);
  const checking = u.status === 'checking';
  const downloading = u.status === 'downloading';
  const installed = !!u.path;
  const pct = Math.max(0, Math.min(100, Number(u.percent) || 0));
  const sizeTxt = (n) => (!(n > 0) ? '' : (n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.ceil(n / 1024) + ' KB'));
  const msg = ui.msg || '';
  const msgColor = ui.msgBad ? 'var(--t-exp)' : 'var(--t-sub)';

  let newBox = '';
  if (hasNew) {
    const notes = Array.isArray(latest.notes) ? latest.notes : [];
    const meta = [latest.date, sizeTxt(latest.size)].filter(Boolean).join(' · ');
    newBox = `<div class="upd-new">
      <div class="fld" style="margin-top:0">发现新版本 v${esc(String(latest.name || latest.code))}${meta ? ' · ' + esc(meta) : ''}</div>
      ${notes.length ? `<div class="upd-notes">${notes.map((n) => '• ' + esc(String(n))).join('<br>')}</div>` : ''}
      ${installed
        ? '<button class="btn" data-act="updInstall" style="margin-top:10px">立即安装</button>'
        : (downloading
          ? '<button class="btn" disabled style="margin-top:10px">正在下载…</button>'
          : '<button class="btn" data-act="updDownload" style="margin-top:10px">下载更新包</button>')}
    </div>`;
  }

  return `<div class="about-card">
    <div class="akv"><span class="k">当前版本</span><span class="v">${curName ? 'v' + esc(curName) : '未知'}</span></div>
    <div class="akv"><span class="k">最新版本</span><span class="v">${latest ? 'v' + esc(String(latest.name || latest.code)) : '尚未检查'}</span></div>
    <div class="akv"><span class="k">更新来源</span><span class="v">${src === 'gitee' ? 'Gitee（国内镜像）' : 'GitHub（主仓库）'}</span></div>
  </div>

  <div class="about-card" style="padding-top:12px;padding-bottom:12px">
    <div class="fld" style="margin-top:0">更新源</div>
    <div class="chips" style="margin:0;flex-wrap:wrap;overflow:visible">
      <button class="chip${src === 'gh' ? ' on' : ''}" data-act="updSrc" data-v="gh">GitHub 主仓库</button>
      <button class="chip${src === 'gitee' ? ' on' : ''}" data-act="updSrc" data-v="gitee">Gitee 国内镜像</button>
    </div>
    <div class="upd-desc">新版本发布在 GitHub，Gitee 镜像一份供国内加速。当前所选源连不上时会自动换另一个源再试。</div>
    <div class="upd-btns">
      <button class="btn mini" data-act="updCheck"${checking ? ' disabled' : ''}>${checking ? '正在检查…' : '检查更新'}</button>
      <button class="btn mini ghost" data-act="updOpenPage">打开发布页</button>
    </div>
    <div class="upd-msg" style="color:${msgColor}">${esc(msg)}</div>
    ${(downloading || installed || pct > 0) ? `<div class="upd-prog">
      <div class="upd-bar"><i style="width:${installed ? 100 : pct}%"></i></div>
      <div class="upd-prog-txt">${installed ? '下载完成，可以安装' : '已下载 ' + pct + '%'}</div>
    </div>` : ''}
    ${newBox}
  </div>

  <div class="about-card" style="padding-top:12px;padding-bottom:12px">
    <div class="row" style="border-bottom:0;padding:4px 0">
      <div><div class="lbl">启动时自动检查更新</div><div class="sub2">打开 App 时静默检查，有新版才提示</div></div>
      <button class="switch${st.updAuto ? ' on' : ''}" data-toggle="updAuto"></button>
    </div>
    <div class="upd-desc" style="margin-top:6px">只在检查 / 下载更新时联网，账本数据不会上传。安装由系统弹窗确认，覆盖安装会保留全部数据。</div>
  </div>

  <div class="about-card" style="padding-top:12px;padding-bottom:12px">
    <div class="fld" style="margin-top:0">高级：自定义更新清单地址（一般无需修改，留空用官方默认）</div>
    <div class="fld">GitHub 清单地址</div>
    <input type="text" id="updGhIn" value="${esc(st.updGh || '')}" placeholder="https://github.com/用户/仓库/releases/latest/download/update.json" autocomplete="off">
    <div class="fld">Gitee 清单地址</div>
    <input type="text" id="updGiteeIn" value="${esc(st.updGitee || '')}" placeholder="https://gitee.com/kak007/仓库/raw/master/update.json" autocomplete="off">
    <button class="btn mini ghost" data-act="updSaveCfg" style="margin-top:10px">保存地址</button>
  </div>

  <div class="about-foot">更新由官方发布仓库统一提供 · 好好记账</div>`;
}
