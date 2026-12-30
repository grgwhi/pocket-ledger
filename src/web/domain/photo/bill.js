// 照片识账 · 账单文本解析（纯函数，无 DOM）
// 来源：旧版单文件 parseBillText / parseBillRecords（v51～v68 训练的微信/支付宝账单截图规则）
// 训练样本：微信支付聊天列表长截图（多笔卡片）、微信支付/拼多多 账单详情页（单笔）、浅色/深色截图

/* ---------------- 基础工具 ---------------- */
const pad2 = (n) => String(n).padStart(2, '0');
const toC = (v) => Math.round(v * 100) / 100;
function fmtYmd(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }

export function normLines(text) {
  let raw = String(text || '').replace(/\r/g, '').replace(/\u00a0/g, ' ');
  raw = raw.replace(/[，]/g, ',').replace(/[－—–−‒﹣]/g, '-').replace(/[＋]/g, '+').replace(/[：]/g, ':').replace(/[￥]/g, '¥');
  return raw.split('\n').map((s) => s.replace(/\s+/g, ' ').trim()).filter((s) => s.length);
}
const collapseCJK = (s) => String(s || '').replace(/([一-龥])\s+(?=[一-龥])/g, '$1');

/* ---------------- 收支分类（应用内置分类 id） ---------------- */
const EXP_IDS = ['food', 'shop', 'traffic', 'home', 'fun', 'bill', 'med', 'study', 'red', 'transfer', 'other'];
const INC_IDS = ['salary', 'bonus', 'invest', 'parttime', 'redin', 'refund', 'transfer', 'otherin'];

export function guessExpenseCat(desc, ttype) {
  desc = String(desc || ''); const tt = String(ttype || ''); const all = desc + ' ' + tt;
  if (/转账|资金往来|收钱|发红包|微信红包|零钱通|零钱提现|提现/.test(tt)) return 'transfer';
  // AI / 订阅 / 云服务 → 娱乐（与旧版一致）；训练样本：杭州深度求索（DeepSeek）
  if (/深度求索|DeepSeek|OpenAI|ChatGPT|Claude|Gemini|API服务|API|订阅|云服务|服务器|域名|软件|应用内购买/i.test(desc)) return 'fun';
  if (/餐|饭|面|外卖|奶茶|咖啡|锅|烧烤|食堂|零食|水果|饮|早餐|午餐|晚餐|夜宵|鲜|饺|粉|粥|茶|汉堡|披萨|寿司|自助|coffee|luckin|starbucks|kfc|mcdonald|milk tea|美团|饿了么|华莱士|肯德基|麦当劳|德克士|蜜雪|古茗|茶百道|沪上|沙县|米线|麻辣烫|卤|快餐|小吃|烤鸡|烤鸭|烤鱼|酱香饼|关东煮|东煮|饼/i.test(desc)) return 'food';
  if (/地铁|公交|打车|滴滴|高铁|火车|机票|加油|交通|出行|停车|单车|哈啰|骑行|ETC|高速|航空|汽车/.test(desc)) return 'traffic';
  if (/超市|购物|淘宝|京东|拼多多|商城|服饰|数码|便利|百货|母婴|鞋|衣|手机|电脑|电器|家居|快递|物流/.test(desc)) return 'shop';
  if (/水费|电费|燃气|话费|宽带|物业|房租|网费|充电|油费|通讯|流量|充值|中国移动|中国联通|中国电信|缴费/.test(desc)) return 'bill';
  if (/药|医院|诊所|体检|挂号|医疗|牙科|视光/.test(desc)) return 'med';
  if (/电影|游戏|会员|演出|KTV|娱乐|影票|门票|旅游|酒店|住宿|网吧|健身|运动/.test(desc)) return 'fun';
  if (/教育|培训|学费|课程|书店|图书|文具|考试/.test(desc)) return 'study';
  if (/红包/.test(desc)) return 'red';
  if (/工资|薪/.test(desc)) return 'salary';
  if (/退款|退回/.test(desc)) return 'refund';
  if (/转账|收钱|发红包/.test(all)) return 'transfer';
  return 'other';
}
export function guessIncomeCat(desc, ttype) {
  const all = String(desc || '') + ' ' + String(ttype || '');
  if (/红包/.test(all)) return 'redin';
  if (/退款|退回/.test(all)) return 'refund';
  if (/工资|薪|代发/.test(all)) return 'salary';
  if (/奖金|绩效|补贴|报销/.test(all)) return 'bonus';
  if (/理财|基金|收益|利息|分红|余额宝|零钱通/.test(all)) return 'invest';
  if (/兼职|外快|稿费|佣金/.test(all)) return 'parttime';
  if (/转账|收钱|转入/.test(all)) return 'transfer';
  return 'otherin';
}
function safeCat(isIncome, src) {
  const c = isIncome ? guessIncomeCat(src) : guessExpenseCat(src);
  const ids = isIncome ? INC_IDS : EXP_IDS;
  return ids.indexOf(c) >= 0 ? c : (isIncome ? 'otherin' : 'other');
}

/* ---------------- 单笔：账单详情页 ---------------- */
export function parseBillText(text, opts = {}) {
  const now = opts.now instanceof Date ? opts.now : new Date();
  const today = opts.today || fmtYmd(now);
  const raw = normLines(text).join('\n');
  const lines = normLines(text);
  const out = { amount: 0, date: today, time: '', merchant: '', merchantFull: '', goods: '', income: false, cat: 'other', ts: now.getTime(), platform: '', account: '' };
  const validAmt = (v) => v > 0 && v < 100000000;
  const NUM = '((?:\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.\\d{1,2})?)';
  let amtLine = -1, amtSign = '';

  /* 0) 平台 / 账户 */
  if (/微信|财付通|零钱|腾讯/.test(raw)) out.platform = '微信';
  else if (/支付宝|余额宝|花呗|蚂蚁/.test(raw)) out.platform = '支付宝';
  if (out.platform && Array.isArray(opts.accounts) && opts.accounts.indexOf(out.platform) >= 0) out.account = out.platform;

  /* 1) 金额 */
  const kw = raw.match(new RegExp('(?:实付|合计|总计|应付|支付金额|付款金额|订单金额|交易金额|小计|金额)\\s*:?\\s*([+\\-]?)\\s*¥?\\s*' + NUM));
  if (kw) { const v = parseFloat(kw[2].replace(/,/g, '')); if (validAmt(v)) { out.amount = toC(v); amtSign = kw[1] || ''; } }
  if (!out.amount) {
    for (let i = 0; i < lines.length; i++) {
      const L = lines[i];
      if (/(单号|编号|卡号|订单号|流水号|商户号|时间|日期|电话|尾号)/.test(L)) continue;
      const m = L.match(/^([+\-])?\s*¥?\s*([+\-])?\s*([一])?\s*((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?)$/);
      if (!m) continue;
      const sign = m[1] || m[2] || (m[3] ? '-' : '');
      const str = m[4], v = parseFloat(str.replace(/,/g, ''));
      if (!validAmt(v)) continue;
      const hasDot = str.indexOf('.') >= 0, hasYen = L.indexOf('¥') >= 0;
      if (!hasDot && !hasYen && !sign) continue;
      out.amount = toC(v); amtSign = sign; amtLine = i; break;
    }
  }
  if (!out.amount) {
    const m = raw.match(new RegExp('([+\\-])?\\s*¥\\s*([+\\-])?\\s*' + NUM));
    if (m) { const v = parseFloat(m[3].replace(/,/g, '')); if (validAmt(v)) { out.amount = toC(v); amtSign = m[1] || m[2] || ''; } }
  }
  if (!out.amount) {
    const m = raw.match(new RegExp('([+\\-])?\\s*' + NUM + '\\s*元'));
    if (m) { const v = parseFloat(m[2].replace(/,/g, '')); if (validAmt(v)) { out.amount = toC(v); amtSign = m[1] || ''; } }
  }
  if (!out.amount) {
    const m = raw.match(new RegExp('(?:支付|付款|收款|消费|扣款|支出|收入|转账)\\s*:?\\s*([+\\-])?\\s*¥?\\s*' + NUM));
    if (m) { const v = parseFloat(m[2].replace(/,/g, '')); if (validAmt(v)) { out.amount = toC(v); amtSign = m[1] || ''; } }
  }
  if (!out.amount) {
    const all = [...raw.matchAll(/¥\s*(\d+(?:\.\d+)?)/g)].map((m) => parseFloat(m[1])).filter((v) => v > 0 && v < 1000000);
    if (all.length) out.amount = toC(Math.max.apply(null, all));
  }
  if (amtLine < 0 && out.amount) {
    const cands = [out.amount.toFixed(2), String(out.amount)];
    for (const c of cands) {
      for (let i = 0; i < lines.length; i++) {
        if (lines[i].replace(/,/g, '').indexOf(c) >= 0 && !/^\d{4}\s*[-\/年]/.test(lines[i])) { amtLine = i; break; }
      }
      if (amtLine >= 0) break;
    }
  }

  /* 2) 时间 */
  let dateStr = '', timeStr = '';
  const timeKey = /支付时间|交易时间|付款时间|创建时间|下单时间|消费时间|退款时间|入账时间|到账时间/;
  const scan = lines.filter((L) => timeKey.test(L)).concat(lines);
  const fullRe = /(\d{4})\s*[-\/年.]\s*(\d{1,2})\s*[-\/月.]\s*(\d{1,2})\s*日?(?:\s*(\d{1,2}):(\d{2})(?::(\d{2}))?)?/;
  for (const L of scan) {
    const m = L.match(fullRe);
    if (m && +m[2] >= 1 && +m[2] <= 12 && +m[3] >= 1 && +m[3] <= 31) {
      dateStr = m[1] + '-' + pad2(m[2]) + '-' + pad2(m[3]);
      if (m[4] != null && +m[4] < 24 && +m[5] < 60) timeStr = pad2(m[4]) + ':' + m[5] + (m[6] ? ':' + m[6] : '');
      break;
    }
  }
  if (!dateStr) {
    const mdRe = /(?:^|[^\d])(\d{1,2})\s*[-\/月.]\s*(\d{1,2})\s*日?(?:\s*(\d{1,2}):(\d{2})(?::(\d{2}))?)?/;
    for (const L of scan) {
      const m = L.match(mdRe);
      if (m && +m[1] >= 1 && +m[1] <= 12 && +m[2] >= 1 && +m[2] <= 31) {
        dateStr = now.getFullYear() + '-' + pad2(m[1]) + '-' + pad2(m[2]);
        if (m[3] != null && +m[3] < 24 && +m[4] < 60) timeStr = pad2(m[3]) + ':' + m[4] + (m[5] ? ':' + m[5] : '');
        break;
      }
    }
  }
  if (!dateStr) {
    const rel = raw.match(/(今天|昨天|前天)\s*(\d{1,2}):(\d{2})/);
    if (rel) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (rel[1] === '昨天' ? 1 : rel[1] === '前天' ? 2 : 0));
      dateStr = fmtYmd(d);
      timeStr = pad2(rel[2]) + ':' + rel[3];
    }
  }
  if (!dateStr && !timeStr) {
    const t1 = raw.match(/(?:支付时间|交易时间|付款时间)\s*:?\s*(\d{1,2}):(\d{2})(?::(\d{2}))?/);
    if (t1 && +t1[1] < 24 && +t1[2] < 60) timeStr = pad2(t1[1]) + ':' + t1[2] + (t1[3] ? ':' + t1[3] : '');
  }
  out.date = dateStr || today; out.time = timeStr;
  out.ts = now.getTime();
  if (dateStr && timeStr) {
    const dp = dateStr.split('-').map(Number), tp = timeStr.split(':').map(Number);
    const dt = new Date(dp[0], dp[1] - 1, dp[2], tp[0] || 0, tp[1] || 0, tp[2] || 0);
    if (!isNaN(dt.getTime())) out.ts = dt.getTime();
  }

  /* 3) 商家 */
  const labelOnly = /^(全部账单|账单|账单详情|支付成功|当前状态|支付时间|交易时间|商品|商品说明|商户全称|商户名称|收单机构|支付方式|交易单号|商户单号|账单服务|对订单有疑惑|发起群收款|收款方备注|交易说明|备注|说明|合计|实付|订单金额|查看|更多|完成|关闭|返回|服务|交易详情|交易服务|查看商家订单|在此商户的交易|申请电子凭证|管理扣费服务|喜欢|小程序|拼着买才便宜)$/;
  const hasWord = /[一-龥A-Za-z]/;
  function cleanName(v) {
    v = collapseCJK(v).replace(/^[\s:¥+\-]+/, '').replace(/\s+/g, ' ').trim();
    v = v.replace(/^(?:收款方全称|商户全称|商户名称|交易对方|收款方|收款人|商家名称)\s*:?\s*/, '').replace(/^(?:商家|商户)\s*:?\s+/, '');
    const zw = v.match(/^向(.{1,16}?)(?:转账|付款|支付)$/); if (zw) v = zw[1].trim();
    if (/^(?:支付时间|交易时间|付款时间|创建时间|下单时间|当前状态|商品|收单机构|支付方式|交易单号|商户单号|全部账单|账单|备注|说明)/.test(v)) return '';
    if (v.length < 2 || v.length > 30) return '';
    if (!hasWord.test(v)) return '';
    if (labelOnly.test(v)) return '';
    if (/^(全称|名称|单号|备注|说明|状态|时间|成功|失败)$/.test(v)) return '';
    if (/^\d/.test(v)) return '';
    if (/[>›》]$/.test(v) || /人喜欢/.test(v)) return '';
    if (/支付时间|交易单号|商户单号|收单机构|支付方式/.test(v)) return '';
    return v;
  }
  const NEXT_LABEL = '(?:商户全称|商户名称|收单机构|支付方式|交易单号|商户单号|支付时间|交易时间|商品说明|商品|当前状态|交易对方|收款方|收款人|商家名称|商家|商户|备注|说明)';
  function field(names, maxLen) {
    for (let k = 0; k < lines.length; k++) {
      const L = collapseCJK(lines[k]);
      for (const nm of names) {
        const i = L.indexOf(nm);
        if (i < 0) continue;
        const rest = L.slice(i + nm.length);
        if (nm === '商户' && /^(全称|名称|单号)/.test(rest)) continue;
        let v = rest.replace(/^[\s:]+/, '').replace(new RegExp('\\s' + NEXT_LABEL + '\\s*:?.*$'), '').trim();
        if (!v && k + 1 < lines.length && !labelOnly.test(collapseCJK(lines[k + 1])) && !/^\d{4}\s*[-\/年]/.test(lines[k + 1])) v = collapseCJK(lines[k + 1]).trim();
        if (v && v.length <= maxLen) return v;
      }
    }
    return '';
  }
  const mFull = field(['商户全称', '商户名称', '收款方全称', '企业全称'], 40);
  const mKey = field(['交易对方', '收款商户', '收款方', '收款人', '商家名称', '商家'], 30);
  const mPay = field(['付款给', '支付给', '转账给'], 20);
  const mShop = field(['商户'], 30);
  const goodsRaw = field(['商品说明', '商品名称', '商品'], 40);
  let title = '';
  if (amtLine >= 0) {
    const mPre = collapseCJK(lines[amtLine]).match(/^([^\s¥+\-\d].{0,24}?)\s*(?:实付|合计|总计|应付|支付金额|付款金额|订单金额|金额)\s*:?\s*[+\-]?\s*¥?/);
    if (mPre) title = cleanName(mPre[1]);
  }
  const goodsLike = function (c) {
    if (!c) return true;
    if (c.indexOf('*') >= 0) return true;
    if (/[（(]\s*\d{3}\s*[-—]?/.test(c)) return true;
    if (/先用后付|交易详情|账单详情|小程序|人喜欢|^喜欢$/.test(c)) return true;
    return false;
  };
  if (!title && amtLine > 0) {
    for (let k = amtLine - 1; k >= Math.max(0, amtLine - 5); k--) {
      const c = cleanName(collapseCJK(lines[k]));
      if (c && !goodsLike(c)) { title = c; break; }
    }
  }
  if (!title) {
    for (let k = 0; k < lines.length; k++) {
      const c = cleanName(collapseCJK(lines[k]));
      if (c && !goodsLike(c) && !labelOnly.test(c)) { title = c; break; }
    }
  }
  out.merchantFull = mFull;
  out.goods = goodsRaw;
  out.merchant = cleanName(title) || cleanName(mKey) || cleanName(mShop) || cleanName(mPay) || cleanName(mFull);

  /* 4) 收支 */
  if (amtSign === '+') out.income = true;
  else if (amtSign === '-') out.income = false;
  else out.income = /(收款|到账|退款|退回|收入|入账|已收钱|收钱|向你转账)/.test(raw) && !/(已支付|支付成功|付款成功|支出|消费|扣款|已付款)/.test(raw);

  /* 5) 分类 */
  const catSrc = [out.merchant, out.merchantFull, out.goods].filter(Boolean).join(' ');
  out.cat = safeCat(out.income, catSrc || raw);
  return out;
}

/* ---------------- 多笔：微信支付聊天列表长截图 ---------------- */
export function billTimeAt(line, now) {
  now = now || new Date();
  const mk = (y, m, d, hh, mm) => { const dt = new Date(y, m - 1, d, hh == null ? 0 : hh, mm == null ? 0 : mm, 0); if (isNaN(dt.getTime())) return null; return { date: y + '-' + pad2(m) + '-' + pad2(d), time: hh != null ? pad2(hh) + ':' + pad2(mm) : '', ts: dt.getTime() }; };
  let m;
  const WD = { '一': 1, '二': 2, '三': 3, '四': 4, '五': 5, '六': 6, '日': 0, '天': 0, '七': 0 };
  // 微信聊天气泡时间条：「周一 12:18」「星期日 12:18」
  if ((m = line.match(/^(?:周|星期)([一二三四五六日天七])\s*(\d{1,2}):(\d{2})$/))) {
    const target = WD[m[1]];
    for (let back = 0; back < 8; back++) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - back);
      if (d.getDay() === target) {
        const t = mk(d.getFullYear(), d.getMonth() + 1, d.getDate(), +m[2], +m[3]);
        if (t && t.ts <= now.getTime() + 300000) return t;
      }
    }
    return null;
  }
  if ((m = line.match(/^(今天|昨天|前天)\s*(\d{1,2}):(\d{2})$/))) {
    const back = m[1] === '昨天' ? 1 : (m[1] === '前天' ? 2 : 0);
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - back);
    return mk(d.getFullYear(), d.getMonth() + 1, d.getDate(), +m[2], +m[3]);
  }
  if ((m = line.match(/^(\d{1,2}):(\d{2})$/))) {
    const hh = +m[1], mm = +m[2];
    if (hh > 23 || mm > 59) return null;
    let d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hh, mm, 0);
    if (d.getTime() > now.getTime() + 300000) d = new Date(d.getTime() - 86400000);
    return mk(d.getFullYear(), d.getMonth() + 1, d.getDate(), hh, mm);
  }
  if ((m = line.match(/^(?:(\d{4})年)?(\d{1,2})月(\d{1,2})日\s*(\d{1,2}):(\d{2})(?::\d{2})?$/))) {
    return mk(m[1] ? +m[1] : now.getFullYear(), +m[2], +m[3], +m[4], +m[5]);
  }
  if ((m = line.match(/^(?:(\d{4})[-\/.])?(\d{1,2})[-\/.月](\d{1,2})日?\s+(\d{1,2}):(\d{2})$/))) {
    return mk(m[1] ? +m[1] : now.getFullYear(), +m[2], +m[3], +m[4], +m[5]);
  }
  if ((m = line.match(/^(?:(\d{4})年)?(\d{1,2})月(\d{1,2})日$/))) return mk(m[1] ? +m[1] : now.getFullYear(), +m[2], +m[3]);
  if ((m = line.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})$/))) return mk(+m[1], +m[2], +m[3]);
  return null;
}

/* 卡片里「下单时间 12月22日 12:29」「支付时间 2026年12月30日 14:33:58」这类带字段名的日期 */
export function billLabelTime(line, now) {
  now = now || new Date();
  const m = String(line || '').match(/(?:^|\s)(?:下单时间|支付时间|付款时间|交易时间|创建时间|扣款时间)\s*:?\s*(.+)$/);
  if (!m) return null;
  const v = m[1].trim();
  let x = v.match(/(?:(\d{4})年)?(\d{1,2})月(\d{1,2})日\s*(\d{1,2}):(\d{2})/);
  if (x) return billTimeAt((x[1] ? x[1] + '年' : '') + x[2] + '月' + x[3] + '日 ' + x[4] + ':' + x[5], now);
  x = v.match(/(\d{4})[-\/.年](\d{1,2})[-\/.月](\d{1,2})日?\s*(\d{1,2}):(\d{2})/);
  if (x) return { date: x[1] + '-' + pad2(x[2]) + '-' + pad2(x[3]), time: pad2(x[4]) + ':' + x[5], ts: new Date(+x[1], +x[2] - 1, +x[3], +x[4], +x[5]).getTime() };
  return null;
}

/* 一行是否“金额行” */
export function billAmtLine(line) {
  const L = String(line || '').replace(/[ \t]/g, '');
  const m = L.match(/^([+\-]?)[¥]?([+\-]?)([0-9][0-9,]*(?:\.[0-9]{1,2})?)$/);
  if (!m) return null;
  const sign = m[1] || m[2] || '';
  const num = m[3];
  const hasYen = L.indexOf('¥') >= 0, hasDot = num.indexOf('.') >= 0;
  if (!hasYen && !hasDot && !sign) return null;
  const v = parseFloat(num.replace(/,/g, ''));
  if (!(v > 0 && v < 10000000)) return null;
  return { amount: Math.round(v * 100) / 100, sign };
}

const JUNK_RE = /记账日报|微信记账本|昨日支出|昨日入账|本月统计|本月已支出|本月已入账|点击查看|查看明细|日报设置|转入金额|累计转入|定时转入|查看零钱通|收益发放|零钱通收益/;
export function billJunkText(sc) { return JUNK_RE.test(String(sc || '')); }

export function cleanMerchant(v) {
  v = collapseCJK(String(v || '').trim());
  v = v.replace(/\s*使用.{0,6}支付\s*$/, '').replace(/\s*[（(][^）)]{0,6}[）)]\s*$/, '').trim();
  if (v.length < 2 || v.length > 30) return '';
  if (!/[一-龥A-Za-z]/.test(v)) return '';
  if (/^(微信支付|支付宝|长截图|收付款|支付成功|已支付|交易成功|当前状态|支付方式|零钱|零钱通)$/.test(v)) return '';
  if (/^(使用.*支付|.*详情[>›》]?|查看详情|全部账单|账单|明细)$/.test(v)) return '';
  if (/个问题|条消息|未读|条新消息/.test(v)) return '';
  if (/^\d/.test(v)) return '';
  if (/[>›》]$/.test(v)) return '';
  // 训练补充：聊天列表卡片里的状态行 / 按钮行 / 导航条
  if (/记账日报|微信记账本|昨日支出|昨日入账|本月统计|本月已支出|本月已入账|点击查看|查看明细|日报设置|转入金额|累计转入|定时转入|查看零钱通|交易详情|账单详情|查看详情|管理扣费服务|查看商家订单|物流及商品详情|下单时间|使用.{0,4}支付|通过零钱(通)?扣款|先用后付|自动支付|记入微信支付分|按时支付|微信支付分|收款码|二维码|当前状态|已付款|已收款|支付成功|已支付|我的账单|支付服务|优惠$/.test(v)) return '';
  if (/订单已完成|已自动支付|扣费服务|商品详情$/.test(v)) return '';
  return v;
}

export function parseBillRecords(text, opts = {}) {
  const now = opts.now instanceof Date ? opts.now : new Date();
  const today = opts.today || fmtYmd(now);
  let lines = normLines(text);
  (function () {
    const out = [];
    for (let i = 0; i < lines.length; i++) {
      const L = lines[i];
      if (/^\d+\s*个问题/.test(L)) {
        if (out.length) {
          const prev = out[out.length - 1];
          if (prev.length <= 12 && !/[¥]/.test(prev) && !/\d/.test(prev)) out.pop();
        }
        continue;
      }
      if (/^长截图$/.test(L)) continue;
      out.push(L);
    }
    lines = out;
  })();
  const all = lines.join('\n');
  let platform = '';
  if (/零钱|微信支付|财付通/.test(all)) platform = '微信';
  else if (/余额宝|花呗|支付宝/.test(all)) platform = '支付宝';
  const account = platform && Array.isArray(opts.accounts) && opts.accounts.indexOf(platform) >= 0 ? platform : '';

  const recs = [];
  let pending = null, block = [];
  let skipHeader = false;
  let lineNo = -1;
  let lastRec = null; // 刚生成的记录（卡片里「下单时间」可能写在金额之后）
  for (const L of lines) {
    lineNo++;
    const isTimeKeyLine = /^(下单时间|支付时间|交易时间|付款时间|创建时间|扣款时间)/.test(L);
    let t = null;
    // 顶部状态栏时钟（截图最前 2 行的裸 HH:MM，如 20:50）不是聊天气泡时间条
    const statusClock = lineNo < 2 && /^\d{1,2}:\d{2}$/.test(L);
    if (!skipHeader && !statusClock) t = billTimeAt(L, now);
    skipHeader = isTimeKeyLine;
    if (t) { pending = t; block = []; lastRec = null; continue; }
    if (isTimeKeyLine) {
      const lt = lastRec ? billLabelTime(L, now) : null;
      if (lt && lastRec && lastRec.__autoTime) { lastRec.date = lt.date; lastRec.time = lt.time || ''; lastRec.ts = lt.ts || lastRec.ts; lastRec.__autoTime = false; }
      block.push(L); if (block.length > 14) block.shift(); continue;
    }

    let am = billAmtLine(L);
    let inlinePrefix = '';
    if (!am) {
      const mi = L.match(/^(.*?)[¥]\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/);
      if (mi) {
        const v = parseFloat(mi[2].replace(/,/g, ''));
        if (v > 0 && v < 10000000) { am = { amount: Math.round(v * 100) / 100, sign: (/[+＋]/.test(mi[1]) ? '+' : '') }; inlinePrefix = mi[1] || ''; }
      }
    }
    if (am) {
      if (billJunkText(inlinePrefix) || block.some((b) => billJunkText(b))) { block = []; continue; }
      let pre = String(inlinePrefix || '');
      const _q = pre.match(/^(.*?)\s*\d+\s*个问题/); if (_q) pre = _q[1];
      let merchant = pre ? cleanMerchant(pre) : '';
      if (!merchant) for (const b of block) { const c = cleanMerchant(b); if (c) { merchant = c; break; } }
      if (!merchant) {
        for (const b of block) {
          const c = cleanMerchant(String(b).replace(/\d+\s*个问题/g, '').replace(/(美团|腾讯|微信支付)/g, ' ').trim());
          if (c) { merchant = c; break; }
        }
      }
      if (!merchant) { block = []; continue; }
      const isIncome = am.sign === '+';
      // 时间：优先聊天时间条；否则用卡片里的「下单时间 / 支付时间」字段（训练样本：先用后付卡片）
      let d = pending;
      if (!d) {
        for (const b of block) { const lt = billLabelTime(b, now); if (lt) { d = lt; break; } }
        for (const b of block) {
          if (d) break;
          const lt2 = b.match(/\d{1,2}月\d{1,2}日\s*\d{1,2}:\d{2}|\d{4}年\d{1,2}月\d{1,2}日\s*\d{1,2}:\d{2}/);
          if (lt2) d = billTimeAt(lt2[0], now);
        }
      }
      let hasTime = !!d;
      if (!d) d = { date: today, time: '', ts: now.getTime() };
      const autoTime = !hasTime;
      const cents = Math.round(am.amount * 100);
      const rec = {
        amount: am.amount, cents,
        merchant, date: d.date, time: d.time || '', ts: d.ts || now.getTime(),
        income: isIncome, cat: safeCat(isIncome, merchant), account, platform,
      };
      recs.push(rec);
      if (autoTime) rec.__autoTime = true;
      lastRec = hasTime ? null : rec; // 没拿到时间条 → 允许后续「下单时间 / 支付时间」行补上
      block = [];
      continue;
    }
    block.push(L);
    if (block.length > 14) block.shift();
  }

  if (recs.length === 0) {
    let pendingFb = null, recent = [];
    for (const L of lines) {
      const t = billTimeAt(L, now);
      if (t) { pendingFb = t; recent = []; continue; }
      const m = L.match(/^(.*?)[¥]\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/);
      if (m) {
        if (billJunkText(m[1]) || recent.some((x) => billJunkText(x))) { recent = []; continue; }
        let cand = cleanMerchant(m[1]);
        if (!cand) { for (let k = recent.length - 1; k >= 0; k--) { cand = cleanMerchant(recent[k]); if (cand) break; } }
        const v = parseFloat(m[2].replace(/,/g, ''));
        if (cand && v > 0 && v < 10000000) {
          const isIncome = /[+＋]/.test(m[1]) || /收款|到账|已收钱/.test(L);
          const d = pendingFb || { date: today, time: '', ts: now.getTime() };
          recs.push({ amount: Math.round(v * 100) / 100, cents: Math.round(v * 100), merchant: cand, date: d.date, time: d.time || '', ts: d.ts || now.getTime(), income: isIncome, cat: safeCat(isIncome, cand), account, platform });
        }
        recent = [];
        continue;
      }
      recent.push(L); if (recent.length > 6) recent.shift();
    }
  }
  const seen = new Set(), out = [];
  for (const r of recs) {
    const k = r.date + '|' + (r.time || '') + '|' + r.cents + '|' + r.merchant;
    if (seen.has(k)) continue;
    seen.add(k); out.push(r);
  }
  return out;
}

/* ---------------- 统一入口：OCR 文本 → 记账草稿列表 ---------------- */
export function parsePhotoText(text, opts = {}) {
  const now = opts.now instanceof Date ? opts.now : new Date();
  const today = opts.today || fmtYmd(now);
  const accounts = Array.isArray(opts.accounts) ? opts.accounts : ['现金', '微信', '支付宝', '银行卡'];
  const src = String(text || '').trim();
  if (!src) return [];
  let multi = [];
  try { multi = parseBillRecords(src, { now, today, accounts }); } catch (e) { multi = []; }
  if (multi.length >= 2) {
    return multi.map((r) => ({
      type: r.income ? 'income' : 'expense',
      cat: r.cat,
      cents: r.cents,
      date: r.date,
      note: (r.merchant || '照片识别').slice(0, 40),
      account: r.account || '',
      member: '我', aa: 1, auto: false,
      time: r.time ? String(r.time).slice(0, 5) : '',
      ts: r.ts,
      merchant: r.merchant,
    }));
  }
  const r = parseBillText(src, { now, today, accounts });
  if (!(r.amount > 0)) return [];
  const isInc = !!r.income;
  const cents = Math.round(r.amount * 100);
  const g = String(r.goods || '').replace(/[（(][^）)]*[*＊][^）)]*[）)]/g, '').replace(/\s+/g, '').trim();
  let note = r.merchant || '';
  if (g && note.indexOf(g) < 0 && note.length + g.length <= 26 && !/^先用后付$/.test(g)) note = (note ? note + ' · ' : '') + g;
  if (!note) note = src.replace(/\s+/g, ' ').slice(0, 40);
  return [{
    type: isInc ? 'income' : 'expense',
    cat: safeCat(isInc, [r.merchant, r.merchantFull, r.goods].filter(Boolean).join(' ') || src),
    cents,
    date: r.date || today,
    note: note.slice(0, 40),
    account: r.account || '',
    member: '我', aa: 1, auto: false,
    time: r.time ? String(r.time).slice(0, 5) : '',
    ts: r.ts,
    merchant: r.merchant || '',
  }];
}
