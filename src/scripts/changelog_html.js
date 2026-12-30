// 应用内「更新日志」页内容生成：直接读 /workspace/记账本.html 的 CHANGELOG（唯一来源），
// 保证应用内更新日志与 CHANGELOG.md、发布说明永远一致，不再手抄漏版本。
const fs = require('fs');

const SRC = process.env.CHANGELOG_SRC || '/workspace/记账本.html';
const TAGS = { add: '新增', fix: '修复', ui: '界面', opt: '优化' };

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function readChangelog(file) {
  const src = fs.readFileSync(file || SRC, 'utf8');
  const i = src.indexOf('const CHANGELOG=[');
  if (i < 0) return [];
  const j = src.indexOf('\n];', i);
  if (j < 0) return [];
  const code = src.slice(i, j + 3);
  try {
    // 该文件是仓库内自有数据数组，不含外部输入
    return new Function(code + '; return CHANGELOG;')() || [];
  } catch (e) {
    return [];
  }
}

function render(entries) {
  const list = Array.isArray(entries) ? entries : [];
  if (!list.length) return '<div class="about-foot">暂无更新日志</div>';
  const head = '<div class="cl-head">共 ' + list.length + ' 个版本 · 最新 v' + esc(list[0].v) + '</div>';
  const cards = list.map((e, idx) => {
    const items = (e.items || []).map((it) => {
      const tag = Array.isArray(it) ? it[0] : 'opt';
      const text = Array.isArray(it) ? it[1] : String(it || '');
      const name = TAGS[tag] || tag;
      return '<div class="cl-item"><span class="cl-b cl-b-' + esc(tag) + '">' + esc(name) + '</span><span>' + esc(text) + '</span></div>';
    }).join('');
    return '<div class="about-card cl-card">' +
      '<div class="cl-top"><b>v' + esc(e.v) + '</b>' +
      (idx === 0 ? '<span class="cl-cur">当前版本</span>' : '') +
      '<span class="cl-date">' + esc(e.date || '') + '</span></div>' +
      '<div class="cl-items">' + items + '</div>' +
      '</div>';
  }).join('');
  return head + cards;
}

function buildChangelogHtml(file) {
  return render(readChangelog(file));
}

module.exports = { readChangelog, render, buildChangelogHtml, esc, TAGS };
