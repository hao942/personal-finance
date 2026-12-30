// 分期試算器（0% 無息／有息本息平均攤還）與分期負債追蹤模組（第 3 步）
import { store } from './store.js';
import {
  EXPENSE_CATEGORIES,
  calculateInstallmentPlan,
  escapeHtml,
  formatCurrency,
  formatPercent,
  getDebtRemainingMetrics,
  validateInstallmentInput,
} from './utils.js';

export function initInstallmentsModule({ showToast }) {
  // 試算器表單與結果區
  const calcForm = document.getElementById('installment-form');
  const titleInput = document.getElementById('inst-title');
  const principalInput = document.getElementById('inst-principal');
  const monthsInput = document.getElementById('inst-months');
  const rateInput = document.getElementById('inst-rate');
  const calcErrorEl = document.getElementById('inst-form-error');

  const previewSection = document.getElementById('inst-preview-section');
  const previewMonthlyEl = document.getElementById('inst-monthly-payment');
  const previewMonthlyNoteEl = document.getElementById('inst-monthly-note');
  const previewInterestEl = document.getElementById('inst-total-interest');
  const previewTotalEl = document.getElementById('inst-total-payment');
  const previewScheduleTbody = document.getElementById('inst-schedule-tbody');
  const btnAddToDebts = document.getElementById('btn-add-to-debts');

  // 我的分期負債清單區
  const autoExpenseCheck = document.getElementById('debt-auto-expense');
  const autoExpenseCatSelect = document.getElementById('debt-expense-category');
  const debtListEl = document.getElementById('debt-list');
  const debtCountLabel = document.getElementById('debt-count-label');

  let lastPreviewInput = null;
  const expandedDebtIds = new Set();

  function populateExpenseCategories() {
    if (!autoExpenseCatSelect) return;
    autoExpenseCatSelect.innerHTML = EXPENSE_CATEGORIES.map(
      (cat) => `<option value="${escapeHtml(cat)}">${escapeHtml(cat)}</option>`
    ).join('');
    autoExpenseCatSelect.value = '其他';
  }

  function showFormError(msg) {
    if (!msg) {
      calcErrorEl.textContent = '';
      calcErrorEl.classList.add('hidden');
      return;
    }
    calcErrorEl.textContent = msg;
    calcErrorEl.classList.remove('hidden');
  }

  function renderPreview(input, plan) {
    lastPreviewInput = input;
    previewSection.classList.remove('hidden');

    previewMonthlyEl.textContent = formatCurrency(plan.monthlyPayment);
    if (plan.monthlyPayment !== plan.lastPayment) {
      previewMonthlyNoteEl.textContent = `尾數差額併入最後一期：第 ${plan.months} 期 ${formatCurrency(plan.lastPayment)}`;
    } else if (plan.annualRate === 0) {
      previewMonthlyNoteEl.textContent = '0% 無息平均分期';
    } else {
      previewMonthlyNoteEl.textContent = `年利率 ${plan.annualRate}% 本息平均攤還`;
    }

    previewInterestEl.textContent = formatCurrency(plan.totalInterest);
    previewTotalEl.textContent = formatCurrency(plan.totalPayment);

    previewScheduleTbody.innerHTML = plan.schedule
      .map(
        (row) => `
          <tr>
            <td class="tabular-nums">第 ${row.period} 期</td>
            <td class="text-right tabular-nums"><strong>${escapeHtml(formatCurrency(row.payment))}</strong></td>
            <td class="text-right tabular-nums">${escapeHtml(formatCurrency(row.principalPart))}</td>
            <td class="text-right tabular-nums">${escapeHtml(formatCurrency(row.interest))}</td>
            <td class="text-right tabular-nums">${escapeHtml(formatCurrency(row.remainingBalance))}</td>
          </tr>
        `
      )
      .join('');
  }

  function runPreviewCalculation({ silent = false } = {}) {
    const payload = {
      title: titleInput.value.trim(),
      principal: Number(principalInput.value),
      months: Number(monthsInput.value),
      annualRate: Number(rateInput.value === '' ? 0 : rateInput.value),
    };

    const err = validateInstallmentInput(payload);
    if (err) {
      if (!silent) showFormError(err);
      lastPreviewInput = null;
      previewSection.classList.add('hidden');
      return null;
    }

    showFormError('');
    const plan = calculateInstallmentPlan(payload);
    renderPreview(payload, plan);
    return { payload, plan };
  }

  function renderDebtsList(state) {
    const debts = state.debts || [];
    const activeCount = debts.filter((d) => !getDebtRemainingMetrics(d).isPaidOff).length;
    debtCountLabel.textContent = `共 ${debts.length} 筆分期負債（${activeCount} 筆還款中）`;

    if (debts.length === 0) {
      debtListEl.innerHTML = `
        <div class="empty-state">
          <p class="empty-title">目前尚無分期負債紀錄</p>
          <p class="empty-desc">請先在左側分期試算器試算後，點擊「加入我的分期負債」即會自動連動總負債與淨資產。</p>
        </div>
      `;
      return;
    }

    debtListEl.innerHTML = debts
      .map((debt) => {
        const m = getDebtRemainingMetrics(debt);
        const progressPct = m.totalPeriods > 0 ? (m.paidPeriods / m.totalPeriods) * 100 : 0;
        const isExpanded = expandedDebtIds.has(debt.id);
        const rateLabel = debt.annualRate > 0 ? `年利率 ${debt.annualRate}%` : '0% 無息';
        const statusTag = m.isPaidOff
          ? '<span class="budget-status-tag status-safe">已繳清</span>'
          : '<span class="budget-status-tag status-warning">還款中</span>';

        const nextInfo = m.isPaidOff
          ? '所有期數皆已完成繳款'
          : `下一期（第 ${m.nextInstallment.period} 期）應繳 ${formatCurrency(m.nextInstallment.payment)}（本金 ${formatCurrency(m.nextInstallment.principalPart)}＋利息 ${formatCurrency(m.nextInstallment.interest)}）`;

        const scheduleTableHtml = isExpanded
          ? `
            <div class="debt-schedule-wrap">
              <table class="sub-table">
                <thead>
                  <tr>
                    <th>期數</th>
                    <th>狀態</th>
                    <th class="text-right">應繳金額</th>
                    <th class="text-right">償還本金</th>
                    <th class="text-right">利息</th>
                    <th class="text-right">剩餘本金</th>
                  </tr>
                </thead>
                <tbody>
                  ${(debt.schedule || [])
                    .map((row) => {
                      const isPaid = row.period <= m.paidPeriods;
                      const isNext = row.period === m.paidPeriods + 1;
                      const statusBadge = isPaid
                        ? '<span class="period-pill is-paid">已繳</span>'
                        : isNext
                          ? '<span class="period-pill is-next">待繳</span>'
                          : '<span class="period-pill">未到期</span>';
                      return `
                        <tr class="${isPaid ? 'row-paid' : ''}">
                          <td class="tabular-nums">第 ${row.period} 期</td>
                          <td>${statusBadge}</td>
                          <td class="text-right tabular-nums">${escapeHtml(formatCurrency(row.payment))}</td>
                          <td class="text-right tabular-nums">${escapeHtml(formatCurrency(row.principalPart))}</td>
                          <td class="text-right tabular-nums">${escapeHtml(formatCurrency(row.interest))}</td>
                          <td class="text-right tabular-nums">${escapeHtml(formatCurrency(row.remainingBalance))}</td>
                        </tr>
                      `;
                    })
                    .join('')}
                </tbody>
              </table>
            </div>
          `
          : '';

        return `
          <article class="debt-card ${m.isPaidOff ? 'is-paid-off' : ''}">
            <div class="debt-card-top">
              <div>
                <div class="debt-title-row">
                  <h4>${escapeHtml(debt.title)}</h4>
                  ${statusTag}
                  <span class="category-chip">${escapeHtml(rateLabel)}</span>
                </div>
                <p class="debt-meta tabular-nums">
                  原始總額 ${escapeHtml(formatCurrency(debt.principal))}｜進度 ${m.paidPeriods} / ${m.totalPeriods} 期（${escapeHtml(formatPercent(progressPct, 0))}）
                </p>
              </div>
              <div class="debt-balance-box text-right">
                <span class="debt-balance-label">未償本金餘額</span>
                <strong class="debt-balance-value tabular-nums">${escapeHtml(formatCurrency(m.remainingPrincipal))}</strong>
              </div>
            </div>

            <div class="progress-track" role="progressbar" aria-valuenow="${Math.round(progressPct)}" aria-valuemin="0" aria-valuemax="100">
              <div class="progress-fill ${m.isPaidOff ? 'is-safe' : 'is-warning'}" style="width: ${progressPct.toFixed(1)}%"></div>
            </div>

            <div class="debt-card-bottom">
              <span class="debt-next-info tabular-nums">${escapeHtml(nextInfo)}</span>
              <div class="row-actions">
                <button
                  type="button"
                  class="btn btn-primary btn-sm"
                  data-debt-action="pay-one"
                  data-debt-id="${escapeHtml(debt.id)}"
                  ${m.isPaidOff ? 'disabled' : ''}
                >
                  ${m.isPaidOff ? '已繳清' : '標記已繳一期'}
                </button>
                <button
                  type="button"
                  class="btn-icon"
                  data-debt-action="toggle-schedule"
                  data-debt-id="${escapeHtml(debt.id)}"
                >
                  ${isExpanded ? '收合明細' : '攤還表'}
                </button>
                <button
                  type="button"
                  class="btn-icon btn-icon-danger"
                  data-debt-action="delete"
                  data-debt-id="${escapeHtml(debt.id)}"
                >
                  刪除
                </button>
              </div>
            </div>
            ${scheduleTableHtml}
          </article>
        `;
      })
      .join('');
  }

  /* ---------------- 事件綁定 ---------------- */
  calcForm.addEventListener('submit', (event) => {
    event.preventDefault();
    runPreviewCalculation({ silent: false });
  });

  btnAddToDebts.addEventListener('click', () => {
    const result = runPreviewCalculation({ silent: false });
    if (!result) return;
    store.addDebt(result.payload);
    showToast(`已將「${result.payload.title}」加入分期負債，淨資產已同步更新`, 'success');
  });

  debtListEl.addEventListener('click', (event) => {
    const btn = event.target.closest('button[data-debt-action]');
    if (!btn) return;
    const action = btn.dataset.debtAction;
    const debtId = btn.dataset.debtId;
    const target = store.getState().debts.find((d) => d.id === debtId);
    if (!target) return;

    if (action === 'pay-one') {
      const recordExpense = Boolean(autoExpenseCheck?.checked);
      const expenseCategory = autoExpenseCatSelect?.value || '其他';
      const paidInfo = store.markDebtPeriodPaid(debtId, {
        recordExpense,
        expenseCategory,
      });
      if (paidInfo) {
        const suffix = paidInfo.createdTx ? '並已自動新增一筆支出紀錄' : '（未產生支出紀錄）';
        showToast(
          `「${target.title}」已標記第 ${paidInfo.period}/${paidInfo.totalPeriods} 期已繳，${suffix}`,
          'success'
        );
      }
    } else if (action === 'toggle-schedule') {
      if (expandedDebtIds.has(debtId)) {
        expandedDebtIds.delete(debtId);
      } else {
        expandedDebtIds.add(debtId);
      }
      renderDebtsList(store.getState());
    } else if (action === 'delete') {
      if (!window.confirm(`確定要刪除分期負債「${target.title}」嗎？`)) return;
      expandedDebtIds.delete(debtId);
      store.deleteDebt(debtId);
      showToast(`已刪除分期負債「${target.title}」`, 'warning');
    }
  });

  // 初始化
  populateExpenseCategories();
  runPreviewCalculation({ silent: true });

  store.subscribe((state) => {
    renderDebtsList(state);
    if (lastPreviewInput) {
      renderPreview(lastPreviewInput, calculateInstallmentPlan(lastPreviewInput));
    }
  });
  renderDebtsList(store.getState());

  return {
    resetUi() {
      expandedDebtIds.clear();
      renderDebtsList(store.getState());
    },
  };
}
