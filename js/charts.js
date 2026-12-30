// Chart.js 報表與視覺化圖表模組（第 2 步）
// 包含：1. 支出分類佔比圓圈圖  2. 收支對比長條圖  3. 資產配置佔比圓餅圖
import { store } from './store.js';
import {
  calculateAssetAllocation,
  calculateCategorySpending,
  calculateMonthlyCashflow,
  formatCurrency,
  formatMonthLabel,
  formatPercent,
  isPrivacyMode,
} from './utils.js';

const EXPENSE_PALETTE = [
  '#2563eb',
  '#f59e0b',
  '#10b981',
  '#ef4444',
  '#8b5cf6',
  '#06b6d4',
  '#ec4899',
  '#64748b',
];

const ASSET_PALETTE = ['#0ea5e9', '#10b981', '#2563eb', '#f59e0b'];

export function initChartsModule() {
  const expenseCanvas = document.getElementById('chart-expense-categories');
  const expenseEmpty = document.getElementById('chart-expense-empty');

  const cashflowCanvas = document.getElementById('chart-cashflow-comparison');
  const cashflowEmpty = document.getElementById('chart-cashflow-empty');

  const assetCanvas = document.getElementById('chart-asset-allocation');
  const assetEmpty = document.getElementById('chart-asset-empty');
  const assetNote = document.getElementById('chart-asset-note');

  const instances = {
    expense: null,
    cashflow: null,
    asset: null,
  };

  function destroyChart(key) {
    if (instances[key]) {
      instances[key].destroy();
      instances[key] = null;
    }
  }

  function showChartEmpty(canvas, emptyEl, message) {
    if (canvas) canvas.classList.add('hidden');
    if (emptyEl) {
      emptyEl.textContent = message;
      emptyEl.classList.remove('hidden');
    }
  }

  function showChartCanvas(canvas, emptyEl) {
    if (canvas) canvas.classList.remove('hidden');
    if (emptyEl) emptyEl.classList.add('hidden');
  }

  function renderExpenseDoughnut(state) {
    if (!expenseCanvas) return;
    if (typeof window.Chart === 'undefined') {
      showChartEmpty(expenseCanvas, expenseEmpty, '無法載入 Chart.js（請檢查網路連線）');
      return;
    }

    const { byCategory, totalExpense } = calculateCategorySpending(state.transactions || []);
    const entries = Object.entries(byCategory)
      .filter(([, value]) => value > 0)
      .sort((a, b) => b[1] - a[1]);

    if (entries.length === 0 || totalExpense <= 0) {
      destroyChart('expense');
      showChartEmpty(expenseCanvas, expenseEmpty, '尚無支出資料，新增支出或載入測試資料後自動繪製。');
      return;
    }

    showChartCanvas(expenseCanvas, expenseEmpty);
    const labels = entries.map(([cat]) => cat);
    const values = entries.map(([, amt]) => amt);
    const colors = labels.map((_, idx) => EXPENSE_PALETTE[idx % EXPENSE_PALETTE.length]);

    destroyChart('expense');
    instances.expense = new window.Chart(expenseCanvas, {
      type: 'doughnut',
      data: {
        labels,
        datasets: [
          {
            data: values,
            backgroundColor: colors,
            borderColor: '#ffffff',
            borderWidth: 2,
            hoverOffset: 6,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '58%',
        plugins: {
          legend: {
            position: 'bottom',
            labels: {
              boxWidth: 12,
              padding: 12,
              font: { size: 12 },
            },
          },
          tooltip: {
            callbacks: {
              label(ctx) {
                const val = Number(ctx.raw) || 0;
                const pct = totalExpense > 0 ? (val / totalExpense) * 100 : 0;
                return ` ${ctx.label}：${formatCurrency(val)}（${formatPercent(pct)}）`;
              },
            },
          },
        },
      },
    });
  }

  function renderCashflowBar(state) {
    if (!cashflowCanvas) return;
    if (typeof window.Chart === 'undefined') {
      showChartEmpty(cashflowCanvas, cashflowEmpty, '無法載入 Chart.js（請檢查網路連線）');
      return;
    }

    const monthly = calculateMonthlyCashflow(state.transactions || []);
    if (monthly.length === 0) {
      destroyChart('cashflow');
      showChartEmpty(cashflowCanvas, cashflowEmpty, '尚無收支資料，新增紀錄或載入測試資料後自動繪製。');
      return;
    }

    showChartCanvas(cashflowCanvas, cashflowEmpty);
    const labels = monthly.map((m) => formatMonthLabel(m.monthKey));
    const incomeData = monthly.map((m) => m.income);
    const expenseData = monthly.map((m) => m.expense);

    destroyChart('cashflow');
    instances.cashflow = new window.Chart(cashflowCanvas, {
      type: 'bar',
      data: {
        labels,
        datasets: [
          {
            label: '收入',
            data: incomeData,
            backgroundColor: '#059669',
            borderRadius: 6,
            maxBarThickness: 42,
          },
          {
            label: '支出',
            data: expenseData,
            backgroundColor: '#dc2626',
            borderRadius: 6,
            maxBarThickness: 42,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            position: 'bottom',
            labels: {
              boxWidth: 12,
              padding: 12,
              font: { size: 12 },
            },
          },
          tooltip: {
            callbacks: {
              label(ctx) {
                return ` ${ctx.dataset.label}：${formatCurrency(ctx.raw)}`;
              },
            },
          },
        },
        scales: {
          y: {
            beginAtZero: true,
            ticks: {
              callback(value) {
                if (isPrivacyMode()) return '****';
                return `NT$ ${Number(value).toLocaleString('zh-TW')}`;
              },
            },
            grid: {
              color: '#e2e8f0',
            },
          },
          x: {
            grid: { display: false },
          },
        },
      },
    });
  }

  function renderAssetPie(state) {
    if (!assetCanvas) return;
    if (typeof window.Chart === 'undefined') {
      showChartEmpty(assetCanvas, assetEmpty, '無法載入 Chart.js（請檢查網路連線）');
      return;
    }

    const alloc = calculateAssetAllocation(state);
    if (assetNote) {
      if (alloc.cashRaw < 0) {
        assetNote.textContent = `註：目前現金結餘為 ${formatCurrency(alloc.cashRaw)}（負值），圓餅圖佔比中現金以 NT$ 0 計入。`;
        assetNote.classList.remove('hidden');
      } else {
        assetNote.textContent = '';
        assetNote.classList.add('hidden');
      }
    }

    if (alloc.totalPositiveAssets <= 0) {
      destroyChart('asset');
      showChartEmpty(assetCanvas, assetEmpty, '尚無可配置資產，新增收支、股票或外幣後自動繪製。');
      return;
    }

    showChartCanvas(assetCanvas, assetEmpty);
    const items = [
      { label: '現金結餘', value: alloc.cashForChart, color: ASSET_PALETTE[0] },
      { label: '台股市值', value: alloc.twStock, color: ASSET_PALETTE[1] },
      { label: '美股市值（TWD）', value: alloc.usStock, color: ASSET_PALETTE[2] },
      { label: '外幣市值（TWD）', value: alloc.foreignCurrency, color: ASSET_PALETTE[3] },
    ];

    destroyChart('asset');
    instances.asset = new window.Chart(assetCanvas, {
      type: 'pie',
      data: {
        labels: items.map((i) => i.label),
        datasets: [
          {
            data: items.map((i) => Math.round(i.value)),
            backgroundColor: items.map((i) => i.color),
            borderColor: '#ffffff',
            borderWidth: 2,
            hoverOffset: 6,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            position: 'bottom',
            labels: {
              boxWidth: 12,
              padding: 12,
              font: { size: 12 },
            },
          },
          tooltip: {
            callbacks: {
              label(ctx) {
                const val = Number(ctx.raw) || 0;
                const pct =
                  alloc.totalPositiveAssets > 0 ? (val / alloc.totalPositiveAssets) * 100 : 0;
                return ` ${ctx.label}：${formatCurrency(val)}（${formatPercent(pct)}）`;
              },
            },
          },
        },
      },
    });
  }

  function renderAll(state) {
    renderExpenseDoughnut(state);
    renderCashflowBar(state);
    renderAssetPie(state);
  }

  function resizeAll() {
    Object.values(instances).forEach((chart) => {
      if (chart && typeof chart.resize === 'function') {
        chart.resize();
      }
    });
  }

  store.subscribe(renderAll);
  renderAll(store.getState());

  return { renderAll, resizeAll };
}
