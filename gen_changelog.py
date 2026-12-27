# -*- coding: utf-8 -*-
"""解析 记账本.html 里的 CHANGELOG，生成 CHANGELOG.md / 各版本详细说明 JSON"""
import re, json

HTML = '/workspace/记账本.html'
s = open(HTML, encoding='utf-8').read()
i = s.index('const CHANGELOG=[')
j = s.index('\n];', i) + 3
blk = s[i:j]

entry_re = re.compile(r"\{v:'([^']+)',\s*date:'([^']+)'(?:,\s*cur:true)?,\s*items:\[(.*?)\]\s*\}", re.S)
item_re = re.compile(r"\['(\w+)',\s*'((?:[^'\\]|\\.)*)'\]")

TAGNAME = {'add': '新增', 'opt': '优化', 'fix': '修复', 'ui': '界面'}

entries = []
for m in entry_re.finditer(blk):
    v, date, src = m.group(1), m.group(2), m.group(3)
    items = []
    for im in item_re.finditer(src):
        tag, txt = im.group(1), im.group(2)
        txt = txt.replace('\\/', '/').replace("\\'", "'").replace('\\\\', '\\')
        items.append((tag, txt))
    entries.append({'v': v, 'date': date, 'items': items})

print('versions:', len(entries), 'items:', sum(len(e['items']) for e in entries))
json.dump(entries, open('/tmp/changelog.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)

# ---- CHANGELOG.md ----
out = []
out.append('# 更新日志 / Changelog\n')
out.append('口袋账本（Pocket Ledger）各版本的改动明细。应用内「我的 → 更新日志」显示的是同一份内容。\n')
out.append('标签：**新增** / **优化** / **修复** / **界面**\n')
out.append('最新版本：**v%s**\n' % entries[0]['v'])
out.append('---\n')
for e in entries:
    out.append('## v%s（%s）\n' % (e['v'], e['date']))
    for tag, txt in e['items']:
        out.append('- **[%s]** %s' % (TAGNAME.get(tag, tag), txt))
    out.append('')
md = '\n'.join(out).strip() + '\n'
open('/workspace/ledger_release/CHANGELOG.md', 'w', encoding='utf-8').write(md)
print('CHANGELOG.md bytes', len(md.encode('utf-8')))

# ---- 每个版本用于 Release body 的详细说明 ----
bodies = {}
for e in entries:
    lines = []
    for tag, txt in e['items']:
        lines.append('- **[%s]** %s' % (TAGNAME.get(tag, tag), txt))
    lines.append('')
    lines.append('**安装包**：`pocket-ledger-v%s.apk`（同签名覆盖安装，保留全部数据）' % e['v'])
    lines.append('**完整更新日志**：https://github.com/grgwhi/pocket-ledger/blob/main/CHANGELOG.md')
    bodies['v' + e['v']] = '\n'.join(lines)
json.dump(bodies, open('/tmp/release_bodies.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('sample body v65:\n', bodies['v65.0'][:500])
