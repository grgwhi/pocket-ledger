// 通知文本解析 + 关键词自动分类
const KEY_RULES = [
  ['food', ['美团', '饿了么', '肯德基', '麦当劳', '星巴克', '瑞幸', '奶茶', '餐饮', '饭店', '食堂', '外卖', '烧烤', '火锅', '面馆', '咖啡', '蜜雪', '茶百道', '海底捞']],
  ['shop', ['淘宝', '天猫', '京东', '拼多多', '唯品会', '闲鱼', '抖音电商', '超市', '便利店', '盒马', '山姆', '沃尔玛', '衣服', '鞋']],
  ['traffic', ['滴滴', '高德', '地铁', '公交', '打车', '加油', '停车', '12306', '铁路', '机票', '哈啰', '共享单车', '充电桩']],
  ['home', ['物业', '水费', '电费', '燃气', '房租', '宽带', '家装', '家政']],
  ['fun', ['电影', '游戏', 'KTV', '网易云', 'QQ音乐', '腾讯视频', '爱奇艺', '哔哩哔哩', '会员', 'Steam', '游乐']],
  ['bill', ['话费', '流量', '中国移动', '中国联通', '中国电信', '缴费', '电费', '燃气费']],
  ['med', ['医院', '药房', '药店', '诊所', '挂号', '体检', '医保']],
  ['study', ['书店', '图书', '课程', '培训', '学费', '考试', '文具']],
  ['red', ['红包', '转账']],
];

export function guessCat(text, type) {
  const s = String(text || '');
  if (!s) return type === 'income' ? 'otherin' : 'other';
  if (type === 'income') {
    if (/工资|薪资|salary/i.test(s)) return 'salary';
    if (/奖金|绩效/.test(s)) return 'bonus';
    if (/退款|退回/.test(s)) return 'refund';
    if (/理财|基金|利息|收益/.test(s)) return 'invest';
    return 'otherin';
  }
  for (let i = 0; i < KEY_RULES.length; i++) {
    const [cat, kws] = KEY_RULES[i];
    for (let j = 0; j < kws.length; j++) if (s.indexOf(kws[j]) >= 0) return cat;
  }
  return 'other';
}

export function normalizeKey(note) { return String(note || '').trim().replace(/\s+/g, ' ').slice(0, 24); }

// 通知解析：从标题/正文里取金额（分）与类型
export function parseNotice(n) {
  const title = String((n && n.title) || '');
  const body = String((n && n.body) || '');
  const text = title + ' ' + body;
  const m = text.match(/(?:¥|￥|RMB|人民币)?\s*([0-9]+(?:\.[0-9]{1,2})?)\s*元?/);
  const cents = m ? Math.round(parseFloat(m[1]) * 100) : 0;
  const isIncome = /(收款|到账|收入|转入|已收钱|收到转账|红包已收)/.test(text) && !/(付款|支出|支付成功|消费|已支付)/.test(text);
  return { cents, type: isIncome ? 'income' : 'expense', text, title, body };
}
