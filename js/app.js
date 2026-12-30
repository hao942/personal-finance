// 主程式進入點（第 1～5 步完整版）
import { initAuthSyncModule } from './auth-sync.js';
import { initChartsModule } from './charts.js';
import { initInstallmentsModule } from './installments.js';
import { initInvestmentsModule } from './investments.js';
import { initOverviewModule } from './overview.js';
import { initPrintReportModule } from './report.js';
import { store } from './store.js';
import { initTransactionsModule } from './transactions.js';
import { isPrivacyMode, setPrivacyMode } from './utils.js';

const PRIVACY_STORAGE_KEY = 'personal_finance_privacy_v1';

function showToast(message, variant = 'info') {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = `toast toast-${variant}`;
  toast.textContent = message;
  container.appendChild(toast);

  window.setTimeout(() => {
    toast.remove();
  }, 3200);
}

function initTabs(onTabChange) {
  const tabs = document.querySelectorAll('.nav-tab[data-tab]');
  const panels = document.querySelectorAll('.tab-panel');

  tabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      const targetKey = tab.dataset.tab;
      tabs.forEach((item) => {
        const active = item.dataset.tab === targetKey;
        item.classList.toggle('is-active', active);
        item.setAttribute('aria-selected', String(active));
      });
      panels.forEach((panel) => {
        panel.classList.toggle('is-active', panel.id === `panel-${targetKey}`);
      });
      if (typeof onTabChange === 'function') {
        onTabChange(targetKey);
      }
    });
  });
}

function initPrivacyToggle({ onToggle }) {
  const btn = document.getElementById('btn-privacy-toggle');
  if (!btn) return;

  let saved = false;
  try {
    saved = localStorage.getItem(PRIVACY_STORAGE_KEY) === 'true';
  } catch {
    saved = false;
  }

  function applyState(enabled, { notify = false } = {}) {
    setPrivacyMode(enabled);
    document.body.classList.toggle('is-privacy-masked', enabled);
    btn.setAttribute('aria-pressed', String(enabled));
    btn.classList.toggle('is-privacy-active', enabled);
    btn.textContent = enabled ? '顯示金額（已遮罩）' : '隱藏金額';

    try {
      localStorage.setItem(PRIVACY_STORAGE_KEY, String(enabled));
    } catch {
      // 忽略本機儲存限制
    }

    if (notify && typeof onToggle === 'function') {
      onToggle(enabled);
    }
  }

  // 在其他模組初始化前先套用儲存的遮罩狀態
  applyState(saved, { notify: false });

  btn.addEventListener('click', () => {
    const next = !isPrivacyMode();
    applyState(next, { notify: true });
  });
}

function bootstrap() {
  let chartsModule = null;
  let authSyncModule = null;

  initPrivacyToggle({
    onToggle(enabled) {
      store.refreshUi();
      if (chartsModule) {
        chartsModule.renderAll(store.getState());
      }
      if (authSyncModule) {
        authSyncModule.applyReadOnlyUI();
      }
      showToast(
        enabled ? '已開啟隱私遮罩模式（金額已隱藏為 ****）' : '已關閉隱私遮罩模式，恢復顯示金額',
        enabled ? 'warning' : 'success'
      );
    },
  });

  const txModule = initTransactionsModule({ showToast });
  const investModule = initInvestmentsModule({ showToast });
  chartsModule = initChartsModule();
  const installmentsModule = initInstallmentsModule({ showToast });
  const overviewModule = initOverviewModule({
    showToast,
    onAfterImport() {
      txModule.resetFilters();
      investModule.resetUi();
      installmentsModule.resetUi();
      chartsModule.renderAll(store.getState());
    },
  });

  authSyncModule = initAuthSyncModule({
    showToast,
    onWorkspaceHydrated() {
      chartsModule.renderAll(store.getState());
    },
  });

  initPrintReportModule();

  initTabs((tabKey) => {
    if (tabKey === 'investments') {
      window.requestAnimationFrame(() => {
        chartsModule.renderAll(store.getState());
        chartsModule.resizeAll();
      });
    }
    authSyncModule.applyReadOnlyUI();
  });

  const btnLoadSample = document.getElementById('btn-load-sample');
  const btnClearData = document.getElementById('btn-clear-data');

  btnLoadSample?.addEventListener('click', () => {
    if (store.isReadOnly()) {
      showToast('目前為唯讀模式（僅可檢視），無法載入覆蓋資料', 'warning');
      return;
    }
    store.loadSampleData();
    txModule.resetFilters();
    investModule.resetUi();
    installmentsModule.resetUi();
    overviewModule.resetUi();
    showToast(
      '已載入標準測試資料（收支 65,600／23,630／41,970、股票 2330／0050／MU、外幣 USD／JPY／EUR）',
      'success'
    );
  });

  btnClearData?.addEventListener('click', () => {
    if (store.isReadOnly()) {
      showToast('目前為唯讀模式（僅可檢視），無法清空資料', 'warning');
      return;
    }
    const confirmed = window.confirm(
      '確定要清空目前所有收支、預算、股票、外幣與分期負債資料嗎？'
    );
    if (!confirmed) return;
    store.clearAll();
    txModule.resetFilters();
    investModule.resetUi();
    installmentsModule.resetUi();
    overviewModule.resetUi();
    showToast('已清空所有資料', 'warning');
  });
}

document.addEventListener('DOMContentLoaded', bootstrap);
