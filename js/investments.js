// 股票分批買入成本／損益與外幣匯率換算模組（第 2 步）
import { store } from './store.js';
import {
  SUPPORTED_CURRENCIES,
  calculateFxSummary,
  calculatePortfolioSummary,
  calculateStockMetrics,
  escapeHtml,
  formatCurrency,
  formatMaskedNumber,
  formatNumber,
  formatPreciseCurrency,
  formatSignedPercent,
  formatSignedPnL,
  getCurrencyMeta,
  getTodayISO,
  isPrivacyMode,
  validateFxHoldingInput,
  validateStockLotInput,
} from './utils.js';

const FX_API_TWD_URL = 'https://open.er-api.com/v6/latest/TWD';
const FX_API_USD_URL = 'https://open.er-api.com/v6/latest/USD';

async function fetchJsonWithTimeout(url, timeoutMs = 8000) {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    return await response.json();
  } finally {
    window.clearTimeout(timer);
  }
}

async function fetchLiveFxRatesToTwd() {
  const targetCodes = SUPPORTED_CURRENCIES.map((c) => c.code);

  // 優先使用 TWD 基準端點（1 TWD = r 外幣 => 1 外幣 = 1 / r TWD）
  try {
    const data = await fetchJsonWithTimeout(FX_API_TWD_URL);
    if (data && data.result === 'success' && data.rates) {
      const converted = {};
      for (const code of targetCodes) {
        const ratePerTwd = Number(data.rates[code]);
        if (Number.isFinite(ratePerTwd) && ratePerTwd > 0) {
          converted[code] = 1 / ratePerTwd;
        }
      }
      if (Object.keys(converted).length > 0) {
        return {
          rates: converted,
          provider: 'open.er-api.com (TWD)',
          updatedAt: data.time_last_update_utc || new Date().toISOString(),
        };
      }
    }
  } catch (err) {
    console.warn('TWD 匯率 API 抓取失敗，嘗試 USD 基準備援端點：', err);
  }

  // 備援使用 USD 基準端點（1 外幣 = rates.TWD / rates[code] TWD）
  const dataUsd = await fetchJsonWithTimeout(FX_API_USD_URL);
  if (dataUsd && dataUsd.result === 'success' && dataUsd.rates && Number(dataUsd.rates.TWD) > 0) {
    const twdPerUsd = Number(dataUsd.rates.TWD);
    const converted = {};
    for (const code of targetCodes) {
      const perUsd = Number(dataUsd.rates[code]);
      if (Number.isFinite(perUsd) && perUsd > 0) {
        converted[code] = twdPerUsd / perUsd;
      }
    }
    if (Object.keys(converted).length > 0) {
      return {
        rates: converted,
        provider: 'open.er-api.com (USD)',
        updatedAt: dataUsd.time_last_update_utc || new Date().toISOString(),
      };
    }
  }

  throw new Error('匯率 API 回傳格式無效');
}

function getPnLClass(value) {
  if (value > 0) return 'pnl-positive';
  if (value < 0) return 'pnl-negative';
  return 'pnl-neutral';
}

export function initInvestmentsModule({ showToast }) {
  // KPI 參照
  const kpiTwValueEl = document.getElementById('kpi-tw-stock-value');
  const kpiTwPnlEl = document.getElementById('kpi-tw-stock-pnl');
  const kpiUsValueEl = document.getElementById('kpi-us-stock-value');
  const kpiUsPnlEl = document.getElementById('kpi-us-stock-pnl');
  const kpiFxValueEl = document.getElementById('kpi-fx-total-value');
  const kpiFxMetaEl = document.getElementById('kpi-fx-total-meta');
  const kpiInvestTotalEl = document.getElementById('kpi-invest-total-value');
  const kpiInvestPnlEl = document.getElementById('kpi-invest-total-pnl');

  // 股票分批買入表單
  const stockForm = document.getElementById('stock-lot-form');
  const lotMarketSelect = document.getElementById('lot-market');
  const lotSymbolInput = document.getElementById('lot-symbol');
  const lotNameInput = document.getElementById('lot-name');
  const lotDateInput = document.getElementById('lot-date');
  const lotSharesInput = document.getElementById('lot-shares');
  const lotPriceInput = document.getElementById('lot-price');
  const lotPriceLabel = document.getElementById('lot-price-label');
  const stockFormError = document.getElementById('stock-form-error');

  // 股票清單
  const stockTbody = document.getElementById('stock-tbody');
  const stockEmptyState = document.getElementById('stock-empty-state');
  const stockCountLabel = document.getElementById('stock-count-label');

  // 匯率面板
  const btnFetchFx = document.getElementById('btn-fetch-fx-rates');
  const fxRateStatusEl = document.getElementById('fx-rate-status');
  const fxRatesGridEl = document.getElementById('fx-rates-grid');

  // 外幣持有表單與清單
  const fxForm = document.getElementById('fx-holding-form');
  const fxFormTitle = document.getElementById('fx-form-title');
  const fxIdInput = document.getElementById('fx-id');
  const fxCurrencySelect = document.getElementById('fx-currency');
  const fxAmountInput = document.getElementById('fx-amount');
  const fxNoteInput = document.getElementById('fx-note');
  const fxFormError = document.getElementById('fx-form-error');
  const btnSubmitFx = document.getElementById('btn-submit-fx');
  const btnCancelFxEdit = document.getElementById('btn-cancel-fx-edit');
  const fxSubtotalsEl = document.getElementById('fx-subtotals');
  const fxTbody = document.getElementById('fx-tbody');
  const fxEmptyState = document.getElementById('fx-empty-state');

  const expandedStockIds = new Set();
  let editingFxId = null;

  function showFormError(el, msg) {
    if (!msg) {
      el.textContent = '';
      el.classList.add('hidden');
      return;
    }
    el.textContent = msg;
    el.classList.remove('hidden');
  }

  function syncLotPriceLabel() {
    const unit = lotMarketSelect.value === 'US' ? 'USD' : 'TWD';
    lotPriceLabel.innerHTML = `買入單價（${unit}） <span class="required">*</span>`;
  }

  function populateCurrencySelect() {
    fxCurrencySelect.innerHTML = SUPPORTED_CURRENCIES.map(
      (c) => `<option value="${escapeHtml(c.code)}">${escapeHtml(c.code)} - ${escapeHtml(c.name)}</option>`
    ).join('');
  }

  function resetStockForm() {
    lotDateInput.value = getTodayISO();
    lotSymbolInput.value = '';
    lotNameInput.value = '';
    lotSharesInput.value = '';
    lotPriceInput.value = '';
    syncLotPriceLabel();
    showFormError(stockFormError, '');
  }

  function resetFxForm() {
    editingFxId = null;
    fxIdInput.value = '';
    fxCurrencySelect.value = 'USD';
    fxAmountInput.value = '';
    fxNoteInput.value = '';
    fxFormTitle.textContent = '新增外幣部位';
    btnSubmitFx.textContent = '新增外幣';
    btnCancelFxEdit.classList.add('hidden');
    showFormError(fxFormError, '');
  }

  function startEditFx(holding) {
    editingFxId = holding.id;
    fxIdInput.value = holding.id;
    fxCurrencySelect.value = holding.currency;
    fxAmountInput.value = String(holding.amount);
    fxNoteInput.value = holding.note || '';
    fxFormTitle.textContent = '編輯外幣部位';
    btnSubmitFx.textContent = '儲存變更';
    btnCancelFxEdit.classList.remove('hidden');
    showFormError(fxFormError, '');
    fxAmountInput.focus();
    render(store.getState());
  }

  function renderKpis(state) {
    const portfolio = calculatePortfolioSummary(state.stocks, state.fxRates);
    const fxSummary = calculateFxSummary(state.fxHoldings, state.fxRates);

    kpiTwValueEl.textContent = formatCurrency(portfolio.twMarketValueTwd);
    kpiTwPnlEl.className = `kpi-meta tabular-nums ${getPnLClass(portfolio.twPnLTwd)}`;
    kpiTwPnlEl.textContent = `未實現損益 ${formatSignedPnL(portfolio.twPnLTwd, 'TWD')}（${formatSignedPercent(portfolio.twReturnRate)}）`;

    kpiUsValueEl.textContent = formatCurrency(portfolio.usMarketValueTwd);
    kpiUsPnlEl.className = `kpi-meta tabular-nums ${getPnLClass(portfolio.usPnLUsd)}`;
    kpiUsPnlEl.textContent = `原幣 ${formatPreciseCurrency(portfolio.usMarketValueUsd, 'USD', 2)}｜損益 ${formatSignedPnL(portfolio.usPnLUsd, 'USD')}（${formatSignedPercent(portfolio.usReturnRate)}）`;

    kpiFxValueEl.textContent = formatCurrency(fxSummary.totalTwd);
    const usdRate = Number(state.fxRates?.USD || 0).toFixed(4);
    kpiFxMetaEl.textContent = `持有 ${fxSummary.byCurrency.length} 種外幣｜USD 匯率 ${usdRate}`;

    const combinedInvestTwd = portfolio.totalStockMarketValueTwd + fxSummary.totalTwd;
    kpiInvestTotalEl.textContent = formatCurrency(combinedInvestTwd);
    kpiInvestPnlEl.className = `kpi-meta tabular-nums ${getPnLClass(portfolio.totalStockPnLTwd)}`;
    kpiInvestPnlEl.textContent = `持股總損益 ${formatSignedPnL(portfolio.totalStockPnLTwd, 'TWD')}（${formatSignedPercent(portfolio.totalReturnRate)}）`;
  }

  function renderStocksTable(state) {
    const stocks = state.stocks || [];
    stockCountLabel.textContent = `共 ${stocks.length} 檔標的（點擊「批次明細」可展開查看或刪除單筆買入紀錄）`;

    if (stocks.length === 0) {
      stockTbody.innerHTML = '';
      stockEmptyState.classList.remove('hidden');
      return;
    }

    stockEmptyState.classList.add('hidden');
    const rowsHtml = [];

    for (const stock of stocks) {
      const m = calculateStockMetrics(stock, state.fxRates);
      const isExpanded = expandedStockIds.has(stock.id);
      const isUS = stock.market === 'US';
      const marketBadge = isUS
        ? '<span class="market-badge market-us">美股 USD</span>'
        : '<span class="market-badge market-tw">台股 TWD</span>';

      const pnlClass = getPnLClass(m.unrealizedPnL);
      const twdHint = isUS
        ? `<div class="cell-sub tabular-nums">約 ${escapeHtml(formatCurrency(m.marketValueTwd))}</div>`
        : '';
      const pnlTwdHint = isUS
        ? `<div class="cell-sub tabular-nums">${escapeHtml(formatSignedPnL(m.unrealizedPnLTwd, 'TWD'))}</div>`
        : '';

      rowsHtml.push(`
        <tr>
          <td>
            <div class="stock-title-cell">
              <div class="stock-symbol-line">
                <strong>${escapeHtml(stock.symbol)}</strong>
                <span>${escapeHtml(stock.name)}</span>
                ${marketBadge}
              </div>
              <div class="cell-sub">共 ${stock.lots.length} 筆買入批次</div>
            </div>
          </td>
          <td class="text-right tabular-nums">${escapeHtml(formatNumber(m.totalShares, 0, 4))}</td>
          <td class="text-right tabular-nums">
            ${escapeHtml(formatPreciseCurrency(m.avgCost, m.currency, 2))}
          </td>
          <td class="text-right tabular-nums">
            ${escapeHtml(formatCurrency(m.totalCost, m.currency))}
          </td>
          <td class="text-right">
            ${
              isPrivacyMode()
                ? '<span class="masked-pill tabular-nums">****</span>'
                : `<div class="inline-price-editor">
                    <input
                      type="number"
                      class="form-control form-control-sm tabular-nums price-input"
                      data-stock-price-input="${escapeHtml(stock.id)}"
                      value="${escapeHtml(m.currentPrice)}"
                      min="0.0001"
                      step="any"
                      aria-label="${escapeHtml(stock.symbol)} 目前現價（${m.currency}）"
                    />
                    <button
                      type="button"
                      class="btn-icon"
                      data-stock-action="save-price"
                      data-stock-id="${escapeHtml(stock.id)}"
                    >
                      套用
                    </button>
                  </div>`
            }
          </td>
          <td class="text-right tabular-nums">
            <div><strong>${escapeHtml(formatCurrency(m.marketValue, m.currency))}</strong></div>
            ${twdHint}
          </td>
          <td class="text-right tabular-nums">
            <div class="${pnlClass}"><strong>${escapeHtml(formatSignedPnL(m.unrealizedPnL, m.currency))}</strong></div>
            <div class="${pnlClass} cell-sub">${escapeHtml(formatSignedPercent(m.returnRate))}</div>
            ${pnlTwdHint}
          </td>
          <td class="text-right">
            <div class="row-actions">
              <button
                type="button"
                class="btn-icon"
                data-stock-action="toggle-lots"
                data-stock-id="${escapeHtml(stock.id)}"
              >
                ${isExpanded ? '收合批次' : '批次明細'}
              </button>
              <button
                type="button"
                class="btn-icon btn-icon-danger"
                data-stock-action="delete-stock"
                data-stock-id="${escapeHtml(stock.id)}"
              >
                刪除
              </button>
            </div>
          </td>
        </tr>
      `);

      if (isExpanded) {
        const sortedLots = [...stock.lots].sort((a, b) => a.date.localeCompare(b.date));
        const lotRows = sortedLots
          .map((lot, idx) => {
            const lotCost = (Number(lot.shares) || 0) * (Number(lot.price) || 0);
            return `
              <tr>
                <td class="tabular-nums">#${idx + 1}</td>
                <td class="tabular-nums">${escapeHtml(lot.date)}</td>
                <td class="text-right tabular-nums">${escapeHtml(formatNumber(lot.shares, 0, 4))} 股</td>
                <td class="text-right tabular-nums">${escapeHtml(formatPreciseCurrency(lot.price, m.currency, 2))}</td>
                <td class="text-right tabular-nums">${escapeHtml(formatCurrency(lotCost, m.currency))}</td>
                <td class="text-right">
                  <button
                    type="button"
                    class="btn-icon btn-icon-danger"
                    data-stock-action="delete-lot"
                    data-stock-id="${escapeHtml(stock.id)}"
                    data-lot-id="${escapeHtml(lot.id)}"
                  >
                    刪除此批
                  </button>
                </td>
              </tr>
            `;
          })
          .join('');

        rowsHtml.push(`
          <tr class="lot-detail-row">
            <td colspan="8">
              <div class="lot-detail-box">
                <div class="lot-detail-header">
                  <span><strong>${escapeHtml(stock.symbol)} ${escapeHtml(stock.name)}</strong> 分批買入紀錄（加權平均成本 ${escapeHtml(formatPreciseCurrency(m.avgCost, m.currency, 2))}）</span>
                </div>
                <table class="sub-table">
                  <thead>
                    <tr>
                      <th>批次</th>
                      <th>買入日期</th>
                      <th class="text-right">股數</th>
                      <th class="text-right">買入單價</th>
                      <th class="text-right">該批成本</th>
                      <th class="text-right">操作</th>
                    </tr>
                  </thead>
                  <tbody>${lotRows}</tbody>
                </table>
              </div>
            </td>
          </tr>
        `);
      }
    }

    stockTbody.innerHTML = rowsHtml.join('');
  }

  function renderFxRatesPanel(state) {
    const meta = state.fxMeta || {};
    let statusText = '目前使用預設參考匯率（可點擊抓取即時匯率，或隨時手動輸入覆寫）';
    if (meta.source === 'api') {
      const timeStr = meta.updatedAt
        ? new Date(meta.updatedAt).toLocaleString('zh-TW')
        : '';
      statusText = `即時匯率來源：${meta.provider || 'open.er-api.com'}（更新於 ${timeStr}，仍可手動調整）`;
    } else if (meta.source === 'manual') {
      statusText = '目前為手動匯率模式（修改數值即同步重算美股與外幣 TWD 市值）';
    }
    fxRateStatusEl.textContent = statusText;

    // 預設永遠顯示 USD、JPY、EUR，並動態納入其他已持有幣別
    const displayCodes = new Set(['USD', 'JPY', 'EUR']);
    for (const h of state.fxHoldings || []) {
      displayCodes.add(h.currency);
    }

    fxRatesGridEl.innerHTML = Array.from(displayCodes)
      .map((code) => {
        const currencyMeta = getCurrencyMeta(code);
        const rate = state.fxRates?.[code] ?? 1;
        return `
          <div class="fx-rate-card">
            <div class="fx-rate-head">
              <strong>${escapeHtml(code)}</strong>
              <span>${escapeHtml(currencyMeta.name)} → TWD</span>
            </div>
            <div class="fx-rate-input-row">
              <span class="fx-rate-prefix">1 ${escapeHtml(code)} =</span>
              <input
                type="number"
                class="form-control form-control-sm tabular-nums"
                data-fx-rate-input="${escapeHtml(code)}"
                value="${escapeHtml(rate)}"
                min="0.0001"
                step="any"
                aria-label="${escapeHtml(code)} 兌新台幣匯率"
              />
              <button
                type="button"
                class="btn-icon"
                data-fx-rate-save="${escapeHtml(code)}"
              >
                套用
              </button>
            </div>
          </div>
        `;
      })
      .join('');
  }

  function renderFxHoldings(state) {
    const holdings = state.fxHoldings || [];
    const summary = calculateFxSummary(holdings, state.fxRates);

    if (summary.byCurrency.length === 0) {
      fxSubtotalsEl.innerHTML =
        '<div class="fx-subtotal-empty">尚無外幣部位，請新增外幣或載入標準測試資料。</div>';
    } else {
      fxSubtotalsEl.innerHTML = summary.byCurrency
        .map((item) => {
          const meta = getCurrencyMeta(item.currency);
          return `
            <div class="fx-subtotal-chip">
              <div class="fx-subtotal-title">${escapeHtml(item.currency)} ${escapeHtml(meta.name)} 合計</div>
              <div class="fx-subtotal-orig tabular-nums">${escapeHtml(formatMaskedNumber(item.totalAmount, 0, 2))} ${escapeHtml(item.currency)}</div>
              <div class="fx-subtotal-twd tabular-nums">≈ ${escapeHtml(formatCurrency(item.twdValue))}（匯率 ${escapeHtml(formatNumber(item.rate, 2, 4))}）</div>
            </div>
          `;
        })
        .join('');
    }

    if (holdings.length === 0) {
      fxTbody.innerHTML = '';
      fxEmptyState.classList.remove('hidden');
      return;
    }

    fxEmptyState.classList.add('hidden');
    fxTbody.innerHTML = holdings
      .map((item) => {
        const meta = getCurrencyMeta(item.currency);
        const rate = Number(state.fxRates?.[item.currency]) || 1;
        const twdVal = (Number(item.amount) || 0) * rate;
        const rowClass = editingFxId === item.id ? 'is-editing' : '';
        return `
          <tr class="${rowClass}">
            <td>
              <strong>${escapeHtml(item.currency)}</strong>
              <span class="cell-sub-inline">${escapeHtml(meta.name)}</span>
            </td>
            <td>${escapeHtml(item.note || '—')}</td>
            <td class="text-right tabular-nums">${escapeHtml(formatMaskedNumber(item.amount, 0, 2))} ${escapeHtml(item.currency)}</td>
            <td class="text-right tabular-nums">${escapeHtml(formatNumber(rate, 2, 4))}</td>
            <td class="text-right tabular-nums"><strong>${escapeHtml(formatCurrency(twdVal))}</strong></td>
            <td class="text-right">
              <div class="row-actions">
                <button type="button" class="btn-icon" data-fx-action="edit" data-fx-id="${escapeHtml(item.id)}">編輯</button>
                <button type="button" class="btn-icon btn-icon-danger" data-fx-action="delete" data-fx-id="${escapeHtml(item.id)}">刪除</button>
              </div>
            </td>
          </tr>
        `;
      })
      .join('');
  }

  function render(state) {
    renderKpis(state);
    renderStocksTable(state);
    renderFxRatesPanel(state);
    renderFxHoldings(state);
  }

  /* ---------------- 事件綁定 ---------------- */
  lotMarketSelect.addEventListener('change', syncLotPriceLabel);

  // 輸入既有股票代號時自動帶入名稱，方便加買新批次
  lotSymbolInput.addEventListener('blur', () => {
    const sym = lotSymbolInput.value.trim().toUpperCase();
    if (!sym || lotNameInput.value.trim()) return;
    const match = store
      .getState()
      .stocks.find((s) => s.market === lotMarketSelect.value && s.symbol.toUpperCase() === sym);
    if (match) {
      lotNameInput.value = match.name;
    }
  });

  stockForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const payload = {
      market: lotMarketSelect.value,
      symbol: lotSymbolInput.value,
      name: lotNameInput.value,
      date: lotDateInput.value,
      shares: lotSharesInput.value,
      price: lotPriceInput.value,
    };

    const err = validateStockLotInput(payload);
    if (err) {
      showFormError(stockFormError, err);
      return;
    }

    store.addStockLot(payload);
    showToast(`已新增 ${payload.symbol.trim().toUpperCase()} 買入批次`, 'success');
    resetStockForm();
  });

  function applyStockPrice(stockId) {
    const input = stockTbody.querySelector(`input[data-stock-price-input="${CSS.escape(stockId)}"]`);
    if (!input) return;
    const val = Number(input.value);
    if (!Number.isFinite(val) || val <= 0) {
      showToast('現價必須為大於 0 的數字', 'warning');
      render(store.getState());
      return;
    }
    store.updateStockPrice(stockId, val);
    showToast('已更新股票現價並重算損益與圖表', 'success');
  }

  stockTbody.addEventListener('click', (event) => {
    const btn = event.target.closest('button[data-stock-action]');
    if (!btn) return;
    const action = btn.dataset.stockAction;
    const stockId = btn.dataset.stockId;

    if (action === 'save-price') {
      applyStockPrice(stockId);
    } else if (action === 'toggle-lots') {
      if (expandedStockIds.has(stockId)) {
        expandedStockIds.delete(stockId);
      } else {
        expandedStockIds.add(stockId);
      }
      render(store.getState());
    } else if (action === 'delete-lot') {
      const lotId = btn.dataset.lotId;
      store.deleteStockLot(stockId, lotId);
      showToast('已刪除該筆買入批次並重算均價', 'warning');
    } else if (action === 'delete-stock') {
      const target = store.getState().stocks.find((s) => s.id === stockId);
      if (!target) return;
      if (!window.confirm(`確定要刪除「${target.symbol} ${target.name}」全部持股紀錄嗎？`)) {
        return;
      }
      expandedStockIds.delete(stockId);
      store.deleteStock(stockId);
      showToast(`已刪除持股 ${target.symbol}`, 'warning');
    }
  });

  stockTbody.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    const input = event.target.closest('input[data-stock-price-input]');
    if (!input) return;
    event.preventDefault();
    applyStockPrice(input.dataset.stockPriceInput);
  });

  // 抓取免費即時匯率 API（失敗時自動退回手動模式）
  btnFetchFx.addEventListener('click', async () => {
    const originalText = btnFetchFx.textContent;
    btnFetchFx.disabled = true;
    btnFetchFx.textContent = '抓取中...';
    try {
      const result = await fetchLiveFxRatesToTwd();
      store.setFxRatesBulk(result.rates, {
        source: 'api',
        provider: result.provider,
        updatedAt: result.updatedAt,
      });
      showToast('已更新免費即時匯率並重新換算 TWD 市值', 'success');
    } catch (err) {
      console.warn('即時匯率 API 抓取失敗，退回手動模式：', err);
      fxRateStatusEl.textContent =
        '即時匯率 API 暫時無法連線，已自動退回手動輸入模式，請直接調整下方匯率數值。';
      showToast('無法取得即時匯率，已自動退回手動匯率備援模式', 'warning');
    } finally {
      btnFetchFx.disabled = false;
      btnFetchFx.textContent = originalText;
    }
  });

  function applyFxRate(code) {
    const input = fxRatesGridEl.querySelector(`input[data-fx-rate-input="${CSS.escape(code)}"]`);
    if (!input) return;
    const val = Number(input.value);
    if (!Number.isFinite(val) || val <= 0) {
      showToast(`${code} 匯率必須大於 0`, 'warning');
      render(store.getState());
      return;
    }
    store.setFxRate(code, val, 'manual');
    showToast(`已手動更新 ${code} 匯率為 ${val}`, 'success');
  }

  fxRatesGridEl.addEventListener('click', (event) => {
    const btn = event.target.closest('button[data-fx-rate-save]');
    if (!btn) return;
    applyFxRate(btn.dataset.fxRateSave);
  });

  fxRatesGridEl.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    const input = event.target.closest('input[data-fx-rate-input]');
    if (!input) return;
    event.preventDefault();
    applyFxRate(input.dataset.fxRateInput);
  });

  // 外幣部位表單 CRUD
  btnCancelFxEdit.addEventListener('click', () => {
    resetFxForm();
    render(store.getState());
  });

  fxForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const payload = {
      currency: fxCurrencySelect.value,
      amount: fxAmountInput.value,
      note: fxNoteInput.value,
    };

    const err = validateFxHoldingInput(payload);
    if (err) {
      showFormError(fxFormError, err);
      return;
    }

    if (editingFxId) {
      store.updateFxHolding(editingFxId, payload);
      showToast(`已更新 ${payload.currency} 外幣部位`, 'success');
    } else {
      store.addFxHolding(payload);
      showToast(`已新增 ${payload.currency} 外幣部位`, 'success');
    }

    resetFxForm();
  });

  fxTbody.addEventListener('click', (event) => {
    const btn = event.target.closest('button[data-fx-action]');
    if (!btn) return;
    const action = btn.dataset.fxAction;
    const id = btn.dataset.fxId;
    const target = store.getState().fxHoldings.find((item) => item.id === id);
    if (!target) return;

    if (action === 'edit') {
      startEditFx(target);
    } else if (action === 'delete') {
      if (editingFxId === id) {
        resetFxForm();
      }
      store.deleteFxHolding(id);
      showToast(`已刪除 ${target.currency} 外幣紀錄`, 'warning');
    }
  });

  // 初始化
  populateCurrencySelect();
  resetStockForm();
  resetFxForm();

  store.subscribe(render);
  render(store.getState());

  return {
    resetUi() {
      expandedStockIds.clear();
      resetStockForm();
      resetFxForm();
      render(store.getState());
    },
  };
}
