export const THEMES = [
  { id: 'rock', name: '三色 · 深色', dark: true },
  { id: 'paper', name: '纸本 · 浅色', dark: false },
  { id: 'cool', name: '雾蓝 · 深色', dark: true },
  { id: 'nebula', name: '梦境星云', dark: true },
  { id: 'aurora', name: '极光深海', dark: true },
  { id: 'steel', name: '冷银 · 曜石红', dark: true },
  { id: 'cream', name: '奶霜 · 暖白', dark: false },
  { id: 'liquid', name: '液态玻璃 · 极光', dark: true },
];
export const THEME_IDS = THEMES.map((t) => t.id);
export function themeMeta(id) { return THEMES.find((t) => t.id === id) || THEMES[0]; }

// 界面风格（UI 样式）：只改布局/材质/圆角/层次，不改配色（配色仍由主题决定）
export const UI_STYLES = [
  { id: 'classic', name: '经典卡片', desc: '原版：渐变卡片 + 圆角' },
  { id: 'glass', name: '液态玻璃', desc: '四极柔光底场 + 清透玻璃卡 + 顶左镜面亮棱 + 焦散彩影' },
  { id: 'line', name: '极简线框', desc: '无阴影无渐变，1px 细线框 + 紧凑留白' },
  { id: 'tile', name: '数据瓷砖', desc: '实底瓷砖卡 + 顶部强调条 + 大号数字' },
  { id: 'soft', name: '柔光拟物', desc: '同色底 + 双向柔光投影，按键有按下去的凹感' },
  { id: 'brutal', name: '硬边投影', desc: '2px 描边 + 右下硬投影，复古印刷海报感' },
  { id: 'pill', name: '胶囊圆角', desc: '卡片与按钮全用大圆角 / 胶囊形，圆润亲和' },
  { id: 'tight', name: '紧凑高密', desc: '缩小内边距与字号，一屏显示更多明细' },
  { id: 'grid', name: '方格手账', desc: '点阵手账纸底 + 虚线边框卡片，纸本笔记感' },
  { id: 'mono', name: '等宽终端', desc: '等宽字体 + 方角细框 + 命令行前缀提示符' },
];
export const UI_STYLE_IDS = UI_STYLES.map((u) => u.id);
export function uiStyleMeta(id) { return UI_STYLES.find((u) => u.id === id) || UI_STYLES[0]; }

// 开屏动画风格 / 时长（html 上的 sp-* / spd-* 类，启动瞬间由 localStorage 同步读取）
export const SPLASH_STYLES = [
  { id: 'prism', name: '棱镜聚光', desc: '斜向扫光掠过，印章弹入，名称上浮' },
  { id: 'ink', name: '墨染晕开', desc: '墨色从中心晕开，印章由虚变实' },
  { id: 'seal', name: '印章落款', desc: '印章盖下回弹，印纹扩散，字距展开' },
  { id: 'wave', name: '液面升起', desc: '一层波浪自下而上托起印章' },
];
export const SPLASH_STYLE_IDS = SPLASH_STYLES.map((x) => x.id);
export const SPLASH_SPEEDS = [
  { id: 'fast', name: '较快', inMs: 700, holdMs: 1100, fadeMs: 260 },
  { id: 'normal', name: '标准', inMs: 1100, holdMs: 1800, fadeMs: 340 },
  { id: 'slow', name: '舒缓', inMs: 1600, holdMs: 2800, fadeMs: 460 },
];
export const SPLASH_SPEED_IDS = SPLASH_SPEEDS.map((x) => x.id);
export function splashMeta(style, speed) {
  const st = SPLASH_STYLES.find((x) => x.id === style) || SPLASH_STYLES[0];
  const sp = SPLASH_SPEEDS.find((x) => x.id === speed) || SPLASH_SPEEDS[1];
  return { style: st.id, styleName: st.name, speed: sp.id, speedName: sp.name, inMs: sp.inMs, holdMs: sp.holdMs, fadeMs: sp.fadeMs, totalMs: sp.holdMs + sp.fadeMs };
}
// 开屏配置的本地同步副本（启动首帧 & hideSplash 都用它，不等 IndexedDB）
export const SPLASH_LS_KEY = 'pl_splash';
export function splashLocalConfig(st) {
  return { style: SPLASH_STYLE_IDS.indexOf(st && st.splashStyle) >= 0 ? st.splashStyle : 'prism', speed: SPLASH_SPEED_IDS.indexOf(st && st.splashSpeed) >= 0 ? st.splashSpeed : 'normal' };
}

// 外观状态 → body class 列表
export function bodyClasses(st) {
  const out = [];
  const t = st.theme || 'rock';
  if (t !== 'rock' && THEME_IDS.indexOf(t) >= 0) out.push('theme-' + t);
  const wp = st.wallpaper || '';
  if (wp === 'image') out.push('wall-img');
  if (wp && wp.indexOf('custom:') === 0) out.push('wall-custom');
  if (st.glass === false) out.push('noglass');
  if (st.edgeblur !== false) out.push('edgeblur');
  if (st.smooth) out.push('smooth');
  const ui = st.uiStyle || 'classic';
  if (ui !== 'classic' && UI_STYLE_IDS.indexOf(ui) >= 0) out.push('ui-' + ui);
  return out;
}
// 应用图标与名称（对应 AndroidManifest 里的 6×4 个 activity-alias：Alias_<icon>_<name>）
export const APP_ICONS = [
  { id: 0, name: '原图', src: 'img/ic0.png' },
  { id: 1, name: '紫蓝', src: 'img/ic1.png' },
  { id: 2, name: '暖橙', src: 'img/ic2.png' },
  { id: 3, name: '青绿', src: 'img/ic3.png' },
  { id: 4, name: '猫咪记账', src: 'img/ic4.png' },
  { id: 5, name: '猫咪耳机', src: 'img/ic5.png' },
];
export const APP_NAMES = ['口袋账本', '记账本', '小账本', '每日记账'];
// 原生 getAppearance() 返回 "图标序号,名称序号"，越界或脏值回落到 0
export function parseAppearance(str) {
  const parts = String(str == null ? '' : str).split(',');
  const clamp = (v, max) => { const n = parseInt(v, 10); return Math.max(0, Math.min(max, isFinite(n) ? n : 0)); };
  return { icon: clamp(parts[0], APP_ICONS.length - 1), name: clamp(parts[1], APP_NAMES.length - 1) };
}

export function wallpaperCss(wp, wallImage, dark) {
  if (wp === 'image' && wallImage) {
    const ovl = dark ? 'rgba(9,9,11,.80),rgba(9,9,11,.88)' : 'rgba(244,245,250,.62),rgba(244,245,250,.70)';
    return 'linear-gradient(' + ovl + '), url("' + wallImage + '") center/cover no-repeat fixed';
  }
  if (wp && wp.indexOf('custom:') === 0) {
    const c = wp.slice(7);
    return 'linear-gradient(180deg,' + c + ',' + c + ')';
  }
  return '';
}
