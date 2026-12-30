// 共用工具函式與第 1～2 步計算邏輯（收支、預算、股票分批成本損益、外幣匯率換算）

export const INCOME_CATEGORIES = ['薪資', '獎金', '投資收益', '其他'];

export const EXPENSE_CATEGORIES = [
  '餐飲',
  '交通',
  '服飾',
  '娛樂',
  '禮品',
  '居住',
  '其他',
];

export const ALL_CATEGORIES = Array.from(
  new Set([...INCOME_CATEGORIES, ...EXPENSE_CATEGORIES])
);

export const TOTAL_EXPENSE_BUDGET_KEY = 'TOTAL_EXPENSE';

export const SUPPORTED_CURRENCIES = [
  { code: 'USD', name: '美元', symbol: 'US$' },
  { code: 'JPY', name: '日圓', symbol: '¥' },
  { code: 'EUR', name: '歐元', symbol: '€' },
  { code: 'GBP', name: '英鎊', symbol: '£' },
  { code: 'AUD', name: '澳幣', symbol: 'A$' },
  { code: 'HKD', name: '港幣', symbol: 'HK$' },
  { code: 'CNY', name: '人民幣', symbol: 'CN¥' },
];

// 預設手動匯率備援（1 單位外幣可兌換之 TWD）
export const DEFAULT_FX_RATES = {
  USD: 32.5,
  JPY: 0.215,
  EUR: 34.8,
  GBP: 41.2,
  AUD: 21.0,
  HKD: 4.18,
  CNY: 4.48,
};

export function getCurrencyMeta(code) {
  return (
    SUPPORTED_CURRENCIES.find((item) => item.code === code) || {
      code,
      name: code,
      symbol: `${code} `,
    }
  );
}

export const PRIVACY_MASK = '****';

let privacyMasked = false;

export function setPrivacyMode(enabled) {
  privacyMasked = Boolean(enabled);
}

export function isPrivacyMode() {
  return privacyMasked;
}

export function formatMaskedNumber(value, minDigits = 0, maxDigits = 2) {
  if (privacyMasked) return PRIVACY_MASK;
  return formatNumber(value, minDigits, maxDigits);
}

export function formatNumber(value, minDigits = 0, maxDigits = 2) {
  const num = Number(value) || 0;
  return num.toLocaleString('zh-TW', {
    minimumFractionDigits: minDigits,
    maximumFractionDigits: maxDigits,
  });
}

export function formatCurrency(amount, currency = 'TWD') {
  if (privacyMasked) return PRIVACY_MASK;
  const num = Number(amount) || 0;
  const abs = Math.abs(num);
  const hasDecimals = Math.abs(abs - Math.round(abs)) > 1e-6;
  const formatted = abs.toLocaleString('zh-TW', {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: hasDecimals ? 2 : 0,
  });
  const sign = num < 0 ? '-' : '';
  if (currency === 'TWD') {
    return `${sign}NT$ ${formatted}`;
  }
  return `${sign}${currency} ${formatted}`;
}

export function formatPreciseCurrency(amount, currency = 'TWD', digits = 2) {
  if (privacyMasked) return PRIVACY_MASK;
  const num = Number(amount) || 0;
  const abs = Math.abs(num);
  const formatted = abs.toLocaleString('zh-TW', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
  const sign = num < 0 ? '-' : '';
  if (currency === 'TWD') {
    return `${sign}NT$ ${formatted}`;
  }
  return `${sign}${currency} ${formatted}`;
}

export function formatSignedCurrency(amount, type) {
  if (privacyMasked) return PRIVACY_MASK;
  const abs = Math.abs(Number(amount) || 0);
  const hasDecimals = Math.abs(abs - Math.round(abs)) > 1e-6;
  const formatted = abs.toLocaleString('zh-TW', {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: hasDecimals ? 2 : 0,
  });
  return type === 'income' ? `+NT$ ${formatted}` : `-NT$ ${formatted}`;
}

export function formatSignedPnL(amount, currency = 'TWD') {
  if (privacyMasked) return PRIVACY_MASK;
  const num = Number(amount) || 0;
  const prefix = num > 0 ? '+' : num < 0 ? '-' : '';
  const abs = Math.abs(num);
  const hasDecimals = currency !== 'TWD' || Math.abs(abs - Math.round(abs)) > 1e-6;
  const formatted = abs.toLocaleString('zh-TW', {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: hasDecimals ? 2 : 0,
  });
  if (currency === 'TWD') {
    return `${prefix}NT$ ${formatted}`;
  }
  return `${prefix}${currency} ${formatted}`;
}

export function formatPercent(value, digits = 1) {
  const num = Number(value) || 0;
  return `${num.toFixed(digits)}%`;
}

export function formatSignedPercent(value, digits = 2) {
  const num = Number(value) || 0;
  const prefix = num > 0 ? '+' : '';
  return `${prefix}${num.toFixed(digits)}%`;
}

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function generateId(prefix = 'id') {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function getTodayISO() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getMonthKey(dateStr) {
  if (!dateStr || typeof dateStr !== 'string') return '';
  return dateStr.slice(0, 7); // YYYY-MM
}

export function formatMonthLabel(monthKey) {
  if (!monthKey || !/^\d{4}-\d{2}$/.test(monthKey)) return monthKey;
  const [y, m] = monthKey.split('-');
  return `${y} 年 ${Number(m)} 月`;
}

export function validateTransactionInput({ date, type, category, title, amount }) {
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return '請選擇有效的日期。';
  }
  if (type !== 'income' && type !== 'expense') {
    return '請選擇正確的收支類別（收入或支出）。';
  }
  if (!category || !category.trim()) {
    return '請選擇分類。';
  }
  if (!title || !title.trim()) {
    return '請輸入項目名稱。';
  }
  const numericAmount = Number(amount);
  if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
    return '金額必須為大於 0 的數字。';
  }
  return null;
}

export function validateStockLotInput({ market, symbol, name, date, shares, price }) {
  if (market !== 'TW' && market !== 'US') {
    return '請選擇正確的市場（台股或美股）。';
  }
  if (!symbol || !symbol.trim()) {
    return '請輸入股票代號（例如 2330、0050、MU）。';
  }
  if (!name || !name.trim()) {
    return '請輸入股票名稱。';
  }
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return '請選擇有效的買入日期。';
  }
  const numShares = Number(shares);
  if (!Number.isFinite(numShares) || numShares <= 0) {
    return '買入股數必須大於 0。';
  }
  const numPrice = Number(price);
  if (!Number.isFinite(numPrice) || numPrice <= 0) {
    return '買入單價必須大於 0。';
  }
  return null;
}

export function validateFxHoldingInput({ currency, amount }) {
  if (!currency || !currency.trim()) {
    return '請選擇外幣幣別。';
  }
  const numAmount = Number(amount);
  if (!Number.isFinite(numAmount) || numAmount <= 0) {
    return '持有外幣金額必須大於 0。';
  }
  return null;
}

export function calculateCashflowSummary(transactions) {
  let totalIncome = 0;
  let totalExpense = 0;
  let incomeCount = 0;
  let expenseCount = 0;

  for (const tx of transactions) {
    const amt = Number(tx.amount) || 0;
    if (tx.type === 'income') {
      totalIncome += amt;
      incomeCount += 1;
    } else if (tx.type === 'expense') {
      totalExpense += amt;
      expenseCount += 1;
    }
  }

  const cashBalance = totalIncome - totalExpense;
  const savingsRate = totalIncome > 0 ? (cashBalance / totalIncome) * 100 : 0;

  return {
    totalIncome,
    totalExpense,
    cashBalance,
    incomeCount,
    expenseCount,
    savingsRate,
  };
}

export function calculateCategorySpending(transactions) {
  const map = {};
  let totalExpense = 0;

  for (const tx of transactions) {
    if (tx.type !== 'expense') continue;
    const amt = Number(tx.amount) || 0;
    totalExpense += amt;
    map[tx.category] = (map[tx.category] || 0) + amt;
  }

  return { byCategory: map, totalExpense };
}

export function calculateMonthlyCashflow(transactions) {
  const byMonth = {};
  for (const tx of transactions) {
    const monthKey = getMonthKey(tx.date) || '未分類';
    if (!byMonth[monthKey]) {
      byMonth[monthKey] = { monthKey, income: 0, expense: 0 };
    }
    const amt = Number(tx.amount) || 0;
    if (tx.type === 'income') {
      byMonth[monthKey].income += amt;
    } else if (tx.type === 'expense') {
      byMonth[monthKey].expense += amt;
    }
  }
  return Object.values(byMonth).sort((a, b) => a.monthKey.localeCompare(b.monthKey));
}

/**
 * 評估月度預算狀態：
 * - > 100%：紅燈警示（danger）
 * - >= 80% 且 <= 100%：黃燈提醒（warning）
 * - < 80%：正常（safe）
 */
export function evaluateBudgetStatus(spent, limit) {
  const safeLimit = Number(limit) || 0;
  const safeSpent = Number(spent) || 0;
  const ratio = safeLimit > 0 ? (safeSpent / safeLimit) * 100 : 0;
  const barWidth = Math.min(ratio, 100);
  const diff = safeLimit - safeSpent;

  if (ratio > 100) {
    return {
      level: 'danger',
      badgeText: '超支警示',
      ratio,
      barWidth,
      diff,
      footnote: `已超出預算 ${formatCurrency(Math.abs(diff))}`,
    };
  }

  if (ratio >= 80) {
    return {
      level: 'warning',
      badgeText: '接近上限',
      ratio,
      barWidth,
      diff,
      footnote:
        diff === 0
          ? '已達預算上限（100%）'
          : `已使用 80% 以上，剩餘 ${formatCurrency(diff)}`,
    };
  }

  return {
    level: 'safe',
    badgeText: '預算正常',
    ratio,
    barWidth,
    diff,
    footnote: `尚餘額度 ${formatCurrency(diff)}`,
  };
}

/**
 * 計算單檔股票分批買入的加權平均成本與未實現損益
 * 公式：
 * - 平均成本 = Σ(買入股數 × 買入單價) / Σ(買入股數)
 * - 未實現損益 = (目前現價 - 平均成本) × 總股數
 * - 報酬率(%) = (未實現損益 / 總成本) × 100%
 */
export function calculateStockMetrics(stock, fxRates = DEFAULT_FX_RATES) {
  const lots = Array.isArray(stock.lots) ? stock.lots : [];
  let totalShares = 0;
  let totalCost = 0;

  for (const lot of lots) {
    const shares = Number(lot.shares) || 0;
    const price = Number(lot.price) || 0;
    totalShares += shares;
    totalCost += shares * price;
  }

  const avgCost = totalShares > 0 ? totalCost / totalShares : 0;
  const currentPrice = Number(stock.currentPrice) > 0 ? Number(stock.currentPrice) : avgCost;
  const marketValue = currentPrice * totalShares;
  const unrealizedPnL = (currentPrice - avgCost) * totalShares;
  const returnRate = totalCost > 0 ? (unrealizedPnL / totalCost) * 100 : 0;

  const isUS = stock.market === 'US';
  const currency = isUS ? 'USD' : 'TWD';
  const usdToTwd = Number(fxRates?.USD) > 0 ? Number(fxRates.USD) : DEFAULT_FX_RATES.USD;
  const rateToTwd = isUS ? usdToTwd : 1;

  return {
    currency,
    totalShares,
    avgCost,
    totalCost,
    currentPrice,
    marketValue,
    unrealizedPnL,
    returnRate,
    rateToTwd,
    totalCostTwd: totalCost * rateToTwd,
    marketValueTwd: marketValue * rateToTwd,
    unrealizedPnLTwd: unrealizedPnL * rateToTwd,
  };
}

export function calculatePortfolioSummary(stocks, fxRates = DEFAULT_FX_RATES) {
  let twMarketValueTwd = 0;
  let twCostTwd = 0;
  let twPnLTwd = 0;

  let usMarketValueUsd = 0;
  let usCostUsd = 0;
  let usPnLUsd = 0;
  let usMarketValueTwd = 0;
  let usCostTwd = 0;
  let usPnLTwd = 0;

  for (const stock of stocks || []) {
    const m = calculateStockMetrics(stock, fxRates);
    if (stock.market === 'US') {
      usMarketValueUsd += m.marketValue;
      usCostUsd += m.totalCost;
      usPnLUsd += m.unrealizedPnL;
      usMarketValueTwd += m.marketValueTwd;
      usCostTwd += m.totalCostTwd;
      usPnLTwd += m.unrealizedPnLTwd;
    } else {
      twMarketValueTwd += m.marketValueTwd;
      twCostTwd += m.totalCostTwd;
      twPnLTwd += m.unrealizedPnLTwd;
    }
  }

  const totalStockMarketValueTwd = twMarketValueTwd + usMarketValueTwd;
  const totalStockCostTwd = twCostTwd + usCostTwd;
  const totalStockPnLTwd = twPnLTwd + usPnLTwd;
  const twReturnRate = twCostTwd > 0 ? (twPnLTwd / twCostTwd) * 100 : 0;
  const usReturnRate = usCostUsd > 0 ? (usPnLUsd / usCostUsd) * 100 : 0;
  const totalReturnRate =
    totalStockCostTwd > 0 ? (totalStockPnLTwd / totalStockCostTwd) * 100 : 0;

  return {
    twMarketValueTwd,
    twCostTwd,
    twPnLTwd,
    twReturnRate,
    usMarketValueUsd,
    usCostUsd,
    usPnLUsd,
    usMarketValueTwd,
    usCostTwd,
    usPnLTwd,
    usReturnRate,
    totalStockMarketValueTwd,
    totalStockCostTwd,
    totalStockPnLTwd,
    totalReturnRate,
  };
}

export function calculateFxSummary(fxHoldings, fxRates = DEFAULT_FX_RATES) {
  const byCurrency = {};
  let totalTwd = 0;

  for (const holding of fxHoldings || []) {
    const code = holding.currency;
    const amount = Number(holding.amount) || 0;
    const rate = Number(fxRates?.[code]) > 0 ? Number(fxRates[code]) : DEFAULT_FX_RATES[code] || 1;
    const twdValue = amount * rate;

    if (!byCurrency[code]) {
      byCurrency[code] = {
        currency: code,
        totalAmount: 0,
        rate,
        twdValue: 0,
        count: 0,
      };
    }
    byCurrency[code].totalAmount += amount;
    byCurrency[code].twdValue += twdValue;
    byCurrency[code].count += 1;
    totalTwd += twdValue;
  }

  return {
    byCurrency: Object.values(byCurrency),
    totalTwd,
  };
}

export function calculateAssetAllocation(state) {
  const cashflow = calculateCashflowSummary(state.transactions || []);
  const portfolio = calculatePortfolioSummary(state.stocks || [], state.fxRates);
  const fx = calculateFxSummary(state.fxHoldings || [], state.fxRates);

  const cashRaw = cashflow.cashBalance;
  const cashForChart = Math.max(0, cashRaw);
  const twStock = Math.max(0, portfolio.twMarketValueTwd);
  const usStock = Math.max(0, portfolio.usMarketValueTwd);
  const foreignCurrency = Math.max(0, fx.totalTwd);
  const totalPositiveAssets = cashForChart + twStock + usStock + foreignCurrency;

  return {
    cashRaw,
    cashForChart,
    twStock,
    usStock,
    foreignCurrency,
    totalPositiveAssets,
  };
}


/* =========================================================
   第 3 步計算邏輯：分期本息平均攤還、總資產／淨資產與壓力測試
   ========================================================= */

export function validateInstallmentInput({ title, principal, months, annualRate }) {
  if (!title || !title.trim()) {
    return '請輸入分期項目名稱。';
  }
  const p = Number(principal);
  if (!Number.isFinite(p) || p <= 0) {
    return '消費／貸款總額必須大於 0。';
  }
  const n = Number(months);
  if (!Number.isInteger(n) || n <= 0 || n > 600) {
    return '期數必須為 1 至 600 之間的正整數。';
  }
  const rate = Number(annualRate);
  if (!Number.isFinite(rate) || rate < 0 || rate > 100) {
    return '年利率不可小於 0%（且須為合理數值）。';
  }
  return null;
}

/**
 * 計算分期攤還表：
 * - 若年利率 = 0%：每期應繳 = Math.floor(總額 / 期數)，尾數差額併入最後一期。
 * - 若年利率 > 0%：本息平均攤還法 PMT = P * r(1+r)^n / ((1+r)^n - 1)，r = 年利率 / 12。
 */
export function calculateInstallmentPlan({ principal, months, annualRate }) {
  const P = Math.round(Number(principal) * 100) / 100;
  const n = Math.trunc(Number(months));
  const ratePct = Number(annualRate) || 0;
  const schedule = [];

  if (ratePct === 0) {
    const basePayment = Math.floor(P / n);
    let remaining = P;

    for (let period = 1; period <= n; period += 1) {
      const isLast = period === n;
      const payment = isLast
        ? Math.round(remaining * 100) / 100
        : basePayment;
      remaining = Math.max(0, Math.round((remaining - payment) * 100) / 100);
      schedule.push({
        period,
        payment,
        principalPart: payment,
        interest: 0,
        remainingBalance: remaining,
      });
    }

    return {
      principal: P,
      months: n,
      annualRate: 0,
      monthlyPayment: schedule[0]?.payment || 0,
      lastPayment: schedule[n - 1]?.payment || 0,
      totalInterest: 0,
      totalPayment: P,
      schedule,
    };
  }

  const r = ratePct / 100 / 12;
  const factor = Math.pow(1 + r, n);
  const rawPmt = (P * (r * factor)) / (factor - 1);
  const standardPayment = Math.round(rawPmt);

  let remaining = P;
  let totalInterest = 0;
  let totalPayment = 0;

  for (let period = 1; period <= n; period += 1) {
    const isLast = period === n;
    const interest = Math.round(remaining * r);
    let principalPart;
    let payment;

    if (isLast) {
      principalPart = Math.round(remaining * 100) / 100;
      payment = Math.round((principalPart + interest) * 100) / 100;
      remaining = 0;
    } else {
      principalPart = Math.max(0, Math.round((standardPayment - interest) * 100) / 100);
      if (principalPart > remaining) {
        principalPart = Math.round(remaining * 100) / 100;
      }
      payment = Math.round((principalPart + interest) * 100) / 100;
      remaining = Math.max(0, Math.round((remaining - principalPart) * 100) / 100);
    }

    totalInterest = Math.round((totalInterest + interest) * 100) / 100;
    totalPayment = Math.round((totalPayment + payment) * 100) / 100;

    schedule.push({
      period,
      payment,
      principalPart,
      interest,
      remainingBalance: remaining,
    });
  }

  return {
    principal: P,
    months: n,
    annualRate: ratePct,
    monthlyPayment: schedule[0]?.payment || 0,
    lastPayment: schedule[n - 1]?.payment || 0,
    totalInterest,
    totalPayment,
    schedule,
  };
}

export function getDebtRemainingMetrics(debt) {
  const schedule = Array.isArray(debt.schedule) ? debt.schedule : [];
  const totalPeriods = schedule.length || Number(debt.months) || 0;
  const paidPeriods = Math.min(Math.max(0, Number(debt.paidPeriods) || 0), totalPeriods);

  let remainingPrincipal = 0;
  if (paidPeriods === 0) {
    remainingPrincipal = Number(debt.principal) || 0;
  } else if (paidPeriods >= totalPeriods) {
    remainingPrincipal = 0;
  } else {
    remainingPrincipal = Number(schedule[paidPeriods - 1]?.remainingBalance) || 0;
  }

  const remainingPaymentsTotal = schedule
    .slice(paidPeriods)
    .reduce((sum, row) => sum + (Number(row.payment) || 0), 0);

  const nextInstallment = paidPeriods < totalPeriods ? schedule[paidPeriods] || null : null;

  return {
    totalPeriods,
    paidPeriods,
    remainingPeriods: Math.max(0, totalPeriods - paidPeriods),
    remainingPrincipal: Math.round(remainingPrincipal * 100) / 100,
    remainingPaymentsTotal: Math.round(remainingPaymentsTotal * 100) / 100,
    nextInstallment,
    isPaidOff: paidPeriods >= totalPeriods && totalPeriods > 0,
  };
}

export function calculateDebtsSummary(debts) {
  let totalLiabilities = 0;
  let totalNextPayment = 0;
  let activeCount = 0;
  let paidOffCount = 0;

  for (const debt of debts || []) {
    const m = getDebtRemainingMetrics(debt);
    totalLiabilities += m.remainingPrincipal;
    if (m.isPaidOff) {
      paidOffCount += 1;
    } else {
      activeCount += 1;
      totalNextPayment += Number(m.nextInstallment?.payment) || 0;
    }
  }

  return {
    totalLiabilities: Math.round(totalLiabilities * 100) / 100,
    totalNextPayment: Math.round(totalNextPayment * 100) / 100,
    activeCount,
    paidOffCount,
    totalCount: (debts || []).length,
  };
}

/**
 * 總資產、總負債與淨資產總覽
 * 公式：
 * - 總資產 = 現金結餘 + 台股市值 + 美股市值(換算TWD) + 外幣市值(換算TWD)
 * - 總負債 = 未償分期／貸款餘額合計
 * - 淨資產 = 總資產 - 總負債
 */
export function calculateNetWorthSummary(state) {
  const cashflow = calculateCashflowSummary(state.transactions || []);
  const portfolio = calculatePortfolioSummary(state.stocks || [], state.fxRates);
  const fx = calculateFxSummary(state.fxHoldings || [], state.fxRates);
  const debts = calculateDebtsSummary(state.debts || []);

  const cashBalance = cashflow.cashBalance;
  const twStockValue = portfolio.twMarketValueTwd;
  const usStockValueTwd = portfolio.usMarketValueTwd;
  const fxValueTwd = fx.totalTwd;
  const totalAssets = cashBalance + twStockValue + usStockValueTwd + fxValueTwd;
  const totalLiabilities = debts.totalLiabilities;
  const netWorth = totalAssets - totalLiabilities;
  const debtRatio = totalAssets > 0 ? (totalLiabilities / totalAssets) * 100 : 0;

  return {
    cashBalance,
    twStockValue,
    usStockValueTwd,
    usStockValueUsd: portfolio.usMarketValueUsd,
    fxValueTwd,
    totalStockValueTwd: portfolio.totalStockMarketValueTwd,
    totalStockPnLTwd: portfolio.totalStockPnLTwd,
    totalAssets,
    totalLiabilities,
    netWorth,
    debtRatio,
    debtsSummary: debts,
  };
}

/**
 * 匯率與股價敏感度壓力測試（純數值模擬，不修改原始資料）
 * @param {object} state - 目前完整狀態
 * @param {number} fxShockPct - 匯率波動百分比 (-20 ~ +20)
 * @param {number} stockShockPct - 持股價格漲跌百分比 (-30 ~ +30)
 */
export function calculateStressTest(state, fxShockPct = 0, stockShockPct = 0) {
  const base = calculateNetWorthSummary(state);
  const fxFactor = 1 + (Number(fxShockPct) || 0) / 100;
  const stockFactor = 1 + (Number(stockShockPct) || 0) / 100;

  const stressedRates = {};
  for (const [code, rate] of Object.entries(state.fxRates || DEFAULT_FX_RATES)) {
    stressedRates[code] = Math.max(0.0001, (Number(rate) || 0) * fxFactor);
  }

  const stressedStocks = (state.stocks || []).map((stock) => {
    const m = calculateStockMetrics(stock, state.fxRates);
    return {
      ...stock,
      currentPrice: Math.max(0.0001, m.currentPrice * stockFactor),
    };
  });

  const stressedState = {
    ...state,
    stocks: stressedStocks,
    fxRates: stressedRates,
  };

  const simulated = calculateNetWorthSummary(stressedState);

  const totalAssetsDelta = simulated.totalAssets - base.totalAssets;
  const totalAssetsDeltaPct =
    Math.abs(base.totalAssets) > 1e-6 ? (totalAssetsDelta / Math.abs(base.totalAssets)) * 100 : 0;

  const stockPnLDelta = simulated.totalStockPnLTwd - base.totalStockPnLTwd;

  const netWorthDelta = simulated.netWorth - base.netWorth;
  const netWorthDeltaPct =
    Math.abs(base.netWorth) > 1e-6 ? (netWorthDelta / Math.abs(base.netWorth)) * 100 : 0;

  return {
    base,
    simulated,
    fxShockPct,
    stockShockPct,
    totalAssetsDelta,
    totalAssetsDeltaPct,
    stockPnLDelta,
    netWorthDelta,
    netWorthDeltaPct,
  };
}
