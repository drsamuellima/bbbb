import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import { getDatabase, type Database } from 'firebase/database';

/**
 * Firebase Realtime Database Configuration
 *
 * Replace the placeholder values below OR define VITE_FIREBASE_* variables
 * in your `.env` / environment settings to connect directly to your Firebase project.
 *
 * Recommended Realtime Database paths:
 * - /presence/{uid}            -> online state, Available/DND status, talking indicator
 * - /codes/{walkieCode}        -> lookup table mapping 6-char friend code -> uid
 * - /friends/{uid}/{friendUid} -> bidirectional friend graph
 * - /signals/{toUid}/{id}      -> WebRTC SDP offers, answers, and ICE candidates
 * - /voiceClips/{toUid}/{id}   -> instant PTT audio clip fallback for strict NATs
 */
export const FIREBASE_CONFIG = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'YOUR_FIREBASE_API_KEY',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'YOUR_PROJECT_ID.firebaseapp.com',
  databaseURL:
    import.meta.env.VITE_FIREBASE_DATABASE_URL ||
    'https://YOUR_PROJECT_ID-default-rtdb.firebaseio.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'YOUR_PROJECT_ID',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'YOUR_PROJECT_ID.firebasestorage.app',
  messagingSenderId:
    import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || 'YOUR_MESSAGING_SENDER_ID',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || 'YOUR_FIREBASE_APP_ID',
} as const;

export const FIREBASE_ENV_KEYS = [
  'VITE_FIREBASE_API_KEY',
  'VITE_FIREBASE_AUTH_DOMAIN',
  'VITE_FIREBASE_DATABASE_URL',
  'VITE_FIREBASE_PROJECT_ID',
  'VITE_FIREBASE_STORAGE_BUCKET',
  'VITE_FIREBASE_MESSAGING_SENDER_ID',
  'VITE_FIREBASE_APP_ID',
] as const;

export function isFirebaseConfigured(): boolean {
  const { apiKey, databaseURL, projectId, appId } = FIREBASE_CONFIG;
  return (
    Boolean(apiKey && !apiKey.startsWith('YOUR_')) &&
    Boolean(databaseURL && !databaseURL.includes('YOUR_PROJECT_ID') && databaseURL.startsWith('https://')) &&
    Boolean(projectId && !projectId.startsWith('YOUR_')) &&
    Boolean(appId && !appId.startsWith('YOUR_'))
  );
}

let cachedApp: FirebaseApp | null = null;
let cachedDb: Database | null = null;

export function getFirebaseDb(): Database | null {
  if (!isFirebaseConfigured()) {
    return null;
  }
  if (!cachedApp) {
    cachedApp = getApps().length > 0 ? getApp() : initializeApp(FIREBASE_CONFIG);
  }
  if (!cachedDb) {
    cachedDb = getDatabase(cachedApp, FIREBASE_CONFIG.databaseURL);
  }
  return cachedDb;
}
