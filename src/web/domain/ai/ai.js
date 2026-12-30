import { fmt } from '../money.js';

// 只把聚合汇总放进提示词，不放逐笔明细/商户
export function buildPrompt(month, summary, cats, question) {
  const rows = (cats || []).slice(0, 12).map((c) => c.name + ' ' + (c.cents / 100).toFixed(2) + '（' + c.pct.toFixed(0) + '%）').join('，');
  const meta = '月份：' + month + '；支出合计 ' + (summary.expCents / 100).toFixed(2) + '，收入合计 ' + (summary.incCents / 100).toFixed(2) + '，结余 ' + (summary.netCents / 100).toFixed(2) + '，共 ' + summary.totalN + ' 笔。';
  return [
    { role: 'system', content: '你是一个语气平实的中文记账分析助手，只根据给出的汇总数据回答，不要编造具体商户或金额。回答不超过 120 字。' },
    { role: 'user', content: meta + '分类汇总：' + (rows || '无') + '。问题：' + (question || '帮我简要分析这个月的消费结构并给一条建议。') },
  ];
}

export function localSummary(month, summary, cats) {
  const top = (cats || []).slice(0, 3).map((c) => c.name + ' ' + fmt(c.cents / 100)).join('、');
  return '本月支出 ' + fmt(summary.expCents / 100) + '，收入 ' + fmt(summary.incCents / 100) + '，结余 ' + fmt(summary.netCents / 100) + '。' +
    (top ? '支出最多：' + top + '。' : '本月还没有支出记录。');
}

export function cleanAnswer(text) {
  return String(text || '').trim().replace(/^["“]|["”]$/g, '').slice(0, 600);
}
