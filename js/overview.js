// 總資產／淨資產總覽、壓力測試模擬器與 JSON 備份還原模組（第 3 步）
import { store } from './store.js';
import {
  calculateNetWorthSummary,
  calculateStressTest,
  escapeHtml,
  formatCurrency,
  formatPercent,
  formatSignedPercent,
  formatSignedPnL,
} from './utils.js';

function getDeltaClass(value) {
  if (value > 0) return 'pnl-positive';
  if (value < 0) return 'pnl-negative';
  return 'pnl-neutral';
}

function buildBackupFilename() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`;
  return `personal-finance-backup-${stamp}.json`;
}

export function initOverviewModule({ showToast, onAfterImport }) {
  // 總資產／總負債／淨資產 KPI
  const kpiTotalAssetsEl = document.getElementById('kpi-total-assets');
  const kpiTotalAssetsMetaEl = document.getElementById('kpi-total-assets-meta');
  const kpiTotalLiabilitiesEl = document.getElementById('kpi-total-liabilities');
  const kpiTotalLiabilitiesMetaEl = document.getElementById('kpi-total-liabilities-meta');
  const kpiNetWorthEl = document.getElementById('kpi-net-worth');
  const kpiNetWorthMetaEl = document.getElementById('kpi-net-worth-meta');
  const breakdownBodyEl = document.getElementById('asset-breakdown-tbody');

  // 壓力測試滑桿模擬器
  const fxSlider = document.getElementById('stress-fx-slider');
  const stockSlider = document.getElementById('stress-stock-slider');
  const fxValueLabel = document.getElementById('stress-fx-value');
  const stockValueLabel = document.getElementById('stress-stock-value');
  const btnStressReset = document.getElementById('btn-stress-reset');
  const presetBtns = document.querySelectorAll('button[data-stress-preset]');

  const stressBaseAssetsEl = document.getElementById('stress-base-assets');
  const stressSimAssetsEl = document.getElementById('stress-sim-assets');
  const stressDeltaAssetsEl = document.getElementById('stress-delta-assets');

  const stressBasePnlEl = document.getElementById('stress-base-pnl');
  const stressSimPnlEl = document.getElementById('stress-sim-pnl');
  const stressDeltaPnlEl = document.getElementById('stress-delta-pnl');

  const stressBaseNetEl = document.getElementById('stress-base-net');
  const stressSimNetEl = document.getElementById('stress-sim-net');
  const stressDeltaNetEl = document.getElementById('stress-delta-net');

  // JSON 備份與還原
  const btnExportJson = document.getElementById('btn-export-json');
  const btnImportJson = document.getElementById('btn-import-json');
  const importFileInput = document.getElementById('input-import-json');
  const backupStatusEl = document.getElementById('backup-status');

  function renderNetWorth(state) {
    const nw = calculateNetWorthSummary(state);

    kpiTotalAssetsEl.textContent = formatCurrency(nw.totalAssets);
    kpiTotalAssetsMetaEl.textContent = `現金＋台股＋美股(TWD)＋外幣(TWD)`;

    kpiTotalLiabilitiesEl.textContent = formatCurrency(nw.totalLiabilities);
    kpiTotalLiabilitiesMetaEl.textContent =
      nw.debtsSummary.activeCount > 0
        ? `還款中 ${nw.debtsSummary.activeCount} 筆｜下期應繳 ${formatCurrency(nw.debtsSummary.totalNextPayment)}`
        : '目前無未償分期負債';

    kpiNetWorthEl.textContent = formatCurrency(nw.netWorth);
    kpiNetWorthEl.classList.toggle('is-negative', nw.netWorth < 0);
    kpiNetWorthMetaEl.textContent = `總資產扣除總負債｜負債比 ${formatPercent(nw.debtRatio)}`;

    const denom = Math.max(0, nw.cashBalance) + nw.twStockValue + nw.usStockValueTwd + nw.fxValueTwd;
    const pctOf = (val) => (denom > 0 ? formatPercent((Math.max(0, val) / denom) * 100) : '0.0%');

    const rows = [
      {
        label: '現金結餘（收入 − 支出）',
        amount: nw.cashBalance,
        share: pctOf(nw.cashBalance),
        cls: nw.cashBalance < 0 ? 'pnl-negative' : '',
      },
      {
        label: '台股總市值（TWD）',
        amount: nw.twStockValue,
        share: pctOf(nw.twStockValue),
        cls: '',
      },
      {
        label: '美股總市值（換算 TWD）',
        amount: nw.usStockValueTwd,
        share: pctOf(nw.usStockValueTwd),
        cls: '',
      },
      {
        label: '外幣總市值（換算 TWD）',
        amount: nw.fxValueTwd,
        share: pctOf(nw.fxValueTwd),
        cls: '',
      },
      {
        label: '總資產小計',
        amount: nw.totalAssets,
        share: '100.0%',
        cls: 'summary-row',
      },
      {
        label: '減：總負債（未償分期餘額）',
        amount: -nw.totalLiabilities,
        share: formatPercent(nw.debtRatio),
        cls: nw.totalLiabilities > 0 ? 'pnl-negative' : '',
      },
      {
        label: '淨資產（總資產 − 總負債）',
        amount: nw.netWorth,
        share: '—',
        cls: `summary-row net-worth-row ${nw.netWorth < 0 ? 'pnl-negative' : 'pnl-positive'}`,
      },
    ];

    breakdownBodyEl.innerHTML = rows
      .map(
        (r) => `
          <tr class="${r.cls}">
            <td>${escapeHtml(r.label)}</td>
            <td class="text-right tabular-nums">${escapeHtml(formatCurrency(r.amount))}</td>
            <td class="text-right tabular-nums">${escapeHtml(r.share)}</td>
          </tr>
        `
      )
      .join('');
  }

  function renderStressTest(state) {
    const fxShock = Number(fxSlider?.value || 0);
    const stockShock = Number(stockSlider?.value || 0);

    fxValueLabel.textContent = formatSignedPercent(fxShock, 0);
    fxValueLabel.className = `slider-value tabular-nums ${getDeltaClass(fxShock)}`;

    stockValueLabel.textContent = formatSignedPercent(stockShock, 0);
    stockValueLabel.className = `slider-value tabular-nums ${getDeltaClass(stockShock)}`;

    const res = calculateStressTest(state, fxShock, stockShock);

    stressBaseAssetsEl.textContent = formatCurrency(res.base.totalAssets);
    stressSimAssetsEl.textContent = formatCurrency(res.simulated.totalAssets);
    stressDeltaAssetsEl.textContent = `${formatSignedPnL(res.totalAssetsDelta, 'TWD')}（${formatSignedPercent(res.totalAssetsDeltaPct)}）`;
    stressDeltaAssetsEl.className = `stress-delta tabular-nums ${getDeltaClass(res.totalAssetsDelta)}`;

    stressBasePnlEl.textContent = formatSignedPnL(res.base.totalStockPnLTwd, 'TWD');
    stressSimPnlEl.textContent = formatSignedPnL(res.simulated.totalStockPnLTwd, 'TWD');
    stressDeltaPnlEl.textContent = `${formatSignedPnL(res.stockPnLDelta, 'TWD')}`;
    stressDeltaPnlEl.className = `stress-delta tabular-nums ${getDeltaClass(res.stockPnLDelta)}`;

    stressBaseNetEl.textContent = formatCurrency(res.base.netWorth);
    stressSimNetEl.textContent = formatCurrency(res.simulated.netWorth);
    stressDeltaNetEl.textContent = `${formatSignedPnL(res.netWorthDelta, 'TWD')}（${formatSignedPercent(res.netWorthDeltaPct)}）`;
    stressDeltaNetEl.className = `stress-delta tabular-nums ${getDeltaClass(res.netWorthDelta)}`;
  }

  function renderBackupStatus(state) {
    if (!backupStatusEl) return;
    const txCount = state.transactions?.length || 0;
    const stockCount = state.stocks?.length || 0;
    const fxCount = state.fxHoldings?.length || 0;
    const debtCount = state.debts?.length || 0;
    backupStatusEl.textContent = `目前資料筆數：收支 ${txCount} 筆、股票 ${stockCount} 檔、外幣 ${fxCount} 筆、分期負債 ${debtCount} 筆`;
  }

  function render(state) {
    renderNetWorth(state);
    renderStressTest(state);
    renderBackupStatus(state);
  }

  /* ---------------- 壓力測試滑桿事件 ---------------- */
  const handleSliderInput = () => renderStressTest(store.getState());
  fxSlider?.addEventListener('input', handleSliderInput);
  stockSlider?.addEventListener('input', handleSliderInput);

  btnStressReset?.addEventListener('click', () => {
    fxSlider.value = '0';
    stockSlider.value = '0';
    renderStressTest(store.getState());
  });

  presetBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      fxSlider.value = btn.dataset.fx || '0';
      stockSlider.value = btn.dataset.stock || '0';
      renderStressTest(store.getState());
    });
  });

  /* ---------------- JSON 備份與還原事件 ---------------- */
  btnExportJson?.addEventListener('click', () => {
    try {
      const payload = store.exportBackupPayload();
      const jsonStr = JSON.stringify(payload, null, 2);
      const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = buildBackupFilename();
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      showToast('已匯出完整 JSON 備份檔', 'success');
    } catch (err) {
      console.error('匯出 JSON 失敗：', err);
      showToast('匯出 JSON 失敗，請再試一次', 'warning');
    }
  });

  btnImportJson?.addEventListener('click', () => {
    importFileInput.value = '';
    importFileInput.click();
  });

  importFileInput?.addEventListener('change', async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;

    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const confirmed = window.confirm(
        `確定要從「${file.name}」還原備份嗎？這將覆蓋目前本機的收支、預算、股票、外幣與負債資料。`
      );
      if (!confirmed) return;

      store.importBackupPayload(parsed);
      if (typeof onAfterImport === 'function') {
        onAfterImport();
      }
      showToast(`已成功從「${file.name}」還原所有財務資料`, 'success');
    } catch (err) {
      console.error('匯入 JSON 失敗：', err);
      showToast(`還原失敗：${err.message || 'JSON 格式錯誤'}`, 'warning');
    } finally {
      importFileInput.value = '';
    }
  });

  store.subscribe(render);
  render(store.getState());

  return {
    resetUi() {
      if (fxSlider) fxSlider.value = '0';
      if (stockSlider) stockSlider.value = '0';
      render(store.getState());
    },
  };
}
