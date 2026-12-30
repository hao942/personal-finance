// 友善列印個人財務月報表產生器（第 5 步）
import { store } from './store.js';
import {
  TOTAL_EXPENSE_BUDGET_KEY,
  calculateCashflowSummary,
  calculateCategorySpending,
  calculateFxSummary,
  calculateNetWorthSummary,
  calculateStockMetrics,
  escapeHtml,
  evaluateBudgetStatus,
  formatCurrency,
  formatMaskedNumber,
  formatMonthLabel,
  formatNumber,
  formatPercent,
  formatPreciseCurrency,
  formatSignedCurrency,
  formatSignedPercent,
  formatSignedPnL,
  getCurrencyMeta,
  getDebtRemainingMetrics,
  getMonthKey,
  isPrivacyMode,
} from './utils.js';

export function initPrintReportModule() {
  const reportRoot = document.getElementById('print-report-root');
  const btnPrint = document.getElementById('btn-print-report');

  function renderPrintReport() {
    if (!reportRoot) return;
    const state = store.getState();
    const filterMonthEl = document.getElementById('filter-month');
    const selectedMonth = filterMonthEl?.value || 'all';
    const periodLabel =
      selectedMonth === 'all' ? '全部期間' : formatMonthLabel(selectedMonth);

    const periodTransactions =
      selectedMonth === 'all'
        ? state.transactions || []
        : (state.transactions || []).filter((tx) => getMonthKey(tx.date) === selectedMonth);

    const cashflow = calculateCashflowSummary(periodTransactions);
    const { byCategory, totalExpense } = calculateCategorySpending(periodTransactions);
    const nw = calculateNetWorthSummary(state);
    const fxSummary = calculateFxSummary(state.fxHoldings || [], state.fxRates);
    const roleBadgeText =
      document.getElementById('role-status-badge')?.textContent?.trim() || '本機模式';
    const privacyTag = isPrivacyMode() ? '｜隱私遮罩已啟用' : '';
    const printedAt = new Date().toLocaleString('zh-TW');

    // 收支明細列
    const sortedTx = [...periodTransactions].sort((a, b) => a.date.localeCompare(b.date));
    const txRowsHtml =
      sortedTx.length > 0
        ? `
          <table class="print-table">
            <thead>
              <tr>
                <th>日期</th>
                <th>類別</th>
                <th>分類</th>
                <th>項目名稱</th>
                <th class="text-right">金額（TWD）</th>
              </tr>
            </thead>
            <tbody>
              ${sortedTx
                .map(
                  (tx) => `
                    <tr>
                      <td class="tabular-nums">${escapeHtml(tx.date)}</td>
                      <td>${tx.type === 'income' ? '收入' : '支出'}</td>
                      <td>${escapeHtml(tx.category)}</td>
                      <td>${escapeHtml(tx.title)}</td>
                      <td class="text-right tabular-nums">${escapeHtml(formatSignedCurrency(tx.amount, tx.type))}</td>
                    </tr>
                  `
                )
                .join('')}
              <tr class="print-summary-row">
                <td colspan="4">本期收支合計（總收入 ${escapeHtml(formatCurrency(cashflow.totalIncome))} ／ 總支出 ${escapeHtml(formatCurrency(cashflow.totalExpense))}）</td>
                <td class="text-right tabular-nums">結餘 ${escapeHtml(formatCurrency(cashflow.cashBalance))}</td>
              </tr>
            </tbody>
          </table>
        `
        : '<p class="print-empty">本期尚無收支明細紀錄。</p>';

    // 預算執行表
    const budgetEntries = Object.entries(state.budgets || {}).filter(([, limit]) => Number(limit) > 0);
    budgetEntries.sort(([a], [b]) => {
      if (a === TOTAL_EXPENSE_BUDGET_KEY) return -1;
      if (b === TOTAL_EXPENSE_BUDGET_KEY) return 1;
      return a.localeCompare(b, 'zh-Hant');
    });

    const budgetRowsHtml =
      budgetEntries.length > 0
        ? `
          <table class="print-table">
            <thead>
              <tr>
                <th>預算項目</th>
                <th class="text-right">本期已支出</th>
                <th class="text-right">預算上限</th>
                <th class="text-right">使用率</th>
                <th>狀態</th>
              </tr>
            </thead>
            <tbody>
              ${budgetEntries
                .map(([key, limit]) => {
                  const isTotal = key === TOTAL_EXPENSE_BUDGET_KEY;
                  const spent = isTotal ? totalExpense : byCategory[key] || 0;
                  const status = evaluateBudgetStatus(spent, limit);
                  return `
                    <tr>
                      <td>${escapeHtml(isTotal ? '月總支出預算' : `${key} 預算`)}</td>
                      <td class="text-right tabular-nums">${escapeHtml(formatCurrency(spent))}</td>
                      <td class="text-right tabular-nums">${escapeHtml(formatCurrency(limit))}</td>
                      <td class="text-right tabular-nums">${escapeHtml(formatPercent(status.ratio))}</td>
                      <td>${escapeHtml(status.badgeText)}（${escapeHtml(status.footnote)}）</td>
                    </tr>
                  `;
                })
                .join('')}
            </tbody>
          </table>
        `
        : '<p class="print-empty">尚未設定月度預算。</p>';

    // 股票部位明細
    const stocks = state.stocks || [];
    const stocksHtml =
      stocks.length > 0
        ? `
          <table class="print-table">
            <thead>
              <tr>
                <th>標的</th>
                <th>市場</th>
                <th class="text-right">總股數</th>
                <th class="text-right">加權均價</th>
                <th class="text-right">總成本</th>
                <th class="text-right">目前現價</th>
                <th class="text-right">目前市值（TWD）</th>
                <th class="text-right">未實現損益／報酬率</th>
              </tr>
            </thead>
            <tbody>
              ${stocks
                .map((stock) => {
                  const m = calculateStockMetrics(stock, state.fxRates);
                  return `
                    <tr>
                      <td>${escapeHtml(stock.symbol)} ${escapeHtml(stock.name)}</td>
                      <td>${stock.market === 'US' ? '美股 USD' : '台股 TWD'}</td>
                      <td class="text-right tabular-nums">${escapeHtml(formatNumber(m.totalShares, 0, 4))}</td>
                      <td class="text-right tabular-nums">${escapeHtml(formatPreciseCurrency(m.avgCost, m.currency, 2))}</td>
                      <td class="text-right tabular-nums">${escapeHtml(formatCurrency(m.totalCost, m.currency))}</td>
                      <td class="text-right tabular-nums">${escapeHtml(formatPreciseCurrency(m.currentPrice, m.currency, 2))}</td>
                      <td class="text-right tabular-nums">${escapeHtml(formatCurrency(m.marketValueTwd))}</td>
                      <td class="text-right tabular-nums">${escapeHtml(formatSignedPnL(m.unrealizedPnL, m.currency))}（${escapeHtml(formatSignedPercent(m.returnRate))}）</td>
                    </tr>
                  `;
                })
                .join('')}
            </tbody>
          </table>
        `
        : '<p class="print-empty">目前尚無股票部位紀錄。</p>';

    // 外幣各幣別合計
    const fxHtml =
      fxSummary.byCurrency.length > 0
        ? `
          <table class="print-table">
            <thead>
              <tr>
                <th>幣別</th>
                <th class="text-right">原幣持有合計</th>
                <th class="text-right">適用匯率（TWD）</th>
                <th class="text-right">換算市值（TWD）</th>
              </tr>
            </thead>
            <tbody>
              ${fxSummary.byCurrency
                .map((item) => {
                  const meta = getCurrencyMeta(item.currency);
                  return `
                    <tr>
                      <td>${escapeHtml(item.currency)} ${escapeHtml(meta.name)}</td>
                      <td class="text-right tabular-nums">${escapeHtml(formatMaskedNumber(item.totalAmount, 0, 2))} ${escapeHtml(item.currency)}</td>
                      <td class="text-right tabular-nums">${escapeHtml(formatNumber(item.rate, 2, 4))}</td>
                      <td class="text-right tabular-nums">${escapeHtml(formatCurrency(item.twdValue))}</td>
                    </tr>
                  `;
                })
                .join('')}
              <tr class="print-summary-row">
                <td colspan="3">外幣總市值合計（TWD）</td>
                <td class="text-right tabular-nums">${escapeHtml(formatCurrency(fxSummary.totalTwd))}</td>
              </tr>
            </tbody>
          </table>
        `
        : '<p class="print-empty">目前尚無外幣部位紀錄。</p>';

    // 分期負債表
    const debts = state.debts || [];
    const debtsHtml =
      debts.length > 0
        ? `
          <table class="print-table">
            <thead>
              <tr>
                <th>分期項目</th>
                <th class="text-right">年利率</th>
                <th class="text-right">原始總額</th>
                <th class="text-right">繳款進度</th>
                <th class="text-right">未償本金餘額</th>
              </tr>
            </thead>
            <tbody>
              ${debts
                .map((debt) => {
                  const m = getDebtRemainingMetrics(debt);
                  return `
                    <tr>
                      <td>${escapeHtml(debt.title)}</td>
                      <td class="text-right tabular-nums">${escapeHtml(debt.annualRate)}%</td>
                      <td class="text-right tabular-nums">${escapeHtml(formatCurrency(debt.principal))}</td>
                      <td class="text-right tabular-nums">${m.paidPeriods} / ${m.totalPeriods} 期</td>
                      <td class="text-right tabular-nums">${escapeHtml(formatCurrency(m.remainingPrincipal))}</td>
                    </tr>
                  `;
                })
                .join('')}
              <tr class="print-summary-row">
                <td colspan="4">總負債合計（未償分期餘額）</td>
                <td class="text-right tabular-nums">${escapeHtml(formatCurrency(nw.totalLiabilities))}</td>
              </tr>
            </tbody>
          </table>
        `
        : '<p class="print-empty">目前無未償分期負債。</p>';

    reportRoot.innerHTML = `
      <header class="print-header">
        <div>
          <h1>個人金融與資產管理月報表</h1>
          <p class="print-subtitle">Personal Finance &amp; Asset Monthly Statement</p>
        </div>
        <div class="print-meta">
          <div>統計期間：${escapeHtml(periodLabel)}</div>
          <div>列印時間：${escapeHtml(printedAt)}</div>
          <div>權限狀態：${escapeHtml(roleBadgeText)}${escapeHtml(privacyTag)}</div>
        </div>
      </header>

      <section class="print-section">
        <h2>一、總資產與淨資產總覽</h2>
        <div class="print-kpi-grid">
          <div class="print-kpi-box">
            <span class="print-kpi-label">總資產（TWD）</span>
            <span class="print-kpi-value">${escapeHtml(formatCurrency(nw.totalAssets))}</span>
          </div>
          <div class="print-kpi-box">
            <span class="print-kpi-label">總負債（TWD）</span>
            <span class="print-kpi-value">${escapeHtml(formatCurrency(nw.totalLiabilities))}</span>
          </div>
          <div class="print-kpi-box">
            <span class="print-kpi-label">淨資產（TWD）</span>
            <span class="print-kpi-value">${escapeHtml(formatCurrency(nw.netWorth))}</span>
          </div>
          <div class="print-kpi-box">
            <span class="print-kpi-label">負債比／儲蓄率</span>
            <span class="print-kpi-value">${escapeHtml(formatPercent(nw.debtRatio))} ／ ${escapeHtml(formatPercent(cashflow.savingsRate))}</span>
          </div>
        </div>
        <table class="print-table">
          <thead>
            <tr>
              <th>資產組成項目</th>
              <th class="text-right">金額（TWD）</th>
            </tr>
          </thead>
          <tbody>
            <tr><td>現金結餘（全期收入 − 支出）</td><td class="text-right tabular-nums">${escapeHtml(formatCurrency(nw.cashBalance))}</td></tr>
            <tr><td>台股總市值（TWD）</td><td class="text-right tabular-nums">${escapeHtml(formatCurrency(nw.twStockValue))}</td></tr>
            <tr><td>美股總市值（換算 TWD）</td><td class="text-right tabular-nums">${escapeHtml(formatCurrency(nw.usStockValueTwd))}</td></tr>
            <tr><td>外幣總市值（換算 TWD）</td><td class="text-right tabular-nums">${escapeHtml(formatCurrency(nw.fxValueTwd))}</td></tr>
            <tr class="print-summary-row"><td>淨資產（總資產 − 總負債）</td><td class="text-right tabular-nums">${escapeHtml(formatCurrency(nw.netWorth))}</td></tr>
          </tbody>
        </table>
      </section>

      <section class="print-section-breakable">
        <h2>二、收支明細（${escapeHtml(periodLabel)}）</h2>
        ${txRowsHtml}
      </section>

      <section class="print-section">
        <h2>三、月度預算執行狀況</h2>
        ${budgetRowsHtml}
      </section>

      <section class="print-section-breakable">
        <h2>四、股票部位與外幣資產</h2>
        ${stocksHtml}
        <div style="height: 8px;"></div>
        ${fxHtml}
      </section>

      <section class="print-section">
        <h2>五、分期負債追蹤</h2>
        ${debtsHtml}
      </section>

      <footer class="print-footer">
        <span>本報表僅供個人財務紀錄與數值試算參考，嚴禁作為任何投資買賣建議。</span>
        <span>個人金融與資產管理系統</span>
      </footer>
    `;
  }

  btnPrint?.addEventListener('click', () => {
    renderPrintReport();
    window.print();
  });

  window.addEventListener('beforeprint', renderPrintReport);

  return { renderPrintReport };
}
