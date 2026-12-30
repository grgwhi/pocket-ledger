import { fmt, fmtC, fmtPct } from '../../domain/money.js';
import { weekdayOf } from '../../domain/date.js';

export function odoHtml(text) {
  let h = '';
  for (const ch of String(text)) {
    if (/\d/.test(ch)) h += '<span class="od"><span class="od-s" style="transform:translateY(' + (-Number(ch) * 10) + '%)"><i>0</i><i>1</i><i>2</i><i>3</i><i>4</i><i>5</i><i>6</i><i>7</i><i>8</i><i>9</i></span></span>';
    else h += '<span class="od-c">' + esc(ch) + '</span>';
  }
  return h;
}
const EYE_ON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="2.8"/></svg>';
const EYE_OFF = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3l18 18"/><path d="M10.6 6.1A10.8 10.8 0 0 1 12 5.5c6.4 0 10 6.5 10 6.5a17 17 0 0 1-3.2 4"/><path d="M6.4 6.9A17.4 17.4 0 0 0 2 12s3.6 6.5 10 6.5c1.6 0 3-.4 4.2-.9"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>';
const M = (hide, v) => (hide ? '****' : v);

export const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function heroView(s) {
  const sum = s.summary;
  const hide = s.hideAmount;
  const netStr = hide ? '****' : (sum.netCents < 0 ? '-' : '') + (Math.abs(sum.netCents) / 100).toFixed(2);
  const netHtml = hide ? esc(netStr) : odoHtml(netStr);
  const delta = sum.deltaDir === 'none' ? '' : `<span class="delta">较上月 ${sum.deltaDir === 'up' ? '▲' : '▼'} ${M(hide, fmtC(Math.abs(sum.deltaCents)))}</span>`;
  const b = s.budget;
  const bp = (key, cls, label, spentCents, limitCents, pct, prefix) => {
    const val = limitCents ? ((prefix ? prefix + ' ' : '') + M(hide, fmtC(spentCents) + ' / ' + fmtC(limitCents))) : '未设置';
    return `<div class="hp ${cls}" data-act="${key}"><div class="k"><span>${label}</span></div><div class="kv">${val}</div><div class="bar"><i style="width:${Math.min(100, pct || 0)}%"></i></div></div>`;
  };
  const pb = b
    ? `<div class="pb">
        ${bp('setBudget', b.month.state, '月预算', b.month.spentCents, b.month.budgetCents, b.month.pct)}
        ${bp('setGoal', b.goal.done ? 'ok' : '', '存钱目标', b.goal.savedCents, b.goal.targetCents, b.goal.pct)}
        ${bp('setDayBudget', b.day.state, '每日预算', b.day.spentCents, b.day.limitCents, b.day.pct, '今日')}
        ${bp('setWeekBudget', b.week.state, '每周预算', b.week.spentCents, b.week.limitCents, b.week.pct, '本周')}
      </div>` : '';
  return `<div class="hero">
    <div class="cap">${s.monthLabel}结余 ${delta}</div>
    <div class="net"><small>¥</small><span class="netv${hide ? ' hide-amt' : ''}">${netHtml}</span><button class="eye${hide ? ' off' : ''}" id="eyeBtn" data-act="toggleHide" aria-label="${hide ? '显示金额' : '隐藏金额'}" aria-pressed="${hide ? 'true' : 'false'}">${hide ? EYE_OFF : EYE_ON}</button></div>
    <div class="foot"><span>共 ${sum.totalN} 笔记录</span><span>·</span><span>支出 ${M(hide, fmtC(sum.expCents))}</span></div>
    ${pb}
  </div>`;
}

export function ieRowView(s) {
  const sum = s.summary;
  const dayDiv = s.dayDiv;
  const hide = s.hideAmount;
  const e = hide ? '****' : fmtC(sum.expCents);
  const i = hide ? '****' : fmtC(sum.incCents);
  return `<div class="ie-row">
    <div class="ie-card exp"><div class="top">↗ 本月支出</div><div class="amt">${e}</div><div class="meta">日均 ${hide ? '****' : fmtC(Math.round(sum.expCents / Math.max(1, dayDiv)))} · ${sum.expN} 笔</div></div>
    <div class="ie-card inc"><div class="top">↙ 本月收入</div><div class="amt">${i}</div><div class="meta">${sum.incN} 笔</div></div>
  </div>`;
}

export function listView(s) {
  const rows = s.list;
  if (!rows.length) return `<div class="empty">${s.query.hasFilter ? '没有匹配的记录<br><button class="btn mini" data-act="clearFilter">清除筛选</button>' : '这个月还没有记录<br><button class="btn mini" data-act="openEntryEmpty">记一笔</button>'}</div>`;
  // 按日分组
  const groups = {};
  rows.forEach((r) => { (groups[r.date] = groups[r.date] || []).push(r); });
  let html = '';
  Object.keys(groups).sort().reverse().forEach((d) => {
    let total = 0; groups[d].forEach((r) => { if (!r.refunded) total += r.cents; });
    html += `<div class="day"><b>${Number(d.slice(5, 7))}月${Number(d.slice(8, 10))}日 周${weekdayOf(d)}</b><span>${M(s.hideAmount, fmtC(total))}</span></div>`;
    groups[d].forEach((r) => {
      const c = s.catOf(r.type, r.cat);
      html += `<div class="item ${r.type}${r.refunded ? ' refund' : ''}" data-id="${esc(r.id)}">
        <div class="ic">${esc(c.emo)}</div>
        <div class="mid"><div class="name">${esc(c.name)}${r.auto ? ' <span class="badge">自动</span>' : ''}${r.reimb ? ' <span class="badge">可报销</span>' : ''}${r.refunded ? ' <span class="badge">已退款</span>' : ''}</div>
        <div class="sub">${esc(r.note || '')}${r.account ? ' · ' + esc(r.account) : ''}${r.tag ? ' · #' + esc(r.tag) : ''}</div></div>
        <div class="val">${s.hideAmount ? '****' : (r.type === 'expense' ? '-' : '+') + fmtC(r.cents)}</div>
      </div>`;
    });
  });
  if (s.listHasMore) html += `<div class="empty" id="loadMore" style="padding:14px">下滑加载更多（还剩 ${s.listTotal - rows.length} 条）</div>`;
  return html;
}

export function statsView(s) {
  const st = s.stats;
  if (!st) return '<div class="empty">统计加载中…</div>';
  const hide = s.hideAmount;
  const Mm = (x) => (hide ? '****' : x);
  const cats = st.cats || [];
  // 环形
  const total = cats.reduce((a, c) => a + c.cents, 0) || 1;
  let acc = 0;
  const stops = cats.slice(0, 8).map((c, i) => {
    const from = (acc / total) * 360; acc += c.cents; const to = (acc / total) * 360;
    return `${['#651f2b', '#967130', '#8a3545', '#c79b52', '#4a1620', '#6d5222', '#7d2c3a', '#a48d6c'][i % 8]} ${from}deg ${to}deg`;
  }).join(',');
  const donut = `<div style="display:flex;gap:14px;align-items:center">
    <div style="width:118px;height:118px;border-radius:50%;background:conic-gradient(${stops || '#333 0deg 360deg'});position:relative;flex:none">
      <div style="position:absolute;inset:22px;border-radius:50%;background:var(--t-card);display:flex;flex-direction:column;align-items:center;justify-content:center"><small style="font-size:10px;color:var(--t-sub)">总支出</small><b style="font-size:13px">${Mm(fmtC(total))}</b></div>
    </div>
    <div class="legend">${cats.slice(0, 6).map((c, i) => `<div class="lg"><span class="d" style="background:${['#651f2b', '#967130', '#8a3545', '#c79b52', '#4a1620', '#6d5222'][i % 6]}"></span><span class="n">${esc(c.emo)} ${esc(c.name)}</span><span>${c.pct.toFixed(0)}%</span></div>`).join('')}</div>
  </div>`;
  const rank = cats.slice(0, 6).map((c, i) => `<div class="r"><div class="rt"><b>${esc(c.emo)} ${esc(c.name)}</b><span>${Mm(fmtC(c.cents))} ${c.pct.toFixed(1)}%</span></div><div class="rb"><i style="width:${(c.cents / (cats[0].cents || 1) * 100).toFixed(1)}%;background:linear-gradient(90deg,var(--t-accent2),var(--t-accent))"></i></div></div>`).join('');
  const heat = st.heat;
  const blanks = Array.from({ length: heat.firstWeekday }, () => '<div></div>').join('');
  const daySel = (s.query && s.query.day) || '';
  const cells = heat.days.map((d) => {
    const bg = d.cents ? `rgba(150,113,48,${(0.16 + 0.74 * d.ratio).toFixed(2)})` : 'rgba(150,113,48,.06)';
    return `<div class="heat-cell${daySel === d.date ? ' sel' : ''}" data-date="${d.date}" style="background:${bg}"><span>${d.d}</span>${d.cents ? `<span style="font-size:8px">${hide ? '**' : '¥' + Math.round(d.cents / 100)}</span>` : ''}</div>`;
  }).join('');
  const heatHtml = `<div class="heat-grid">${['日', '一', '二', '三', '四', '五', '六'].map((w) => `<div class="heat-h">${w}</div>`).join('')}${blanks}${cells}</div><div class="guide-bar"><span class="gd">提示</span>点某天跳到当天明细</div>`;
  const trend = st.trend || [];
  const maxT = Math.max(1, ...trend.map((t) => Math.max(t.expCents, t.incCents)));
  const bars = trend.map((t) => `<div class="tcol${t.key === s.month ? ' sel' : ''}" data-trend="${esc(t.key)}" title="${esc(t.key)}"><div class="tb"><i style="height:${t.expCents ? Math.max(2, t.expCents / maxT * 100) : 0}%"></i></div><div class="tl">${esc(t.key.slice(-2))}</div></div>`).join('') || '<div class="empty">暂无趋势</div>';
  const trendHtml = `<div class="trend-scroll" id="trendScroll"><div class="trend">${bars}</div></div>`;
  const trendHint = '<div class="guide-bar"><span class="gd">提示</span>左右滑动查看近 12 个月，点柱子切到对应月份</div>';
  const ins = (st.insights || []).map((x) => `<div class="ins"><div class="k">${esc(x.title)}</div><div class="v">${esc((hide && (x.key === 'avgDay' || x.key === 'maxRec')) ? '****' : x.value)}</div><div class="s">${esc(x.sub)}</div></div>`).join('');
  const bud = st.budget;
  const budgetHtml = bud ? `<div class="card"><h3>预算与目标</h3>
    <div class="row"><div><div class="lbl">月预算</div><div class="sub2">${bud.month.budgetCents ? Mm(fmtC(bud.month.spentCents) + ' / ' + fmtC(bud.month.budgetCents)) : '未设置'}</div></div><button class="btn mini" data-act="setBudget">设置</button></div>
    <div class="row"><div><div class="lbl">存钱目标</div><div class="sub2">${bud.goal.targetCents ? Mm(fmtC(bud.goal.savedCents) + ' / ' + fmtC(bud.goal.targetCents)) : '未设置'}</div></div><button class="btn mini" data-act="setGoal">设置</button></div>
    <div class="row"><div><div class="lbl">每日预算</div><div class="sub2">${bud.day.limitCents ? Mm(fmtC(bud.day.spentCents) + ' / ' + fmtC(bud.day.limitCents)) : '未设置'}</div></div><button class="btn mini" data-act="setDayBudget">设置</button></div>
    <div class="row"><div><div class="lbl">每周预算</div><div class="sub2">${bud.week.limitCents ? Mm(fmtC(bud.week.spentCents) + ' / ' + fmtC(bud.week.limitCents)) : '未设置'}</div></div><button class="btn mini" data-act="setWeekBudget">设置</button></div>
  </div>` : '';
  return `<div class="card"><h3>本月洞察</h3><div class="grid2">${ins}</div></div>
    <div class="card"><h3>支出构成</h3>${donut}</div>
    <div class="card"><h3>分类排行</h3><div class="rank">${rank || '<div class="empty">暂无数据</div>'}</div></div>
    <div class="card"><h3>账单热力图</h3>${heatHtml}<div style="font-size:11px;color:var(--t-sub);margin-top:8px">消费天数 ${heat.activeDays} 天</div></div>
    <div class="card"><h3>近 12 月趋势</h3>${trendHtml}${trendHint}</div>
    ${budgetHtml}
    <div class="card"><h3>本地 AI 分析</h3><div class="sub2" style="font-size:12px;color:var(--t-sub)">仅把汇总数据发给本机 llama-server，离线可用本地摘要</div>
      <div style="display:flex;gap:8px;margin-top:10px"><button class="btn mini" data-act="aiAnalyze">分析本月</button><button class="btn mini ghost" data-act="aiConfig">AI 设置</button></div>
      <div id="aiOut" style="margin-top:10px;font-size:13px;line-height:1.6;color:var(--t-text)"></div></div>`;
}
