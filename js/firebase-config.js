// Firebase 設定檔（與旅遊分帳系統共用 Firebase 專案，但獨立使用 finance_workspaces 集合）
// 此處僅包含 Firebase Web App 前端公開識別設定，安全邊界由 Firestore Security Rules 與授權網域控管

export const FIRESTORE_COLLECTION = 'finance_workspaces';

export const DEFAULT_AUTHORIZED_EMAIL = 'willy117@gmail.com';

export const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyBtMDKLe8YaJtC-LPXduiLsJeR9u72LAaI',
  authDomain: 'project-5884590347146800734.firebaseapp.com',
  projectId: 'project-5884590347146800734',
  storageBucket: 'project-5884590347146800734.firebasestorage.app',
  messagingSenderId: '302583277601',
  appId: '1:302583277601:web:1b5b4cc180188d1c61db60',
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
