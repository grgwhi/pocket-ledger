import { esc } from './listView.js';
import { fmtC } from '../../domain/money.js';
import { APP_ICONS, APP_NAMES, UI_STYLES, SPLASH_STYLES, SPLASH_SPEEDS, splashMeta } from '../../domain/appearance/appearance.js';

export function settingsView(s) {
  const st = s.settings;
  const themes = (s.themes || []).map((t) => `<button class="chip${st.theme === t.id ? ' on' : ''}" data-theme="${t.id}">${esc(t.name)}</button>`).join('');
  const curUi = st.uiStyle || 'classic';
  const uiStyles = UI_STYLES.map((u) => `<button class="chip${curUi === u.id ? ' on' : ''}" data-uistyle="${u.id}">${esc(u.name)}</button>`).join('');
  const curUiDesc = (UI_STYLES.find((u) => u.id === curUi) || UI_STYLES[0]).desc;
  const sm = splashMeta(st.splashStyle, st.splashSpeed);
  const smDesc = (SPLASH_STYLES.find((x) => x.id === sm.style) || SPLASH_STYLES[0]).desc;
  const appIcon = Number(s.appIcon) || 0;
  const appName = Number(s.appName) || 0;
  const iconOpts = APP_ICONS.map((o) => `<button class="icon-opt${o.id === appIcon ? ' on' : ''}" data-appicon="${o.id}"><img src="${o.src}" alt=""><span>${esc(o.name)}</span></button>`).join('');
  const nameOpts = APP_NAMES.map((n, i) => `<button class="chip${i === appName ? ' on' : ''}" data-appname="${i}">${esc(n)}</button>`).join('');
  return `<div class="sec"><span>外观</span></div>
  <div class="card"><h3>应用图标与名称 <span class="hint">仅安装版生效</span></h3>
    <div class="sub2">在桌面上换一个图标样式和显示名称。切换后桌面图标会稍后刷新（可能几秒）。</div>
    <div class="fld">图标样式</div>
    <div class="icon-row">${iconOpts}</div>
    <div class="fld">应用名称</div>
    <div class="chips" style="margin:0;flex-wrap:wrap;overflow:visible">${nameOpts}</div>
    <div class="sub2" id="appearMsg" style="margin-top:10px">当前：${esc(APP_NAMES[appName])} · ${esc(APP_ICONS[appIcon].name)} 图标</div>
  </div>
  <div class="card"><h3>界面风格 <span class="hint">不改配色，只换布局与材质</span></h3>
    <div class="chips" style="margin:0;flex-wrap:wrap;overflow:visible">${uiStyles}</div>
    <div class="sub2 ui-desc" id="uiStyleDesc" style="margin-top:10px">当前：${esc(curUiDesc)}</div>
  </div>
  <div class="card"><h3>开屏动画 <span class="hint">启动时播放，可选 1～3 秒</span></h3>
    <div class="fld" style="margin-top:0">动画风格</div>
    <div class="chips" style="margin:0;flex-wrap:wrap;overflow:visible">${SPLASH_STYLES.map((x) => `<button class="chip${(st.splashStyle || 'prism') === x.id ? ' on' : ''}" data-splash="${x.id}">${esc(x.name)}</button>`).join('')}</div>
    <div class="fld">动画时长</div>
    <div class="chips" style="margin:0;flex-wrap:wrap;overflow:visible">${SPLASH_SPEEDS.map((x) => `<button class="chip${(st.splashSpeed || 'normal') === x.id ? ' on' : ''}" data-splashspeed="${x.id}">${esc(x.name)} · ${(x.holdMs + x.fadeMs) / 1000}s</button>`).join('')}</div>
    <div class="sub2 ui-desc" id="splashDesc" style="margin-top:10px">当前：${esc(sm.styleName)} · ${esc(sm.speedName)}（约 ${((sm.holdMs + sm.fadeMs) / 1000).toFixed(2)} 秒）— ${esc(smDesc)}</div>
    <div style="display:flex;gap:8px;margin-top:10px"><button class="btn mini ghost" data-act="replaySplash">重播开屏动画</button></div>
  </div>
  <div class="card"><h3>主题配色</h3><div class="chips" style="margin:0;flex-wrap:wrap;overflow:visible">${themes}</div></div>
  <div class="card"><h3>壁纸与效果</h3>
    <div class="row"><div><div class="lbl">自定义壁纸颜色</div><div class="sub2">选一个纯色</div></div><input type="color" id="wallColor" value="${st.wallpaper && st.wallpaper.indexOf('custom:') === 0 ? st.wallpaper.slice(7) : '#141312'}" style="width:52px;height:36px;border:0;background:none"></div>
    <div class="row"><div><div class="lbl">自定义壁纸图片</div><div class="sub2">从相册选图（自动压缩）</div></div><div style="display:flex;gap:6px"><input type="file" id="wallFile" accept="image/*" class="hidden"><button class="btn mini" data-act="wallPick">选图</button><button class="btn mini ghost" data-act="wallClear">清除</button></div></div>
    <div class="row"><div><div class="lbl">隐藏金额</div><div class="sub2">金额显示为 ****</div></div><button class="switch${st.hide ? ' on' : ''}" data-toggle="hide"></button></div>
    <div class="row"><div><div class="lbl">流畅模式</div><div class="sub2">关闭实时模糊与动效</div></div><button class="switch${st.smooth ? ' on' : ''}" data-toggle="smooth"></button></div>
  </div>
  <div class="sec"><span>数据</span></div>
  <div class="card"><h3>导入导出与备份</h3>
    <div style="display:flex;flex-wrap:wrap;gap:8px">
      <button class="btn mini" data-act="expCsv">导出 CSV</button>
      <button class="btn mini ghost" data-act="expJson">生成备份码</button>
      <button class="btn mini ghost" data-act="impJson">合并备份码</button>
      <button class="btn mini ghost" data-act="csvPick">导入账单文件（CSV/XLSX）</button>
      <button class="btn mini ghost" data-act="snapNow">立即快照</button>
      <button class="btn mini ghost" data-fact="snapList">查看快照</button>
      <button class="btn mini ghost" data-fact="undoList">最近操作</button>
    </div>
    <input type="file" id="csvFile" accept=".csv,.xlsx,text/csv" class="hidden">
    <div class="fld">粘贴账单 CSV 文本</div>
    <textarea id="impCsvText" rows="3" placeholder="把 CSV 内容粘贴到这里…"></textarea>
    <button class="btn mini ghost" data-fact="impCsvGo" style="margin-top:8px">从文本导入</button>
    <div class="fld">合并备份码</div>
    <textarea id="impJsonText" rows="3" placeholder="粘贴对方备份码，点下面按钮合并"></textarea>
    <button class="btn mini ghost" data-fact="impJsonGo" style="margin-top:8px">合并导入</button>
    <div id="dataOut" style="font-size:12px;color:var(--t-sub);margin-top:8px;line-height:1.6"></div>
  </div>
  <div class="card"><h3>本地 AI 分析（llama-server）</h3>
    <div class="row"><div><div class="lbl">启用本地 AI</div><div class="sub2">默认关闭；仅本地请求，不上传云端</div></div><button class="switch${(st.ai && st.ai.enabled) ? ' on' : ''}" data-toggle="ai.enabled"></button></div>
    <div class="fld">服务地址</div><input type="text" id="aiUrl" value="${esc((st.ai && st.ai.baseUrl) || 'http://127.0.0.1:8080')}" placeholder="http://127.0.0.1:8080">
    <div class="fld">模型名（可留空）</div><input type="text" id="aiModel" value="${esc((st.ai && st.ai.model) || '')}">
    <div style="display:flex;gap:8px;margin-top:10px"><button class="btn mini" data-act="aiSave">保存</button><button class="btn mini ghost" data-act="aiTest">测试连接</button></div>
    <div id="aiCfgOut" style="font-size:12px;color:var(--t-sub);margin-top:8px"></div>
  </div>
  <div class="sec"><span>安全</span></div>
  <div class="card"><h3>隐私锁</h3>
    <div class="row"><div><div class="lbl">4 位 PIN 锁</div><div class="sub2">开启后每次打开需输入密码</div></div><button class="switch${st.pin ? ' on' : ''}" data-act="togglePin"></button></div>
    <div class="fld">设置 / 修改 PIN</div><input type="password" inputmode="numeric" maxlength="4" id="pinIn" placeholder="****">
  </div>
  <div class="sec"><span>其他</span></div>
  <div class="card">
    <div class="row" data-act="openAbout"><div><div class="lbl">关于软件</div><div class="sub2">作者与免责声明</div></div><span>›</span></div>
    <div class="row" data-act="openChangelog"><div><div class="lbl">更新日志</div><div class="sub2">各版本改动</div></div><span>›</span></div>
    <div class="row" data-act="openUpdate"><div><div class="lbl">检查更新</div><div class="sub2">${s.upd && s.upd.curName ? '当前 v' + esc(s.upd.curName) + ' · ' : ''}GitHub 主仓库 · Gitee 镜像</div></div><span>›</span></div>
    <div class="row" data-act="openDonate"><div><div class="lbl">捐赠</div><div class="sub2">请我喝杯咖啡</div></div><span>›</span></div>
  </div>`;
}

export function entrySheetView(s) {
  const cats = s.catsForType || [];
  return `<div class="type-toggle"><button class="exp${s.entry.type === 'expense' ? ' on' : ''}" data-entry-type="expense">↗ 支出</button><button class="inc${s.entry.type === 'income' ? ' on' : ''}" data-entry-type="income">↙ 收入</button></div>
  <div class="amount-box"><span style="font-size:24px;font-weight:800">¥</span><input id="amtIn" value="${esc(s.entry.expr)}" readonly placeholder="0.00"></div>
  <div class="kpad">${['7', '8', '9', '⌫', '4', '5', '6', '+', '1', '2', '3', '-', '0', '.', '=', '完成'].map((k) => `<button class="kb${k === '完成' ? ' ok' : ''}${'+-=⌫'.indexOf(k) >= 0 ? ' op' : ''}" data-key="${k}">${k}</button>`).join('')}</div>
  <div class="fld">分类</div>
  <div class="cats">${cats.map((c) => `<button class="cat${s.entry.cat === c.id ? ' sel' : ''}" data-cat="${c.id}"><span class="e">${esc(c.emo)}</span>${esc(c.name)}</button>`).join('')}</div>
  <div class="fld">详情</div>
  <div style="display:flex;gap:8px"><button type="button" class="sel-btn" data-sel-date="dateIn" style="flex:0 0 44%"><span class="sel-txt">${esc(s.entry.date || '选择日期')}</span><i>▾</i></button><input type="hidden" id="dateIn" value="${esc(s.entry.date)}"><input type="text" id="noteIn" placeholder="备注（可选）" maxlength="40" style="flex:1 1 0;min-width:0" value="${esc(s.entry.note || '')}"></div>
  <div style="display:flex;gap:8px;margin-top:8px"><button type="button" class="sel-btn" data-sel="accSel" data-sel-title="账户" data-sel-opts="${esc((s.accounts || []).join('|'))}"><span class="sel-txt">${esc(s.entry.account || (s.accounts || [])[0] || '选择账户')}</span><i>▾</i></button><input type="hidden" id="accSel" value="${esc(s.entry.account || (s.accounts || [])[0] || '')}"><button type="button" class="sel-btn" data-sel="memberSel" data-sel-title="记账人" data-sel-opts="我|TA" style="flex:0 0 34%"><span class="sel-txt">${esc(s.entry.member || '我')}</span><i>▾</i></button><input type="hidden" id="memberSel" value="${esc(s.entry.member || '我')}"></div>
  <div style="display:flex;gap:8px;margin-top:8px"><button class="chip${s.entry.refunded ? ' on' : ''}" data-flag="refunded">已退款</button><button class="chip${s.entry.reimb ? ' on' : ''}" data-flag="reimb">可报销</button><button class="chip${s.entry.keepOpen ? ' on' : ''}" data-flag="keepOpen">保存后继续记</button></div>
  <div style="display:flex;gap:8px;margin-top:14px"><button class="btn" style="flex:1" data-act="saveEntry">保存</button>${s.entry.id ? '<button class="btn ghost" data-act="delEntry">删除</button>' : ''}<button class="btn ghost" data-act="closeEntry">取消</button></div>`;
}
