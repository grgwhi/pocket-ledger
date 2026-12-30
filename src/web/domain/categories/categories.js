export const BUILTIN = {
  expense: [
    { id: 'food', name: '餐饮', emo: '🍜' }, { id: 'shop', name: '购物', emo: '🛒' }, { id: 'traffic', name: '交通', emo: '🚌' },
    { id: 'home', name: '居家', emo: '🏠' }, { id: 'fun', name: '娱乐', emo: '🎮' }, { id: 'bill', name: '缴费', emo: '💡' },
    { id: 'med', name: '医疗', emo: '💊' }, { id: 'study', name: '学习', emo: '📚' }, { id: 'red', name: '红包', emo: '🧧' },
    { id: 'transfer', name: '转账', emo: '💸' }, { id: 'other', name: '其他', emo: '📦' },
  ],
  income: [
    { id: 'salary', name: '工资', emo: '💰' }, { id: 'bonus', name: '奖金', emo: '🎁' }, { id: 'invest', name: '理财', emo: '📈' },
    { id: 'parttime', name: '兼职', emo: '💼' }, { id: 'redin', name: '红包', emo: '🧧' }, { id: 'refund', name: '退款', emo: '↩️' },
    { id: 'transfer', name: '转账', emo: '💸' }, { id: 'otherin', name: '其他', emo: '📦' },
  ],
};

// 合并内置 + 自定义
export function list(type, custom) {
  const base = BUILTIN[type === 'income' ? 'income' : 'expense'].map((c) => ({ ...c, custom: false }));
  const extra = ((custom && custom[type]) || []).map((c) => ({ id: c.id, name: c.name, emo: c.emo || '🏷️', custom: true }));
  return base.concat(extra);
}

// 名称/id 解析（模糊）
export function resolve(type, idOrName, custom) {
  const all = list(type, custom);
  if (!idOrName) return all[all.length - 1];
  const s = String(idOrName).trim();
  return all.find((c) => c.id === s) || all.find((c) => c.name === s) || all.find((c) => s.includes(c.name)) || all[all.length - 1];
}

export function otherOf(type) { return type === 'income' ? 'otherin' : 'other'; }
export function allIds(type, custom) { return list(type, custom).map((c) => c.id); }
