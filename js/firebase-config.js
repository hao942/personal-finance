// Firebase 設定檔（獨立於主程式，與旅遊分帳系統共用專案但獨立使用 finance_workspaces 集合）
// 請將下方佔位字串替換為您的 Firebase Console → 專案設定 → 網路應用程式（Web App）公開設定值
// 注意：不可在此寫入任何私密伺服器金鑰或密碼

export const FIRESTORE_COLLECTION = 'finance_workspaces';

export const DEFAULT_AUTHORIZED_EMAIL = 'willy117@gmail.com';

export const FIREBASE_CONFIG = {
  apiKey: 'YOUR_FIREBASE_API_KEY',
  authDomain: 'YOUR_PROJECT_ID.firebaseapp.com',
  projectId: 'YOUR_PROJECT_ID',
  storageBucket: 'YOUR_PROJECT_ID.firebasestorage.app',
  messagingSenderId: 'YOUR_MESSAGING_SENDER_ID',
  appId: 'YOUR_FIREBASE_APP_ID',
};

export function isFirebaseConfigured() {
  const { apiKey, authDomain, projectId, appId } = FIREBASE_CONFIG;
  const required = [apiKey, authDomain, projectId, appId];
  return required.every(
    (val) =>
      typeof val === 'string' &&
      val.trim().length > 0 &&
      !val.includes('YOUR_')
  );
}
