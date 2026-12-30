// 全局常量（唯一来源）
export const DB_NAME = 'pocket_ledger_db';
export const DB_VERSION = 2;
export const PAGE_SIZE = 40;

export const LEGACY_KEYS = {
  main: 'pocket_ledger_v2',
  undo: 'pocket_ledger_undo_v1',
  snaps: 'pocket_ledger_snaps_v1',
  beforeRestore: 'pocket_ledger_before_restore',
  wallimg: 'pocket_ledger_wallimg',
  agreed: 'pocket_ledger_agreed_v1',
  corruptPrefix: 'pocket_ledger_v2_corrupt_',
};

export const STORES = ['records', 'settings', 'budgets', 'books', 'templates', 'recurring', 'debts', 'tags', 'autoCat', 'undo', 'snapshots', 'meta'];

export const LIMITS = { undoMaxSteps: 20, undoMaxBytes: 1200000, snapKeepDays: 7, autoCatMax: 200, noteMax: 40, aiTimeoutMs: 20000, aiTestTimeoutMs: 5000, nativeTimeoutMs: 15000 };

export const DEFAULT_ACCOUNTS = ['现金', '微信', '支付宝', '银行卡'];
export const DEFAULT_BOOK = { id: 'b0', name: '默认账本' };
