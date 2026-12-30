// Firebase Google 登入、Firestore 雲端同步與 RBAC 權限管理模組（第 4 步）
import {
  DEFAULT_AUTHORIZED_EMAIL,
  FIREBASE_CONFIG,
  FIRESTORE_COLLECTION,
  isFirebaseConfigured,
} from './firebase-config.js';
import { normalizeEmail, normalizeEmailList, store } from './store.js';
import { escapeHtml } from './utils.js';

const FIREBASE_SDK_VERSION = '10.14.1';
const FIREBASE_CDN_BASE = `https://www.gstatic.com/firebasejs/${FIREBASE_SDK_VERSION}`;

const WRITE_CONTROL_SELECTORS = [
  '#btn-load-sample',
  '#btn-clear-data',
  '#transaction-form input, #transaction-form select, #transaction-form button',
  '#budget-form input, #budget-form select, #budget-form button',
  '#transaction-tbody button[data-action="edit"]',
  '#transaction-tbody button[data-action="delete"]',
  '#budget-list button[data-budget-remove]',
  '#stock-lot-form input, #stock-lot-form select, #stock-lot-form button',
  '#stock-tbody input[data-stock-price-input]',
  '#stock-tbody button[data-stock-action="save-price"]',
  '#stock-tbody button[data-stock-action="delete-lot"]',
  '#stock-tbody button[data-stock-action="delete-stock"]',
  '#btn-fetch-fx-rates',
  '#fx-rates-grid input[data-fx-rate-input]',
  '#fx-rates-grid button[data-fx-rate-save]',
  '#fx-holding-form input, #fx-holding-form select, #fx-holding-form button',
  '#fx-tbody button[data-fx-action="edit"]',
  '#fx-tbody button[data-fx-action="delete"]',
  '#btn-import-json',
  '#btn-add-to-debts',
  '#debt-auto-expense',
  '#debt-expense-category',
  '#debt-list button[data-debt-action="pay-one"]',
  '#debt-list button[data-debt-action="delete"]',
];

export function initAuthSyncModule({ showToast, onWorkspaceHydrated }) {
  // 頂部導覽與唯讀橫幅參照
  const roleBadgeEl = document.getElementById('role-status-badge');
  const topbarAuthBtn = document.getElementById('btn-topbar-auth');
  const readonlyBannerEl = document.getElementById('readonly-banner');
  const readonlyBannerTextEl = document.getElementById('readonly-banner-text');
  const btnExitPreviewBanner = document.getElementById('btn-exit-readonly-banner');

  // 分頁 4：Firebase 設定與登入狀態
  const configNoticeEl = document.getElementById('cloud-config-notice');
  const authStatusTextEl = document.getElementById('auth-status-text');
  const authUserDetailEl = document.getElementById('auth-user-detail');
  const btnGoogleSignIn = document.getElementById('btn-google-signin');
  const btnGoogleSignOut = document.getElementById('btn-google-signout');

  // 雲端工作區與同步
  const workspaceSelectEl = document.getElementById('cloud-workspace-select');
  const btnCreateWorkspace = document.getElementById('btn-create-workspace');
  const btnSyncNow = document.getElementById('btn-sync-now');
  const btnCopyShareLink = document.getElementById('btn-copy-share-link');
  const syncStatusEl = document.getElementById('cloud-sync-status');
  const workspaceMetaEl = document.getElementById('cloud-workspace-meta');

  // 唯讀視角預覽開關
  const previewToggleEl = document.getElementById('toggle-readonly-preview');
  const previewStatusTextEl = document.getElementById('readonly-preview-status');

  // RBAC 權限管理面板
  const rbacNoticeEl = document.getElementById('rbac-owner-notice');
  const rbacForm = document.getElementById('rbac-add-form');
  const rbacEmailInput = document.getElementById('rbac-email');
  const rbacRoleSelect = document.getElementById('rbac-role');
  const rbacErrorEl = document.getElementById('rbac-form-error');
  const rbacTbodyEl = document.getElementById('rbac-tbody');
  const rbacOwnerRowEl = document.getElementById('rbac-owner-info');

  // 執行狀態
  const firebaseReady = isFirebaseConfigured();
  let fb = null; // 動態載入後的 { app, auth, db, ...sdkFns }
  let currentUser = null;
  let accessibleWorkspaces = []; // [{ id, name, ownerUid, ownerEmail, writers, readers, role }]
  let activeWorkspaceId = null;
  let activeWorkspaceDoc = null;
  let unsubscribeSnapshot = null;
  let syncTimer = null;
  let previewReadOnly = false;
  let isSyncing = false;
  let lastSyncError = '';

  function showRbacError(msg) {
    if (!rbacErrorEl) return;
    if (!msg) {
      rbacErrorEl.textContent = '';
      rbacErrorEl.classList.add('hidden');
      return;
    }
    rbacErrorEl.textContent = msg;
    rbacErrorEl.classList.remove('hidden');
  }

  function getActualRole() {
    if (!currentUser) return 'local';
    if (!activeWorkspaceDoc) return 'owner';
    const email = normalizeEmail(currentUser.email);
    if (
      activeWorkspaceDoc.ownerUid === currentUser.uid ||
      normalizeEmail(activeWorkspaceDoc.ownerEmail) === email
    ) {
      return 'owner';
    }
    if (normalizeEmailList(activeWorkspaceDoc.writers).includes(email)) {
      return 'writer';
    }
    if (normalizeEmailList(activeWorkspaceDoc.readers).includes(email)) {
      return 'reader';
    }
    return 'reader';
  }

  function isEffectivelyReadOnly() {
    return getActualRole() === 'reader' || previewReadOnly;
  }

  function canManagePermissions() {
    if (previewReadOnly) return false;
    const role = getActualRole();
    return role === 'owner' || role === 'local';
  }

  function setSyncStatus(text, tone = 'neutral') {
    if (!syncStatusEl) return;
    syncStatusEl.textContent = text;
    syncStatusEl.className = `sync-status-pill sync-${tone}`;
  }

  /* ---------------- 全面唯讀鎖定（Store + DOM） ---------------- */
  function applyReadOnlyUI() {
    const actualRole = getActualRole();
    const effectiveRO = isEffectivelyReadOnly();

    store.setReadOnly(effectiveRO);
    document.body.classList.toggle('is-readonly', effectiveRO);

    // 1. 頂部權限徽章
    if (roleBadgeEl) {
      if (effectiveRO) {
        roleBadgeEl.textContent =
          actualRole === 'reader' ? '唯讀模式（僅可檢視）' : '唯讀預覽中（僅可檢視）';
        roleBadgeEl.className = 'role-badge role-readonly';
      } else if (actualRole === 'owner') {
        roleBadgeEl.textContent = '擁有者（可讀寫）';
        roleBadgeEl.className = 'role-badge role-owner';
      } else if (actualRole === 'writer') {
        roleBadgeEl.textContent = '授權協作者（可讀寫）';
        roleBadgeEl.className = 'role-badge role-writer';
      } else {
        roleBadgeEl.textContent = '本機模式（可讀寫）';
        roleBadgeEl.className = 'role-badge role-local';
      }
    }

    // 2. 全站頂部唯讀警示橫幅
    if (readonlyBannerEl && readonlyBannerTextEl) {
      if (effectiveRO) {
        readonlyBannerEl.classList.remove('hidden');
        if (actualRole === 'reader') {
          readonlyBannerTextEl.textContent =
            '唯讀模式（僅可檢視）— 目前登入帳號僅具唯讀權限，所有新增、編輯與刪除操作皆已鎖定。';
          btnExitPreviewBanner?.classList.add('hidden');
        } else {
          readonlyBannerTextEl.textContent =
            '唯讀模式（僅可檢視）— 您已開啟「唯讀視角預覽」，所有新增、編輯與刪除操作暫時鎖定以利測試與截圖。';
          btnExitPreviewBanner?.classList.remove('hidden');
        }
      } else {
        readonlyBannerEl.classList.add('hidden');
      }
    }

    // 3. 唯讀預覽開關同步
    if (previewToggleEl) {
      previewToggleEl.checked = previewReadOnly;
      previewToggleEl.disabled = actualRole === 'reader';
    }
    if (previewStatusTextEl) {
      if (actualRole === 'reader') {
        previewStatusTextEl.textContent = '目前帳號本身為唯讀權限（系統已自動鎖定寫入）';
      } else if (previewReadOnly) {
        previewStatusTextEl.textContent = '已開啟唯讀預覽：全站新增／編輯／刪除按鈕皆已鎖定';
      } else {
        previewStatusTextEl.textContent = '目前為正常可讀寫視角；開啟後可即時預覽唯讀訪客畫面';
      }
    }

    // 4. 逐一鎖定／解鎖所有寫入控制項（保留原本已自然 disabled 的按鈕如「已繳清」）
    const selector = WRITE_CONTROL_SELECTORS.join(', ');
    document.querySelectorAll(selector).forEach((el) => {
      if (effectiveRO) {
        if (!el.disabled) {
          el.disabled = true;
          el.dataset.roLocked = 'true';
        }
      } else if (el.dataset.roLocked === 'true') {
        el.disabled = false;
        delete el.dataset.roLocked;
      }
    });
  }

  /* ---------------- 渲染 Auth / Workspace / RBAC 面板 ---------------- */
  function renderAuthSection() {
    if (configNoticeEl) {
      configNoticeEl.classList.toggle('hidden', firebaseReady);
    }

    if (!firebaseReady) {
      authStatusTextEl.textContent = '尚未填入 Firebase 專案設定（目前以本機模式運行）';
      authUserDetailEl.textContent =
        '請先於 js/firebase-config.js 填入您的 Firebase Web App 設定；未連線前仍可在本機測試 RBAC 授權名單與「唯讀視角預覽」。';
      btnGoogleSignIn.disabled = false;
      btnGoogleSignIn.classList.remove('hidden');
      btnGoogleSignOut.classList.add('hidden');
      if (topbarAuthBtn) {
        topbarAuthBtn.textContent = '雲端登入設定';
      }
      return;
    }

    if (currentUser) {
      const email = normalizeEmail(currentUser.email);
      authStatusTextEl.textContent = `已登入：${currentUser.displayName || email}`;
      authUserDetailEl.textContent = `Google 帳號：${email}｜Firestore 集合：${FIRESTORE_COLLECTION}`;
      btnGoogleSignIn.classList.add('hidden');
      btnGoogleSignOut.classList.remove('hidden');
      if (topbarAuthBtn) {
        topbarAuthBtn.textContent = `${email}`;
      }
    } else {
      authStatusTextEl.textContent = '尚未登入 Google 帳號';
      authUserDetailEl.textContent = `登入後將同步至 Firestore 集合「${FIRESTORE_COLLECTION}」，並套用可讀／可寫 RBAC 權限控管。`;
      btnGoogleSignIn.classList.remove('hidden');
      btnGoogleSignOut.classList.add('hidden');
      if (topbarAuthBtn) {
        topbarAuthBtn.textContent = 'Google 登入';
      }
    }
  }

  function renderWorkspaceSection() {
    const signedIn = Boolean(currentUser && fb);
    workspaceSelectEl.disabled = !signedIn || accessibleWorkspaces.length === 0;
    btnCreateWorkspace.disabled = !signedIn;
    btnSyncNow.disabled = !signedIn || !activeWorkspaceId || isEffectivelyReadOnly();
    btnCopyShareLink.disabled = !signedIn || !activeWorkspaceId;

    if (!signedIn) {
      workspaceSelectEl.innerHTML = '<option value="">（登入 Google 後顯示可存取之雲端空間）</option>';
      workspaceMetaEl.textContent = `目標集合：${FIRESTORE_COLLECTION}｜本機模式資料儲存在瀏覽器 localStorage`;
      setSyncStatus('本機模式', 'neutral');
      return;
    }

    if (accessibleWorkspaces.length === 0) {
      workspaceSelectEl.innerHTML = '<option value="">尚未加入或建立任何財務空間</option>';
      if (lastSyncError) {
        workspaceMetaEl.textContent = `連線錯誤：${lastSyncError}（請確認 Firebase Console 已發布最新 firestore.rules 後按 F5 重整）`;
        setSyncStatus('連線失敗（請檢查 Rules）', 'error');
      } else {
        workspaceMetaEl.textContent = '請點擊「建立／覆蓋我的空間」上傳目前資料，或請擁有者將您的 Email 加入授權名單。';
        setSyncStatus('尚未連結空間', 'warning');
      }
      return;
    }

    const roleTextMap = {
      owner: '擁有者',
      writer: '可寫',
      reader: '唯讀',
    };

    workspaceSelectEl.innerHTML = accessibleWorkspaces
      .map((ws) => {
        const label = `${ws.name || '個人財務空間'}（${roleTextMap[ws.role] || ws.role}｜${ws.ownerEmail}）`;
        const selected = ws.id === activeWorkspaceId ? 'selected' : '';
        return `<option value="${escapeHtml(ws.id)}" ${selected}>${escapeHtml(label)}</option>`;
      })
      .join('');

    if (activeWorkspaceDoc) {
      const updatedStr = activeWorkspaceDoc.updatedAt
        ? new Date(activeWorkspaceDoc.updatedAt).toLocaleString('zh-TW')
        : '尚未同步';
      workspaceMetaEl.textContent = `空間 ID：${activeWorkspaceId}｜擁有者：${activeWorkspaceDoc.ownerEmail}｜最後更新：${updatedStr}`;
    }
  }

  function renderRbacPanel() {
    const perms = activeWorkspaceDoc
      ? {
          writers: normalizeEmailList(activeWorkspaceDoc.writers),
          readers: normalizeEmailList(activeWorkspaceDoc.readers),
        }
      : store.getState().permissions;

    const ownerEmailDisplay = activeWorkspaceDoc?.ownerEmail
      ? activeWorkspaceDoc.ownerEmail
      : currentUser
        ? normalizeEmail(currentUser.email)
        : '（登入後自動綁定目前 Google 帳號為擁有者）';

    if (rbacOwnerRowEl) {
      rbacOwnerRowEl.textContent = ownerEmailDisplay;
    }

    const canEdit = canManagePermissions();
    if (rbacNoticeEl) {
      if (previewReadOnly) {
        rbacNoticeEl.textContent = '目前為「唯讀視角預覽」狀態，退出預覽後即可調整權限名單。';
        rbacNoticeEl.classList.remove('hidden');
      } else if (currentUser && getActualRole() !== 'owner') {
        rbacNoticeEl.textContent = '僅財務空間擁有者可新增、切換或移除授權成員（Firestore 安全規則同步保護）。';
        rbacNoticeEl.classList.remove('hidden');
      } else {
        rbacNoticeEl.classList.add('hidden');
      }
    }

    if (rbacForm) {
      rbacForm.querySelectorAll('input, select, button').forEach((el) => {
        el.disabled = !canEdit;
      });
    }

    const members = [
      ...perms.writers.map((email) => ({ email, role: 'writer' })),
      ...perms.readers.map((email) => ({ email, role: 'reader' })),
    ].sort((a, b) => {
      if (a.email === DEFAULT_AUTHORIZED_EMAIL) return -1;
      if (b.email === DEFAULT_AUTHORIZED_EMAIL) return 1;
      return a.email.localeCompare(b.email);
    });

    if (members.length === 0) {
      rbacTbodyEl.innerHTML = `
        <tr>
          <td colspan="3" class="empty-cell">目前無其他授權成員，請從上方輸入 Email 新增。</td>
        </tr>
      `;
      return;
    }

    rbacTbodyEl.innerHTML = members
      .map((m) => {
        const isWriter = m.role === 'writer';
        const isDefaultAcc = m.email === DEFAULT_AUTHORIZED_EMAIL;
        const defaultTag = isDefaultAcc ? '<span class="tab-pill pill-default-acc">預設授權</span>' : '';
        const roleBadge = isWriter
          ? '<span class="role-pill pill-writer">可讀寫（writer）</span>'
          : '<span class="role-pill pill-reader">唯讀（reader）</span>';

        return `
          <tr>
            <td>
              <span class="member-email">${escapeHtml(m.email)}</span>
              ${defaultTag}
            </td>
            <td>${roleBadge}</td>
            <td class="text-right">
              <div class="row-actions">
                <button
                  type="button"
                  class="btn-icon"
                  data-rbac-action="toggle"
                  data-email="${escapeHtml(m.email)}"
                  data-next-role="${isWriter ? 'reader' : 'writer'}"
                  ${canEdit ? '' : 'disabled'}
                >
                  ${isWriter ? '改為唯讀' : '改為可寫'}
                </button>
                <button
                  type="button"
                  class="btn-icon btn-icon-danger"
                  data-rbac-action="remove"
                  data-email="${escapeHtml(m.email)}"
                  ${canEdit ? '' : 'disabled'}
                >
                  移除
                </button>
              </div>
            </td>
          </tr>
        `;
      })
      .join('');
  }

  function renderAllCloudUI() {
    renderAuthSection();
    renderWorkspaceSection();
    renderRbacPanel();
    applyReadOnlyUI();
  }

  /* ---------------- Firestore 同步與權限寫入 ---------------- */
  async function persistPermissionsToCloud(nextPerms) {
    if (!fb || !currentUser || !activeWorkspaceId || getActualRole() !== 'owner') {
      return;
    }
    try {
      setSyncStatus('更新權限中...', 'syncing');
      const docRef = fb.doc(fb.db, FIRESTORE_COLLECTION, activeWorkspaceId);
      const nowIso = new Date().toISOString();
      await fb.updateDoc(docRef, {
        writers: normalizeEmailList(nextPerms.writers),
        readers: normalizeEmailList(nextPerms.readers),
        updatedAt: nowIso,
        updatedBy: normalizeEmail(currentUser.email),
      });
      setSyncStatus(`權限已同步（${new Date().toLocaleTimeString('zh-TW')}）`, 'synced');
    } catch (err) {
      console.error('更新 Firestore 權限失敗：', err);
      setSyncStatus('權限同步失敗', 'error');
      showToast(`雲端權限更新失敗：${err.message || '請確認 Firestore 規則設定'}`, 'warning');
    }
  }

  async function pushDataToCloud({ manual = false } = {}) {
    if (!fb || !currentUser || !activeWorkspaceId) return;
    if (isEffectivelyReadOnly()) {
      if (manual) showToast('唯讀模式無法寫入雲端', 'warning');
      return;
    }
    if (isSyncing) return;

    isSyncing = true;
    setSyncStatus('同步中...', 'syncing');
    try {
      const docRef = fb.doc(fb.db, FIRESTORE_COLLECTION, activeWorkspaceId);
      const nowIso = new Date().toISOString();
      await fb.updateDoc(docRef, {
        data: store.getCloudDataSnapshot(),
        updatedAt: nowIso,
        updatedBy: normalizeEmail(currentUser.email),
      });
      setSyncStatus(`已同步至雲端（${new Date().toLocaleTimeString('zh-TW')}）`, 'synced');
      if (manual) {
        showToast('已立即同步目前財務資料至雲端', 'success');
      }
    } catch (err) {
      console.error('Firestore 寫入失敗：', err);
      setSyncStatus('雲端同步失敗（權限或網路錯誤）', 'error');
      showToast(
        err?.code === 'permission-denied'
          ? '雲端拒絕寫入：您的帳號目前無寫入權限（Firestore Rules 保護）'
          : `雲端同步失敗：${err.message || '請稍後再試'}`,
        'warning'
      );
    } finally {
      isSyncing = false;
    }
  }

  function scheduleCloudSync() {
    if (!fb || !currentUser || !activeWorkspaceId || isEffectivelyReadOnly()) return;
    window.clearTimeout(syncTimer);
    setSyncStatus('準備同步...', 'syncing');
    syncTimer = window.setTimeout(() => {
      pushDataToCloud({ manual: false });
    }, 650);
  }

  function detachWorkspaceListener() {
    if (typeof unsubscribeSnapshot === 'function') {
      unsubscribeSnapshot();
      unsubscribeSnapshot = null;
    }
    window.clearTimeout(syncTimer);
    activeWorkspaceId = null;
    activeWorkspaceDoc = null;
  }

  function attachWorkspace(workspaceId) {
    if (!fb || !currentUser || !workspaceId) return;
    detachWorkspaceListener();
    activeWorkspaceId = workspaceId;
    setSyncStatus('連線空間中...', 'syncing');

    const docRef = fb.doc(fb.db, FIRESTORE_COLLECTION, workspaceId);
    unsubscribeSnapshot = fb.onSnapshot(
      docRef,
      (snap) => {
        if (!snap.exists()) {
          showToast('找不到指定的雲端財務空間', 'warning');
          detachWorkspaceListener();
          renderAllCloudUI();
          return;
        }
        const docData = snap.data();
        activeWorkspaceDoc = { id: snap.id, ...docData };
        lastSyncError = '';

        // 同步更新清單中該空間的權限與角色
        const email = normalizeEmail(currentUser.email);
        const role =
          docData.ownerUid === currentUser.uid || normalizeEmail(docData.ownerEmail) === email
            ? 'owner'
            : normalizeEmailList(docData.writers).includes(email)
              ? 'writer'
              : 'reader';

        const idx = accessibleWorkspaces.findIndex((w) => w.id === snap.id);
        const summary = {
          id: snap.id,
          name: docData.name || '個人財務空間',
          ownerUid: docData.ownerUid,
          ownerEmail: normalizeEmail(docData.ownerEmail),
          writers: normalizeEmailList(docData.writers),
          readers: normalizeEmailList(docData.readers),
          role,
        };
        if (idx >= 0) {
          accessibleWorkspaces[idx] = summary;
        } else {
          accessibleWorkspaces.unshift(summary);
        }

        // 若登入帳號本身就是唯讀，清除預覽開關以免狀態混淆
        if (role === 'reader') {
          previewReadOnly = false;
        }

        store.hydrateFromCloud(docData.data || {}, {
          writers: summary.writers,
          readers: summary.readers,
        });

        if (typeof onWorkspaceHydrated === 'function') {
          onWorkspaceHydrated();
        }

        setSyncStatus(
          role === 'reader'
            ? '已連線（唯讀即時檢視）'
            : `已連線同步（${new Date().toLocaleTimeString('zh-TW')}）`,
          role === 'reader' ? 'warning' : 'synced'
        );
        renderAllCloudUI();
      },
      (err) => {
        console.error('監聽 Firestore 空間失敗：', err);
        lastSyncError =
          err?.code === 'permission-denied'
            ? 'Firestore 拒絕讀取（permission-denied）'
            : err?.message || '監聽空間失敗';
        setSyncStatus('連線失敗或無權存取', 'error');
        showToast(
          err?.code === 'permission-denied'
            ? '您沒有此財務空間的存取權限，請確認 Firestore Rules 已發布'
            : `雲端監聽失敗：${err.message}`,
          'warning'
        );
        detachWorkspaceListener();
        renderAllCloudUI();
      }
    );
  }

  async function createPersonalWorkspace() {
    if (!fb || !currentUser) return null;
    const ownerEmail = normalizeEmail(currentUser.email);
    const wsId = `ws_${currentUser.uid}`;
    const docRef = fb.doc(fb.db, FIRESTORE_COLLECTION, wsId);

    const localPerms = store.getState().permissions;
    const writers = normalizeEmailList(localPerms.writers).filter((e) => e !== ownerEmail);
    let readers = normalizeEmailList(localPerms.readers).filter(
      (e) => e !== ownerEmail && !writers.includes(e)
    );
    // 確保預設授權帳號 willy117@gmail.com 存在（除非擁有者本人即該帳號或已在 writers）
    if (
      DEFAULT_AUTHORIZED_EMAIL !== ownerEmail &&
      !writers.includes(DEFAULT_AUTHORIZED_EMAIL) &&
      !readers.includes(DEFAULT_AUTHORIZED_EMAIL)
    ) {
      readers = [DEFAULT_AUTHORIZED_EMAIL, ...readers];
    }

    const payload = {
      name: `${currentUser.displayName || ownerEmail.split('@')[0]} 的財務空間`,
      ownerUid: currentUser.uid,
      ownerEmail,
      writers,
      readers,
      data: store.getCloudDataSnapshot(),
      updatedAt: new Date().toISOString(),
      updatedBy: ownerEmail,
    };

    await fb.setDoc(docRef, payload);
    return wsId;
  }

  async function loadAccessibleWorkspaces() {
    if (!fb || !currentUser) return;
    const email = normalizeEmail(currentUser.email);
    const colRef = fb.collection(fb.db, FIRESTORE_COLLECTION);
    lastSyncError = '';
    setSyncStatus('載入雲端空間清單...', 'syncing');

    try {
      // 同時相容 ownerUid 與 ownerEmail 兩種 Firestore Rules，單一查詢被拒不影響其餘合法查詢
      const querySpecs = [
        { role: 'owner', promise: fb.getDocs(fb.query(colRef, fb.where('ownerUid', '==', currentUser.uid))) },
        { role: 'owner', promise: fb.getDocs(fb.query(colRef, fb.where('ownerEmail', '==', email))) },
        { role: 'writer', promise: fb.getDocs(fb.query(colRef, fb.where('writers', 'array-contains', email))) },
        { role: 'reader', promise: fb.getDocs(fb.query(colRef, fb.where('readers', 'array-contains', email))) },
      ];

      const settled = await Promise.allSettled(querySpecs.map((q) => q.promise));
      const merged = new Map();
      let successCount = 0;
      let firstError = null;

      const upsert = (docSnap, role) => {
        const d = docSnap.data();
        if (!d) return;
        const existing = merged.get(docSnap.id);
        const priority = { owner: 3, writer: 2, reader: 1 };
        if (!existing || priority[role] > priority[existing.role]) {
          merged.set(docSnap.id, {
            id: docSnap.id,
            name: d.name || '個人財務空間',
            ownerUid: d.ownerUid,
            ownerEmail: normalizeEmail(d.ownerEmail),
            writers: normalizeEmailList(d.writers),
            readers: normalizeEmailList(d.readers),
            role,
          });
        }
      };

      settled.forEach((res, idx) => {
        if (res.status === 'fulfilled') {
          successCount += 1;
          res.value.forEach((snap) => upsert(snap, querySpecs[idx].role));
        } else if (!firstError) {
          firstError = res.reason;
        }
      });

      // 若集合查詢全部被規則拒絕，再嘗試直接讀取個人固定文件 ws_{uid}
      if (successCount === 0) {
        try {
          const directSnap = await fb.getDoc(fb.doc(fb.db, FIRESTORE_COLLECTION, `ws_${currentUser.uid}`));
          if (directSnap.exists()) {
            upsert(directSnap, 'owner');
            successCount += 1;
          }
        } catch (directErr) {
          if (!firstError) firstError = directErr;
        }
      }

      if (successCount === 0 && firstError) {
        throw firstError;
      }

      accessibleWorkspaces = Array.from(merged.values());

      // 檢查網址是否指定特定空間 ?workspace=...
      const urlWsId = new URLSearchParams(window.location.search).get('workspace');
      if (urlWsId && accessibleWorkspaces.some((w) => w.id === urlWsId)) {
        attachWorkspace(urlWsId);
        return;
      }

      if (accessibleWorkspaces.length > 0) {
        // 優先選擇自己的空間；若為受邀訪客（例如 willy117@gmail.com）則自動開啟被授權空間
        const preferred =
          accessibleWorkspaces.find((w) => w.role === 'owner') || accessibleWorkspaces[0];
        attachWorkspace(preferred.id);
      } else {
        // 首次登入且無任何受邀空間 -> 自動建立個人雲端財務空間並上傳目前資料
        const newId = await createPersonalWorkspace();
        if (newId) {
          showToast('已自動建立您的雲端財務空間並同步目前資料', 'success');
          attachWorkspace(newId);
        }
      }
    } catch (err) {
      console.error('查詢雲端空間失敗：', err);
      lastSyncError =
        err?.code === 'permission-denied'
          ? 'Missing or insufficient permissions（Firestore 安全規則拒絕存取）'
          : err?.message || '查詢失敗';
      showToast(`查詢雲端財務空間失敗：${lastSyncError}`, 'warning');
      renderAllCloudUI();
    }
  }

  /* ---------------- 載入 Firebase Modular SDK ---------------- */
  async function initFirebaseSdk() {
    if (!firebaseReady) {
      renderAllCloudUI();
      return;
    }

    try {
      const [appMod, authMod, fsMod] = await Promise.all([
        import(`${FIREBASE_CDN_BASE}/firebase-app.js`),
        import(`${FIREBASE_CDN_BASE}/firebase-auth.js`),
        import(`${FIREBASE_CDN_BASE}/firebase-firestore.js`),
      ]);

      const app = appMod.initializeApp(FIREBASE_CONFIG);
      const auth = authMod.getAuth(app);
      const db = fsMod.getFirestore(app);
      const googleProvider = new authMod.GoogleAuthProvider();
      googleProvider.setCustomParameters({ prompt: 'select_account' });

      fb = {
        app,
        auth,
        db,
        googleProvider,
        signInWithPopup: authMod.signInWithPopup,
        signOut: authMod.signOut,
        onAuthStateChanged: authMod.onAuthStateChanged,
        collection: fsMod.collection,
        doc: fsMod.doc,
        getDoc: fsMod.getDoc,
        getDocs: fsMod.getDocs,
        setDoc: fsMod.setDoc,
        updateDoc: fsMod.updateDoc,
        onSnapshot: fsMod.onSnapshot,
        query: fsMod.query,
        where: fsMod.where,
      };

      fb.onAuthStateChanged(auth, async (user) => {
        currentUser = user || null;
        accessibleWorkspaces = [];
        detachWorkspaceListener();

        if (currentUser) {
          renderAllCloudUI();
          await loadAccessibleWorkspaces();
        } else {
          renderAllCloudUI();
        }
      });
    } catch (err) {
      console.error('載入 Firebase SDK 失敗：', err);
      setSyncStatus('無法載入 Firebase SDK', 'error');
      showToast('載入 Firebase SDK 失敗，目前維持本機離線運作', 'warning');
      renderAllCloudUI();
    }
  }

  /* ---------------- 事件綁定 ---------------- */
  async function triggerGoogleSignIn() {
    if (!firebaseReady) {
      showToast('請先於 js/firebase-config.js 填入您的 Firebase 專案設定值', 'warning');
      document.querySelector('.nav-tab[data-tab="cloud"]')?.click();
      return;
    }
    if (!fb) {
      showToast('Firebase 初始化中，請稍候再試', 'warning');
      return;
    }

    try {
      await fb.signInWithPopup(fb.auth, fb.googleProvider);
      showToast('Google 登入成功', 'success');
    } catch (err) {
      if (err?.code === 'auth/popup-closed-by-user') return;
      console.error('Google 登入失敗：', err);
      showToast(`Google 登入失敗：${err.message || err.code}`, 'warning');
    }
  }

  btnGoogleSignIn?.addEventListener('click', triggerGoogleSignIn);

  topbarAuthBtn?.addEventListener('click', () => {
    if (currentUser || !firebaseReady) {
      document.querySelector('.nav-tab[data-tab="cloud"]')?.click();
    } else {
      triggerGoogleSignIn();
    }
  });

  btnGoogleSignOut?.addEventListener('click', async () => {
    if (!fb) return;
    detachWorkspaceListener();
    previewReadOnly = false;
    await fb.signOut(fb.auth);
    showToast('已登出 Google 帳號，切換回本機模式', 'info');
    renderAllCloudUI();
  });

  workspaceSelectEl?.addEventListener('change', () => {
    const selectedId = workspaceSelectEl.value;
    if (selectedId && selectedId !== activeWorkspaceId) {
      previewReadOnly = false;
      attachWorkspace(selectedId);
    }
  });

  btnCreateWorkspace?.addEventListener('click', async () => {
    if (!fb || !currentUser) return;
    try {
      lastSyncError = '';
      setSyncStatus('建立雲端空間中...', 'syncing');
      const wsId = await createPersonalWorkspace();
      if (wsId) {
        showToast('已建立／更新您的個人雲端空間，正在連線同步', 'success');
        attachWorkspace(wsId);
      }
    } catch (err) {
      console.error('建立空間失敗：', err);
      lastSyncError =
        err?.code === 'permission-denied'
          ? 'Missing or insufficient permissions（請先至 Firebase Console 發布最新 firestore.rules）'
          : err?.message || '建立失敗';
      showToast(`建立空間失敗：${lastSyncError}`, 'warning');
      renderAllCloudUI();
    }
  });

  btnSyncNow?.addEventListener('click', () => {
    pushDataToCloud({ manual: true });
  });

  btnCopyShareLink?.addEventListener('click', async () => {
    if (!activeWorkspaceId) return;
    const url = new URL(window.location.href);
    url.searchParams.set('workspace', activeWorkspaceId);
    try {
      await navigator.clipboard.writeText(url.toString());
      showToast('已複製此財務空間的分享連結', 'success');
    } catch {
      showToast(`分享網址：${url.toString()}`, 'info');
    }
  });

  // 唯讀視角預覽開關（方便擁有者或本機使用者測試唯讀介面與截圖）
  previewToggleEl?.addEventListener('change', () => {
    if (getActualRole() === 'reader') {
      previewToggleEl.checked = false;
      return;
    }
    previewReadOnly = Boolean(previewToggleEl.checked);
    renderAllCloudUI();
    showToast(
      previewReadOnly
        ? '已開啟「唯讀視角預覽」，全站新增／編輯／刪除操作已鎖定'
        : '已關閉唯讀視角預覽，恢復可讀寫操作',
      previewReadOnly ? 'warning' : 'success'
    );
  });

  btnExitPreviewBanner?.addEventListener('click', () => {
    previewReadOnly = false;
    renderAllCloudUI();
    showToast('已退出唯讀視角預覽', 'success');
  });

  // RBAC 權限管理面板事件
  rbacForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!canManagePermissions()) {
      showToast('僅擁有者可管理授權名單', 'warning');
      return;
    }

    const email = rbacEmailInput.value;
    const role = rbacRoleSelect.value;
    const ownerEmail = activeWorkspaceDoc?.ownerEmail || currentUser?.email || '';

    try {
      showRbacError('');
      const nextPerms = store.upsertMemberRole(email, role, { ownerEmail });
      rbacEmailInput.value = '';
      renderRbacPanel();
      await persistPermissionsToCloud(nextPerms);
      showToast(
        `已將 ${normalizeEmail(email)} 設為「${role === 'writer' ? '可讀寫' : '唯讀'}」`,
        'success'
      );
    } catch (err) {
      showRbacError(err.message);
    }
  });

  rbacTbodyEl?.addEventListener('click', async (event) => {
    const btn = event.target.closest('button[data-rbac-action]');
    if (!btn || !canManagePermissions()) return;

    const action = btn.dataset.rbacAction;
    const email = btn.dataset.email;
    const ownerEmail = activeWorkspaceDoc?.ownerEmail || currentUser?.email || '';

    try {
      if (action === 'toggle') {
        const nextRole = btn.dataset.nextRole;
        const nextPerms = store.upsertMemberRole(email, nextRole, { ownerEmail });
        renderRbacPanel();
        await persistPermissionsToCloud(nextPerms);
        showToast(
          `已切換 ${email} 權限為「${nextRole === 'writer' ? '可讀寫（writer）' : '唯讀（reader）'}」`,
          'success'
        );
      } else if (action === 'remove') {
        if (!window.confirm(`確定要移除「${email}」的存取權限嗎？`)) return;
        const nextPerms = store.removeMember(email);
        renderRbacPanel();
        await persistPermissionsToCloud(nextPerms);
        showToast(`已移除 ${email} 的存取權限`, 'warning');
      }
    } catch (err) {
      showToast(err.message || '權限變更失敗', 'warning');
    }
  });

  // 監聽 store 變更：
  // 1. 任何動態渲染後重新確認唯讀 DOM 鎖定狀態
  // 2. 本機資料變動時自動 debounce 同步至 Firestore
  store.setBlockedWriteHandler(() => {
    showToast('目前為唯讀模式（僅可檢視），無法執行新增、編輯或刪除操作', 'warning');
  });

  store.subscribe(() => {
    renderRbacPanel();
    applyReadOnlyUI();
  });

  store.onLocalMutation(() => {
    scheduleCloudSync();
  });

  // 啟動初始化
  renderAllCloudUI();
  initFirebaseSdk();

  return {
    applyReadOnlyUI,
    isReadOnly: isEffectivelyReadOnly,
  };
}
