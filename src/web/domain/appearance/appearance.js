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

// 外观状态 → body class 列表
export function bodyClasses(st) {
  const out = [];
  const t = st.theme || 'rock';
  if (t !== 'rock' && THEME_IDS.indexOf(t) >= 0) out.push('theme-' + t);
  const wp = st.wallpaper || '';
  if (wp === 'image') out.push('wall-img');
  if (wp && wp.indexOf('custom:') === 0) out.push('wall-custom');
  if (st.glass === false && !st.clearglass) out.push('noglass');
  if (st.clearglass) out.push('clearglass');
  if (st.edgeblur !== false) out.push('edgeblur');
  if (st.smooth) out.push('smooth');
  return out;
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
