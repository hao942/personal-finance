// 收支記錄與月度預算警戒條模組（第 1 步）
import { store } from './store.js';
import {
  ALL_CATEGORIES,
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  TOTAL_EXPENSE_BUDGET_KEY,
  calculateCashflowSummary,
  calculateCategorySpending,
  escapeHtml,
  evaluateBudgetStatus,
  formatCurrency,
  formatMonthLabel,
  formatPercent,
  formatSignedCurrency,
  getMonthKey,
  getTodayISO,
  validateTransactionInput,
} from './utils.js';

export function initTransactionsModule({ showToast }) {
  // DOM 參照
  const filterMonthEl = document.getElementById('filter-month');
  const filterTypeEl = document.getElementById('filter-type');
  const filterCategoryEl = document.getElementById('filter-category');
  const filterKeywordEl = document.getElementById('filter-keyword');

  const kpiIncomeEl = document.getElementById('kpi-total-income');
  const kpiIncomeMetaEl = document.getElementById('kpi-income-meta');
  const kpiExpenseEl = document.getElementById('kpi-total-expense');
  const kpiExpenseMetaEl = document.getElementById('kpi-expense-meta');
  const kpiBalanceEl = document.getElementById('kpi-cash-balance');
  const kpiBalanceMetaEl = document.getElementById('kpi-balance-meta');

  const txForm = document.getElementById('transaction-form');
  const txFormTitle = document.getElementById('tx-form-title');
  const txIdInput = document.getElementById('tx-id');
  const txDateInput = document.getElementById('tx-date');
  const txTypeSelect = document.getElementById('tx-type');
  const txCategorySelect = document.getElementById('tx-category');
  const txAmountInput = document.getElementById('tx-amount');
  const txTitleInput = document.getElementById('tx-title');
  const txFormError = document.getElementById('tx-form-error');
  const btnSubmitTx = document.getElementById('btn-submit-tx');
  const btnCancelEdit = document.getElementById('btn-cancel-edit');

  const txTbody = document.getElementById('transaction-tbody');
  const txEmptyState = document.getElementById('tx-empty-state');
  const txListCount = document.getElementById('tx-list-count');

  const budgetForm = document.getElementById('budget-form');
  const budgetTargetSelect = document.getElementById('budget-target');
  const budgetLimitInput = document.getElementById('budget-limit');
  const budgetFormError = document.getElementById('budget-form-error');
  const budgetListEl = document.getElementById('budget-list');

  let editingId = null;

  // 初始化分類下拉選單
  function populateTxCategoryOptions(type, selectedCategory = '') {
    const categories = type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
    txCategorySelect.innerHTML = categories
      .map((cat) => `<option value="${escapeHtml(cat)}">${escapeHtml(cat)}</option>`)
      .join('');
    if (selectedCategory && categories.includes(selectedCategory)) {
      txCategorySelect.value = selectedCategory;
    }
  }

  function populateFilterCategories() {
    filterCategoryEl.innerHTML =
      '<option value="all">全部分類</option>' +
      ALL_CATEGORIES.map(
        (cat) => `<option value="${escapeHtml(cat)}">${escapeHtml(cat)}</option>`
      ).join('');
  }

  function populateBudgetTargets() {
    const options = [
      { value: TOTAL_EXPENSE_BUDGET_KEY, label: '月總支出預算' },
      ...EXPENSE_CATEGORIES.map((cat) => ({ value: cat, label: `${cat}（分類預算）` })),
    ];
    budgetTargetSelect.innerHTML = options
      .map(
        (opt) =>
          `<option value="${escapeHtml(opt.value)}">${escapeHtml(opt.label)}</option>`
      )
      .join('');
  }

  function showFormError(el, message) {
    if (!message) {
      el.textContent = '';
      el.classList.add('hidden');
      return;
    }
    el.textContent = message;
    el.classList.remove('hidden');
  }

  function resetTxForm() {
    editingId = null;
    txIdInput.value = '';
    txDateInput.value = getTodayISO();
    txTypeSelect.value = 'expense';
    populateTxCategoryOptions('expense');
    txAmountInput.value = '';
    txTitleInput.value = '';
    txFormTitle.textContent = '新增收支紀錄';
    btnSubmitTx.textContent = '新增紀錄';
    btnCancelEdit.classList.add('hidden');
    showFormError(txFormError, '');
  }

  function startEditTransaction(tx) {
    editingId = tx.id;
    txIdInput.value = tx.id;
    txDateInput.value = tx.date;
    txTypeSelect.value = tx.type;
    populateTxCategoryOptions(tx.type, tx.category);
    txAmountInput.value = String(tx.amount);
    txTitleInput.value = tx.title;
    txFormTitle.textContent = '編輯收支紀錄';
    btnSubmitTx.textContent = '儲存變更';
    btnCancelEdit.classList.remove('hidden');
    showFormError(txFormError, '');
    txTitleInput.focus();
    render(store.getState());
  }

  function syncMonthOptions(transactions) {
    const currentSelection = filterMonthEl.value || 'all';
    const months = Array.from(
      new Set(transactions.map((tx) => getMonthKey(tx.date)).filter(Boolean))
    ).sort((a, b) => b.localeCompare(a));

    filterMonthEl.innerHTML =
      '<option value="all">全部期間</option>' +
      months
        .map(
          (month) =>
            `<option value="${escapeHtml(month)}">${escapeHtml(formatMonthLabel(month))}</option>`
        )
        .join('');

    if (currentSelection === 'all' || months.includes(currentSelection)) {
      filterMonthEl.value = currentSelection;
    } else {
      filterMonthEl.value = 'all';
    }
  }

  function getPeriodTransactions(transactions) {
    const selectedMonth = filterMonthEl.value || 'all';
    if (selectedMonth === 'all') return transactions;
    return transactions.filter((tx) => getMonthKey(tx.date) === selectedMonth);
  }

  function renderKpis(periodTransactions) {
    const summary = calculateCashflowSummary(periodTransactions);

    kpiIncomeEl.textContent = formatCurrency(summary.totalIncome);
    kpiIncomeMetaEl.textContent = `共 ${summary.incomeCount} 筆收入紀錄`;

    kpiExpenseEl.textContent = formatCurrency(summary.totalExpense);
    kpiExpenseMetaEl.textContent = `共 ${summary.expenseCount} 筆支出紀錄`;

    kpiBalanceEl.textContent = formatCurrency(summary.cashBalance);
    kpiBalanceEl.classList.toggle('is-negative', summary.cashBalance < 0);
    kpiBalanceMetaEl.textContent =
      summary.totalIncome > 0
        ? `本期儲蓄率 ${formatPercent(summary.savingsRate)}`
        : '尚無收入可供計算儲蓄率';
  }

  function renderTransactionsTable(periodTransactions) {
    const typeFilter = filterTypeEl.value;
    const categoryFilter = filterCategoryEl.value;
    const keyword = filterKeywordEl.value.trim().toLowerCase();

    const filtered = periodTransactions
      .filter((tx) => {
        if (typeFilter !== 'all' && tx.type !== typeFilter) return false;
        if (categoryFilter !== 'all' && tx.category !== categoryFilter) return false;
        if (
          keyword &&
          !tx.title.toLowerCase().includes(keyword) &&
          !tx.category.toLowerCase().includes(keyword)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.date !== b.date) return b.date.localeCompare(a.date);
        return b.id.localeCompare(a.id);
      });

    txListCount.textContent = `顯示 ${filtered.length} 筆紀錄（本期共 ${periodTransactions.length} 筆）`;

    if (filtered.length === 0) {
      txTbody.innerHTML = '';
      txEmptyState.classList.remove('hidden');
      return;
    }

    txEmptyState.classList.add('hidden');
    txTbody.innerHTML = filtered
      .map((tx) => {
        const isIncome = tx.type === 'income';
        const rowClass = editingId === tx.id ? 'is-editing' : '';
        return `
          <tr class="${rowClass}">
            <td class="tabular-nums">${escapeHtml(tx.date)}</td>
            <td>
              <span class="type-pill ${isIncome ? 'type-income' : 'type-expense'}">
                ${isIncome ? '收入' : '支出'}
              </span>
            </td>
            <td><span class="category-chip">${escapeHtml(tx.category)}</span></td>
            <td>${escapeHtml(tx.title)}</td>
            <td class="text-right tabular-nums ${isIncome ? 'amount-income' : 'amount-expense'}">
              ${escapeHtml(formatSignedCurrency(tx.amount, tx.type))}
            </td>
            <td class="text-right">
              <div class="row-actions">
                <button type="button" class="btn-icon" data-action="edit" data-id="${escapeHtml(tx.id)}">編輯</button>
                <button type="button" class="btn-icon btn-icon-danger" data-action="delete" data-id="${escapeHtml(tx.id)}">刪除</button>
              </div>
            </td>
          </tr>
        `;
      })
      .join('');
  }

  function renderBudgets(periodTransactions, budgets) {
    const entries = Object.entries(budgets || {}).filter(([, limit]) => Number(limit) > 0);
    if (entries.length === 0) {
      budgetListEl.innerHTML =
        '<div class="budget-empty">尚未設定月度預算。請從上方選擇項目與上限金額建立警戒進度條。</div>';
      return;
    }

    const { byCategory, totalExpense } = calculateCategorySpending(periodTransactions);

    // 將「月總支出預算」排在最前面，其餘依分類順序排列
    entries.sort(([keyA], [keyB]) => {
      if (keyA === TOTAL_EXPENSE_BUDGET_KEY) return -1;
      if (keyB === TOTAL_EXPENSE_BUDGET_KEY) return 1;
      return keyA.localeCompare(keyB, 'zh-Hant');
    });

    budgetListEl.innerHTML = entries
      .map(([key, limit]) => {
        const isTotal = key === TOTAL_EXPENSE_BUDGET_KEY;
        const label = isTotal ? '月總支出預算' : `${key} 預算`;
        const spent = isTotal ? totalExpense : byCategory[key] || 0;
        const status = evaluateBudgetStatus(spent, limit);

        return `
          <div class="budget-item is-${status.level}">
            <div class="budget-item-top">
              <div class="budget-name-wrap">
                <span class="budget-name">${escapeHtml(label)}</span>
                <span class="budget-status-tag status-${status.level}">
                  ${escapeHtml(status.badgeText)}
                </span>
              </div>
              <button
                type="button"
                class="btn-icon btn-icon-danger"
                data-budget-remove="${escapeHtml(key)}"
                aria-label="移除 ${escapeHtml(label)}"
              >
                移除
              </button>
            </div>
            <div class="budget-numbers tabular-nums">
              <span>已支出 ${escapeHtml(formatCurrency(spent))} ／ 上限 ${escapeHtml(formatCurrency(limit))}</span>
              <span class="budget-ratio">${escapeHtml(formatPercent(status.ratio))}</span>
            </div>
            <div class="progress-track" role="progressbar" aria-valuenow="${Math.round(status.ratio)}" aria-valuemin="0" aria-valuemax="100">
              <div class="progress-fill is-${status.level}" style="width: ${status.barWidth.toFixed(1)}%"></div>
            </div>
            <div class="budget-footnote is-${status.level}">
              ${escapeHtml(status.footnote)}
            </div>
          </div>
        `;
      })
      .join('');
  }

  function render(state) {
    syncMonthOptions(state.transactions);
    const periodTransactions = getPeriodTransactions(state.transactions);
    renderKpis(periodTransactions);
    renderTransactionsTable(periodTransactions);
    renderBudgets(periodTransactions, state.budgets);
  }

  // 事件綁定
  txTypeSelect.addEventListener('change', () => {
    populateTxCategoryOptions(txTypeSelect.value);
  });

  btnCancelEdit.addEventListener('click', () => {
    resetTxForm();
    render(store.getState());
  });

  txForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const payload = {
      date: txDateInput.value,
      type: txTypeSelect.value,
      category: txCategorySelect.value,
      title: txTitleInput.value,
      amount: txAmountInput.value,
    };

    const errorMsg = validateTransactionInput(payload);
    if (errorMsg) {
      showFormError(txFormError, errorMsg);
      return;
    }

    if (editingId) {
      store.updateTransaction(editingId, payload);
      showToast('已更新收支紀錄', 'success');
    } else {
      store.addTransaction(payload);
      showToast('已新增收支紀錄', 'success');
    }

    resetTxForm();
  });

  txTbody.addEventListener('click', (event) => {
    const btn = event.target.closest('button[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;
    const id = btn.dataset.id;
    const tx = store.getState().transactions.find((item) => item.id === id);
    if (!tx) return;

    if (action === 'edit') {
      startEditTransaction(tx);
    } else if (action === 'delete') {
      if (editingId === id) {
        resetTxForm();
      }
      store.deleteTransaction(id);
      showToast(`已刪除「${tx.title}」`, 'warning');
    }
  });

  budgetForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const target = budgetTargetSelect.value;
    const limit = Number(budgetLimitInput.value);

    if (!target) {
      showFormError(budgetFormError, '請選擇預算項目。');
      return;
    }
    if (!Number.isFinite(limit) || limit <= 0) {
      showFormError(budgetFormError, '預算上限必須為大於 0 的金額。');
      return;
    }

    showFormError(budgetFormError, '');
    store.setBudget(target, limit);
    budgetLimitInput.value = '';
    const label = target === TOTAL_EXPENSE_BUDGET_KEY ? '月總支出' : target;
    showToast(`已儲存「${label}」預算上限`, 'success');
  });

  budgetListEl.addEventListener('click', (event) => {
    const btn = event.target.closest('button[data-budget-remove]');
    if (!btn) return;
    const key = btn.dataset.budgetRemove;
    store.removeBudget(key);
    showToast('已移除該項預算設定', 'warning');
  });

  const handleFilterChange = () => render(store.getState());
  filterMonthEl.addEventListener('change', handleFilterChange);
  filterTypeEl.addEventListener('change', handleFilterChange);
  filterCategoryEl.addEventListener('change', handleFilterChange);
  filterKeywordEl.addEventListener('input', handleFilterChange);

  // 初始化 UI 狀態並訂閱 store
  populateFilterCategories();
  populateBudgetTargets();
  resetTxForm();

  store.subscribe(render);
  render(store.getState());

  return {
    resetFilters() {
      filterMonthEl.value = 'all';
      filterTypeEl.value = 'all';
      filterCategoryEl.value = 'all';
      filterKeywordEl.value = '';
      resetTxForm();
      render(store.getState());
    },
  };
}
