// 集中式狀態管理、localStorage 持久化、JSON 備份還原與權限寫入保護（第 1～4 步）
import { DEFAULT_AUTHORIZED_EMAIL } from './firebase-config.js';
import { createSampleData } from './sample-data.js';
import { DEFAULT_FX_RATES, TOTAL_EXPENSE_BUDGET_KEY, calculateInstallmentPlan, generateId, getTodayISO } from './utils.js';

const STORAGE_KEY = 'personal_finance_workspace_v1';

export function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

export function normalizeEmailList(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const result = [];
  for (const raw of list) {
    const clean = normalizeEmail(raw);
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      result.push(clean);
    }
  }
  return result;
}

function createDefaultPermissions() {
  return {
    writers: [],
    readers: [normalizeEmail(DEFAULT_AUTHORIZED_EMAIL)],
  };
}

function normalizePermissions(rawPerms) {
  if (!rawPerms || typeof rawPerms !== 'object') {
    return createDefaultPermissions();
  }
  const writers = normalizeEmailList(rawPerms.writers);
  const writerSet = new Set(writers);
  // 互斥整理：若同一 Email 同時存在於 writers 與 readers，以 writers 優先
  const readers = normalizeEmailList(rawPerms.readers).filter((e) => !writerSet.has(e));
  return { writers, readers };
}

function normalizeBudgets(rawBudgets) {
  if (!rawBudgets || typeof rawBudgets !== 'object' || Array.isArray(rawBudgets)) {
    return {};
  }
  const clean = {};
  for (const [rawKey, val] of Object.entries(rawBudgets)) {
    const num = Number(val);
    if (!Number.isFinite(num) || num <= 0) continue;
    // 自動相容舊版 __TOTAL__ 並避免 Firestore 禁止之雙底線開頭結尾欄位名稱
    const safeKey =
      rawKey === '__TOTAL__'
        ? TOTAL_EXPENSE_BUDGET_KEY
        : rawKey.replace(/^__+|__+$/g, '').trim();
    if (safeKey) {
      clean[safeKey] = Math.round(num * 100) / 100;
    }
  }
  return clean;
}

function createEmptyState() {
  return {
    transactions: [],
    budgets: {},
    stocks: [],
    fxHoldings: [],
    fxRates: { ...DEFAULT_FX_RATES },
    fxMeta: {
      source: 'default', // 'default' | 'api' | 'manual'
      updatedAt: null,
      provider: '',
    },
    debts: [],
    permissions: createDefaultPermissions(),
    updatedAt: null,
  };
}

function normalizeState(raw) {
  const base = createEmptyState();
  if (!raw || typeof raw !== 'object') return base;

  const savedRates =
    raw.fxRates && typeof raw.fxRates === 'object' && !Array.isArray(raw.fxRates)
      ? raw.fxRates
      : {};

  const sanitizedDebts = Array.isArray(raw.debts)
    ? raw.debts
        .filter((d) => d && typeof d === 'object' && Number(d.principal) > 0 && Number(d.months) > 0)
        .map((d) => {
          const plan =
            Array.isArray(d.schedule) && d.schedule.length > 0
              ? null
              : calculateInstallmentPlan({
                  principal: d.principal,
                  months: d.months,
                  annualRate: d.annualRate || 0,
                });
          return {
            id: d.id || generateId('debt'),
            title: String(d.title || '分期負債').trim(),
            principal: Number(d.principal),
            months: Math.trunc(Number(d.months)),
            annualRate: Math.max(0, Number(d.annualRate) || 0),
            paidPeriods: Math.max(0, Math.trunc(Number(d.paidPeriods) || 0)),
            createdAt: d.createdAt || getTodayISO(),
            schedule: plan ? plan.schedule : d.schedule,
          };
        })
    : [];

  return {
    transactions: Array.isArray(raw.transactions) ? raw.transactions : [],
    budgets: normalizeBudgets(raw.budgets),
    stocks: Array.isArray(raw.stocks) ? raw.stocks : [],
    fxHoldings: Array.isArray(raw.fxHoldings) ? raw.fxHoldings : [],
    fxRates: { ...DEFAULT_FX_RATES, ...savedRates },
    fxMeta:
      raw.fxMeta && typeof raw.fxMeta === 'object'
        ? {
            source: raw.fxMeta.source || 'default',
            updatedAt: raw.fxMeta.updatedAt || null,
            provider: raw.fxMeta.provider || '',
          }
        : { source: 'default', updatedAt: null, provider: '' },
    debts: sanitizedDebts,
    permissions: normalizePermissions(raw.permissions),
    updatedAt: raw.updatedAt || null,
  };
}

function loadFromStorage() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createEmptyState();
    return normalizeState(JSON.parse(raw));
  } catch (err) {
    console.warn('無法讀取本機儲存資料，改用空白狀態：', err);
    return createEmptyState();
  }
}

class FinanceStore {
  constructor() {
    this.state = loadFromStorage();
    this.listeners = new Set();
    this.mutationListeners = new Set();
    this.readOnly = false;
    this.onBlockedWrite = null;
  }

  subscribe(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  onLocalMutation(listener) {
    this.mutationListeners.add(listener);
    return () => this.mutationListeners.delete(listener);
  }

  setBlockedWriteHandler(handler) {
    this.onBlockedWrite = handler;
  }

  setReadOnly(flag) {
    this.readOnly = Boolean(flag);
  }

  isReadOnly() {
    return this.readOnly;
  }

  _guardWrite() {
    if (!this.readOnly) return true;
    if (typeof this.onBlockedWrite === 'function') {
      this.onBlockedWrite();
    }
    return false;
  }

  getState() {
    return this.state;
  }

  refreshUi() {
    for (const listener of this.listeners) {
      listener(this.state);
    }
  }

  getCloudDataSnapshot() {
    return {
      transactions: this.state.transactions,
      budgets: normalizeBudgets(this.state.budgets),
      stocks: this.state.stocks,
      fxHoldings: this.state.fxHoldings,
      fxRates: this.state.fxRates,
      fxMeta: this.state.fxMeta,
      debts: this.state.debts,
    };
  }

  _persistAndNotify({ emitMutation = true } = {}) {
    this.state.updatedAt = new Date().toISOString();
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
    } catch (err) {
      console.warn('寫入 localStorage 失敗：', err);
    }
    for (const listener of this.listeners) {
      listener(this.state);
    }
    if (emitMutation) {
      for (const listener of this.mutationListeners) {
        listener(this.state);
      }
    }
  }

  /* ---------------- 雲端資料載入（不觸發回寫迴圈） ---------------- */
  hydrateFromCloud(cloudData, cloudPermissions = null) {
    const normalized = normalizeState({
      ...(cloudData || {}),
      permissions: cloudPermissions || this.state.permissions,
    });
    this.state = normalized;
    this._persistAndNotify({ emitMutation: false });
  }

  /* ---------------- 權限名單管理（writers / readers 全部轉小寫） ---------------- */
  setPermissions({ writers, readers }, { emitMutation = false } = {}) {
    this.state.permissions = normalizePermissions({ writers, readers });
    this._persistAndNotify({ emitMutation });
  }

  upsertMemberRole(email, role, { ownerEmail = '' } = {}) {
    const clean = normalizeEmail(email);
    const cleanOwner = normalizeEmail(ownerEmail);
    if (!clean || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
      throw new Error('請輸入有效的 Email 格式。');
    }
    if (cleanOwner && clean === cleanOwner) {
      throw new Error('擁有者帳號已具備完整權限，無須重複加入授權名單。');
    }
    if (role !== 'writer' && role !== 'reader') {
      throw new Error('權限角色僅支援可寫（writer）或唯讀（reader）。');
    }

    const writers = this.state.permissions.writers.filter((e) => e !== clean);
    const readers = this.state.permissions.readers.filter((e) => e !== clean);

    if (role === 'writer') {
      writers.push(clean);
    } else {
      readers.push(clean);
    }

    this.state.permissions = normalizePermissions({ writers, readers });
    this._persistAndNotify({ emitMutation: false });
    return this.state.permissions;
  }

  removeMember(email) {
    const clean = normalizeEmail(email);
    const writers = this.state.permissions.writers.filter((e) => e !== clean);
    const readers = this.state.permissions.readers.filter((e) => e !== clean);
    this.state.permissions = normalizePermissions({ writers, readers });
    this._persistAndNotify({ emitMutation: false });
    return this.state.permissions;
  }

  /* ---------------- 收支記錄 ---------------- */
  addTransaction({ date, type, category, title, amount }) {
    if (!this._guardWrite()) return null;
    const record = {
      id: generateId('tx'),
      date,
      type,
      category,
      title: title.trim(),
      amount: Math.round(Number(amount) * 100) / 100,
    };
    this.state.transactions = [...this.state.transactions, record];
    this._persistAndNotify();
    return record;
  }

  updateTransaction(id, { date, type, category, title, amount }) {
    if (!this._guardWrite()) return null;
    let updated = null;
    this.state.transactions = this.state.transactions.map((tx) => {
      if (tx.id !== id) return tx;
      updated = {
        ...tx,
        date,
        type,
        category,
        title: title.trim(),
        amount: Math.round(Number(amount) * 100) / 100,
      };
      return updated;
    });
    if (updated) {
      this._persistAndNotify();
    }
    return updated;
  }

  deleteTransaction(id) {
    if (!this._guardWrite()) return false;
    const before = this.state.transactions.length;
    this.state.transactions = this.state.transactions.filter((tx) => tx.id !== id);
    if (this.state.transactions.length !== before) {
      this._persistAndNotify();
      return true;
    }
    return false;
  }

  /* ---------------- 月度預算 ---------------- */
  setBudget(key, limit) {
    if (!this._guardWrite()) return;
    this.state.budgets = {
      ...this.state.budgets,
      [key]: Math.round(Number(limit) * 100) / 100,
    };
    this._persistAndNotify();
  }

  removeBudget(key) {
    if (!this._guardWrite()) return;
    if (!(key in this.state.budgets)) return;
    const next = { ...this.state.budgets };
    delete next[key];
    this.state.budgets = next;
    this._persistAndNotify();
  }

  /* ---------------- 股票分批部位 ---------------- */
  addStockLot({ market, symbol, name, date, shares, price }) {
    if (!this._guardWrite()) return;
    const cleanSymbol = symbol.trim().toUpperCase();
    const cleanName = name.trim();
    const numericShares = Math.round(Number(shares) * 10000) / 10000;
    const numericPrice = Math.round(Number(price) * 10000) / 10000;

    const newLot = {
      id: generateId('lot'),
      date,
      shares: numericShares,
      price: numericPrice,
    };

    const existing = this.state.stocks.find(
      (s) => s.market === market && s.symbol.toUpperCase() === cleanSymbol
    );

    if (existing) {
      this.state.stocks = this.state.stocks.map((s) => {
        if (s.id !== existing.id) return s;
        return {
          ...s,
          name: cleanName || s.name,
          lots: [...s.lots, newLot],
        };
      });
    } else {
      const newStock = {
        id: generateId('stk'),
        symbol: cleanSymbol,
        name: cleanName,
        market,
        currentPrice: numericPrice,
        lots: [newLot],
      };
      this.state.stocks = [...this.state.stocks, newStock];
    }

    this._persistAndNotify();
  }

  updateStockPrice(stockId, currentPrice) {
    if (!this._guardWrite()) return false;
    const num = Number(currentPrice);
    if (!Number.isFinite(num) || num <= 0) return false;
    let changed = false;
    this.state.stocks = this.state.stocks.map((s) => {
      if (s.id !== stockId) return s;
      changed = true;
      return {
        ...s,
        currentPrice: Math.round(num * 10000) / 10000,
      };
    });
    if (changed) {
      this._persistAndNotify();
    }
    return changed;
  }

  deleteStockLot(stockId, lotId) {
    if (!this._guardWrite()) return false;
    let changed = false;
    this.state.stocks = this.state.stocks
      .map((s) => {
        if (s.id !== stockId) return s;
        const nextLots = s.lots.filter((l) => l.id !== lotId);
        if (nextLots.length !== s.lots.length) {
          changed = true;
        }
        return { ...s, lots: nextLots };
      })
      .filter((s) => s.lots.length > 0);

    if (changed) {
      this._persistAndNotify();
    }
    return changed;
  }

  deleteStock(stockId) {
    if (!this._guardWrite()) return false;
    const before = this.state.stocks.length;
    this.state.stocks = this.state.stocks.filter((s) => s.id !== stockId);
    if (this.state.stocks.length !== before) {
      this._persistAndNotify();
      return true;
    }
    return false;
  }

  /* ---------------- 外幣部位與匯率 ---------------- */
  addFxHolding({ currency, amount, note }) {
    if (!this._guardWrite()) return null;
    const record = {
      id: generateId('fx'),
      currency: currency.trim().toUpperCase(),
      amount: Math.round(Number(amount) * 100) / 100,
      note: (note || '').trim(),
    };
    this.state.fxHoldings = [...this.state.fxHoldings, record];
    this._persistAndNotify();
    return record;
  }

  updateFxHolding(id, { currency, amount, note }) {
    if (!this._guardWrite()) return null;
    let updated = null;
    this.state.fxHoldings = this.state.fxHoldings.map((item) => {
      if (item.id !== id) return item;
      updated = {
        ...item,
        currency: currency.trim().toUpperCase(),
        amount: Math.round(Number(amount) * 100) / 100,
        note: (note || '').trim(),
      };
      return updated;
    });
    if (updated) {
      this._persistAndNotify();
    }
    return updated;
  }

  deleteFxHolding(id) {
    if (!this._guardWrite()) return false;
    const before = this.state.fxHoldings.length;
    this.state.fxHoldings = this.state.fxHoldings.filter((item) => item.id !== id);
    if (this.state.fxHoldings.length !== before) {
      this._persistAndNotify();
      return true;
    }
    return false;
  }

  setFxRate(currency, rateToTwd, source = 'manual') {
    if (!this._guardWrite()) return false;
    const num = Number(rateToTwd);
    if (!Number.isFinite(num) || num <= 0) return false;
    const code = currency.trim().toUpperCase();
    this.state.fxRates = {
      ...this.state.fxRates,
      [code]: Math.round(num * 10000) / 10000,
    };
    this.state.fxMeta = {
      source,
      updatedAt: new Date().toISOString(),
      provider: source === 'manual' ? '手動設定' : this.state.fxMeta.provider,
    };
    this._persistAndNotify();
    return true;
  }

  setFxRatesBulk(ratesMap, meta = {}) {
    if (!this._guardWrite()) return;
    const nextRates = { ...this.state.fxRates };
    for (const [code, val] of Object.entries(ratesMap)) {
      const num = Number(val);
      if (Number.isFinite(num) && num > 0) {
        nextRates[code] = Math.round(num * 10000) / 10000;
      }
    }
    this.state.fxRates = nextRates;
    this.state.fxMeta = {
      source: meta.source || 'api',
      updatedAt: meta.updatedAt || new Date().toISOString(),
      provider: meta.provider || 'open.er-api.com',
    };
    this._persistAndNotify();
  }

  /* ---------------- 分期負債管理 ---------------- */
  addDebt({ title, principal, months, annualRate }) {
    if (!this._guardWrite()) return null;
    const plan = calculateInstallmentPlan({ principal, months, annualRate });
    const debt = {
      id: generateId('debt'),
      title: title.trim(),
      principal: plan.principal,
      months: plan.months,
      annualRate: plan.annualRate,
      paidPeriods: 0,
      createdAt: getTodayISO(),
      schedule: plan.schedule,
    };
    this.state.debts = [...this.state.debts, debt];
    this._persistAndNotify();
    return debt;
  }

  markDebtPeriodPaid(debtId, { recordExpense = false, expenseCategory = '其他' } = {}) {
    if (!this._guardWrite()) return null;
    const target = this.state.debts.find((d) => d.id === debtId);
    if (!target) return null;

    const totalPeriods = target.schedule?.length || target.months;
    if (target.paidPeriods >= totalPeriods) return null;

    const currentPeriodRow = target.schedule[target.paidPeriods];
    const nextPaidCount = target.paidPeriods + 1;

    this.state.debts = this.state.debts.map((d) =>
      d.id === debtId ? { ...d, paidPeriods: nextPaidCount } : d
    );

    let createdTx = null;
    if (recordExpense && currentPeriodRow && Number(currentPeriodRow.payment) > 0) {
      createdTx = {
        id: generateId('tx'),
        date: getTodayISO(),
        type: 'expense',
        category: expenseCategory || '其他',
        title: `${target.title}（第 ${currentPeriodRow.period}/${totalPeriods} 期）`,
        amount: Math.round(Number(currentPeriodRow.payment) * 100) / 100,
      };
      this.state.transactions = [...this.state.transactions, createdTx];
    }

    this._persistAndNotify();
    return {
      period: currentPeriodRow?.period || nextPaidCount,
      totalPeriods,
      payment: currentPeriodRow?.payment || 0,
      createdTx,
    };
  }

  deleteDebt(debtId) {
    if (!this._guardWrite()) return false;
    const before = this.state.debts.length;
    this.state.debts = this.state.debts.filter((d) => d.id !== debtId);
    if (this.state.debts.length !== before) {
      this._persistAndNotify();
      return true;
    }
    return false;
  }

  /* ---------------- JSON 備份與還原 ---------------- */
  exportBackupPayload() {
    return {
      app: 'personal-finance-dashboard',
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      data: {
        ...this.getCloudDataSnapshot(),
        permissions: this.state.permissions,
      },
    };
  }

  importBackupPayload(parsedJson) {
    if (!this._guardWrite()) return null;
    if (!parsedJson || typeof parsedJson !== 'object') {
      throw new Error('備份檔案格式不正確（非 JSON 物件）。');
    }

    const candidate =
      parsedJson.data && typeof parsedJson.data === 'object' ? parsedJson.data : parsedJson;

    const hasRecognizedKey = [
      'transactions',
      'budgets',
      'stocks',
      'fxHoldings',
      'fxRates',
      'debts',
    ].some((key) => key in candidate);

    if (!hasRecognizedKey) {
      throw new Error('找不到有效的財務備份欄位，請確認是否為本系統匯出的 JSON 檔。');
    }

    this.state = normalizeState(candidate);
    this._persistAndNotify();
    return this.state;
  }

  /* ---------------- 測試資料與清空 ---------------- */
  loadSampleData() {
    if (!this._guardWrite()) return false;
    const sample = createSampleData();
    this.state = {
      transactions: sample.transactions.map((item) => ({ ...item })),
      budgets: { ...sample.budgets },
      stocks: sample.stocks.map((s) => ({
        ...s,
        lots: s.lots.map((l) => ({ ...l })),
      })),
      fxHoldings: sample.fxHoldings.map((f) => ({ ...f })),
      fxRates: { ...sample.fxRates },
      fxMeta: {
        source: 'default',
        updatedAt: null,
        provider: '預設基準匯率（可抓取即時匯率或手動修改）',
      },
      debts: [],
      permissions: this.state.permissions || createDefaultPermissions(),
      updatedAt: new Date().toISOString(),
    };
    this._persistAndNotify();
    return true;
  }

  clearAll() {
    if (!this._guardWrite()) return false;
    const currentPerms = this.state.permissions || createDefaultPermissions();
    this.state = {
      ...createEmptyState(),
      permissions: currentPerms,
    };
    this._persistAndNotify();
    return true;
  }
}

export const store = new FinanceStore();
