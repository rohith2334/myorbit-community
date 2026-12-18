import { getApp, getApps, initializeApp } from 'firebase/app';
import { ownerPolicy } from './owner';
import { getAuth } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

const requiredFirebaseSettings = {
  VITE_FIREBASE_API_KEY: import.meta.env.VITE_FIREBASE_API_KEY,
  VITE_FIREBASE_AUTH_DOMAIN: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  VITE_FIREBASE_PROJECT_ID: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  VITE_FIREBASE_MESSAGING_SENDER_ID:
    import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  VITE_FIREBASE_APP_ID: import.meta.env.VITE_FIREBASE_APP_ID,
};

const missingSettings = Object.entries(requiredFirebaseSettings)
  .filter(([, value]) => !value)
  .map(([key]) => key);

export const firebaseConfigError =
  missingSettings.length > 0
    ? `Firebase setup is incomplete. Add these values to your local .env file: ${missingSettings.join(', ')}.`
    : null;

export const owner = ownerPolicy(
  import.meta.env.VITE_FIREBASE_OWNER_EMAIL,
  import.meta.env.VITE_FIREBASE_OWNER_UID,
);

const firebaseConfig = {
  apiKey: requiredFirebaseSettings.VITE_FIREBASE_API_KEY,
  authDomain: requiredFirebaseSettings.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: requiredFirebaseSettings.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: requiredFirebaseSettings.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: requiredFirebaseSettings.VITE_FIREBASE_APP_ID,
};

export const firebaseApp = firebaseConfigError
  ? null
  : getApps().length
    ? getApp()
    : initializeApp(firebaseConfig);

export const auth = firebaseApp ? getAuth(firebaseApp) : null;
export const db = firebaseApp ? getFirestore(firebaseApp) : null;
