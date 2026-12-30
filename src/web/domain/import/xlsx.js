// 极简 XLSX 读取：ZIP 目录解析 + DecompressionStream('deflate-raw') 解压 + 共享字符串 + 第一个工作表 → 二维数组
// 不依赖第三方库；WebView 不支持 DecompressionStream 时返回 UNSUPPORTED（界面提示改用 CSV）
function u16(b, o) { return b[o] | (b[o + 1] << 8); }
function u32(b, o) { return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16)) + (b[o + 3] * 0x1000000); }

function listZip(buf) {
  const u8 = new Uint8Array(buf);
  // 找 End of Central Directory
  let eocd = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 66000); i--) {
    if (u8[i] === 0x50 && u8[i + 1] === 0x4b && u8[i + 2] === 0x05 && u8[i + 3] === 0x06) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('not zip');
  const count = u16(u8, eocd + 10);
  let off = u32(u8, eocd + 16);
  const files = {};
  for (let n = 0; n < count; n++) {
    if (u8[off] !== 0x50 || u8[off + 1] !== 0x4b) break;
    const method = u16(u8, off + 10);
    const compSize = u32(u8, off + 20);
    const nameLen = u16(u8, off + 28);
    const extraLen = u16(u8, off + 30);
    const commentLen = u16(u8, off + 32);
    const localOff = u32(u8, off + 42);
    const name = new TextDecoder('utf-8').decode(u8.subarray(off + 46, off + 46 + nameLen));
    const lNameLen = u16(u8, localOff + 26);
    const lExtra = u16(u8, localOff + 28);
    const dataStart = localOff + 30 + lNameLen + lExtra;
    files[name] = { method, data: u8.subarray(dataStart, dataStart + compSize) };
    off += 46 + nameLen + extraLen + commentLen;
  }
  return files;
}

async function inflateRaw(u8) {
  if (typeof DecompressionStream === 'undefined') throw Object.assign(new Error('unsupported'), { code: 'UNSUPPORTED' });
  const ds = new DecompressionStream('deflate-raw');
  const stream = new Blob([u8]).stream().pipeThrough(ds);
  const ab = await new Response(stream).arrayBuffer();
  return new Uint8Array(ab);
}

async function readEntry(entry) {
  if (!entry) return '';
  if (entry.method === 0) return new TextDecoder('utf-8').decode(entry.data);
  return new TextDecoder('utf-8').decode(await inflateRaw(entry.data));
}

function unxml(s) {
  return s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
}

function colIdx(ref) {
  const m = String(ref).match(/^([A-Z]+)/); if (!m) return 0;
  let n = 0; for (const ch of m[1]) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

export async function xlsxToRows(arrayBuffer) {
  const files = listZip(arrayBuffer);
  const shared = [];
  const ss = await readEntry(files['xl/sharedStrings.xml']);
  if (ss) {
    const re = /<si>([\s\S]*?)<\/si>/g; let m;
    while ((m = re.exec(ss))) {
      const texts = []; const tre = /<t[^>]*>([\s\S]*?)<\/t>/g; let t;
      while ((t = tre.exec(m[1]))) texts.push(t[1]);
      shared.push(unxml(texts.join('')));
    }
  }
  const sheetName = Object.keys(files).filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort()[0];
  if (!sheetName) throw new Error('no sheet');
  const xml = await readEntry(files[sheetName]);
  const rows = [];
  const rowRe = /<row[^>]*>([\s\S]*?)<\/row>/g; let rm;
  while ((rm = rowRe.exec(xml))) {
    const cells = [];
    const cRe = /<c([^>]*)>([\s\S]*?)<\/c>|<c([^>]*)\/>/g; let cm;
    while ((cm = cRe.exec(rm[1]))) {
      const attrs = cm[1] || cm[3] || '';
      const body = cm[2] || '';
      const ref = (attrs.match(/r="([A-Z]+\d+)"/) || [])[1] || '';
      const type = (attrs.match(/t="(\w+)"/) || [])[1] || '';
      let val = '';
      const vm = body.match(/<v>([\s\S]*?)<\/v>/);
      if (type === 's' && vm) val = shared[Number(vm[1])] || '';
      else if (type === 'inlineStr') { const tm = body.match(/<t[^>]*>([\s\S]*?)<\/t>/); val = tm ? unxml(tm[1]) : ''; }
      else if (vm) val = unxml(vm[1]);
      const idx = ref ? colIdx(ref) : cells.length;
      while (cells.length < idx) cells.push('');
      cells[idx] = val;
    }
    rows.push(cells);
  }
  return rows;
}
