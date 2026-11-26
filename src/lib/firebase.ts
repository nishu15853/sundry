import { initializeApp, getApps, getApp, FirebaseApp } from 'firebase/app';
import { getDatabase, Database } from 'firebase/database';
import {
  getAuth,
  Auth,
  signInAnonymously,
  onAuthStateChanged,
  browserLocalPersistence,
  setPersistence,
  User,
  Unsubscribe,
} from 'firebase/auth';
import { getMessaging, isSupported, Messaging } from 'firebase/messaging';

const DEFAULT_DATABASE_URL =
  'https://smart-clothesline-a3c1b-default-rtdb.asia-southeast1.firebasedatabase.app';
const DEFAULT_PROJECT_ID = 'smart-clothesline-a3c1b';

const env: Record<string, string | undefined> =
  typeof import.meta !== 'undefined' && import.meta.env
    ? (import.meta.env as Record<string, string | undefined>)
    : typeof process !== 'undefined' && process.env
    ? process.env
    : {};

const databaseURL = env.VITE_FIREBASE_DATABASE_URL || DEFAULT_DATABASE_URL;
const projectId = env.VITE_FIREBASE_PROJECT_ID || DEFAULT_PROJECT_ID;
const apiKey = env.VITE_FIREBASE_API_KEY || '';
const authDomain = env.VITE_FIREBASE_AUTH_DOMAIN || `${projectId}.firebaseapp.com`;
const storageBucket = env.VITE_FIREBASE_STORAGE_BUCKET || `${projectId}.appspot.com`;
const messagingSenderId = env.VITE_FIREBASE_MESSAGING_SENDER_ID || '';
const appId = env.VITE_FIREBASE_APP_ID || '';

const firebaseConfig = {
  apiKey: apiKey || undefined,
  authDomain,
  databaseURL,
  projectId,
  storageBucket,
  messagingSenderId: messagingSenderId || undefined,
  appId: appId || undefined,
};

// Initialize Firebase App singleton
export const firebaseApp: FirebaseApp =
  getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

// Initialize Realtime Database
export const database: Database = getDatabase(firebaseApp, databaseURL);

// Initialize Firebase Auth (if API key available or initialized)
export const auth: Auth | null = apiKey ? getAuth(firebaseApp) : null;

// Firebase Cloud Messaging VAPID Web Push Key
export const firebaseVapidKey = env.VITE_FIREBASE_VAPID_KEY || '';

let messagingInstancePromise: Promise<Messaging | null> | null = null;

/**
 * Initializes and retrieves the Firebase Messaging instance safely.
 * Checks whether the current runtime environment supports Service Workers and Push API.
 */
export async function getFirebaseMessaging(): Promise<Messaging | null> {
  if (typeof window === 'undefined') return null;

  if (messagingInstancePromise) return messagingInstancePromise;

  messagingInstancePromise = (async () => {
    try {
      const supported = await isSupported();
      if (!supported) {
        console.warn('[SunDry FCM] Firebase Cloud Messaging is not supported in this browser environment.');
        return null;
      }
      return getMessaging(firebaseApp);
    } catch (err) {
      console.warn('[SunDry FCM] Error initializing messaging:', err);
      return null;
    }
  })();

  return messagingInstancePromise;
}

// Expose helper to get browser UID synchronously if already loaded
export function getCurrentBrowserUid(): string | null {
  return auth?.currentUser?.uid || null;
}

if (typeof window !== 'undefined') {
  (window as any).getSunDryBrowserUid = getCurrentBrowserUid;
}

let authInitPromise: Promise<User | null> | null = null;

/**
 * Initializes and ensures persistent anonymous authentication for the browser.
 * - Awaits auth.authStateReady() so any persisted identity in IndexedDB is fully restored.
 * - Reuses existing authenticated user whenever available; creates an anonymous identity
 *   only when no existing session is found.
 * - Forces token acquisition to ensure Firebase Realtime Database has an active token.
 * - Exposes window.getSunDryBrowserUid() for easy development retrieval.
 */
export async function ensureAnonymousAuth(): Promise<User | null> {
  if (!auth) {
    return null;
  }

  if (authInitPromise) {
    return authInitPromise;
  }

  authInitPromise = (async () => {
    try {
      // 1. Wait for Firebase Auth modular state restoration from storage
      if (typeof (auth as any).authStateReady === 'function') {
        await (auth as any).authStateReady();
      }

      let user = auth.currentUser;

      // 2. If no persisted user exists, set browserLocalPersistence and sign in anonymously
      if (!user) {
        await setPersistence(auth, browserLocalPersistence).catch((err) => {
          console.warn('[SunDry Security] Could not set browserLocalPersistence:', err);
        });
        const cred = await signInAnonymously(auth);
        user = cred.user;
        console.info(
          '%c[SunDry Security]%c Created new Browser Identity: %c' + user.uid,
          'color: #059669; font-weight: bold;',
          'color: inherit;',
          'font-family: monospace; font-weight: bold; color: #2563eb;'
        );
      } else {
        console.info(
          '%c[SunDry Security]%c Resumed Browser Identity: %c' +
            user.uid +
            '%c (Persistent Anonymous Session)',
          'color: #059669; font-weight: bold;',
          'color: inherit;',
          'font-family: monospace; font-weight: bold; color: #2563eb;',
          'color: inherit;'
        );
      }

      // 3. Ensure token is generated and cached for the Realtime Database client
      await user.getIdToken();

      if (typeof window !== 'undefined') {
        (window as any).getSunDryBrowserUid = () => user?.uid || auth?.currentUser?.uid || null;
      }

      return user;
    } catch (err) {
      console.error('[SunDry Security] Anonymous authentication error:', err);
      authInitPromise = null; // allow retry on failure
      throw err;
    }
  })();

  return authInitPromise;
}

/**
 * Subscribes to Firebase Auth state changes.
 */
export function onSunDryAuthStateChanged(callback: (user: User | null) => void): Unsubscribe {
  if (!auth) {
    callback(null);
    return () => {};
  }
  return onAuthStateChanged(auth, callback);
}

// Firebase Database Paths used by ESP32 SunDry V2.3 and FCM
export const DB_PATHS = {
  ROOT: 'smart_clothesline',
  SENSOR: 'smart_clothesline/sensor',
  SERVO: 'smart_clothesline/servo',
  CONTROL: 'smart_clothesline/control',
  CONTROL_MODE: 'smart_clothesline/control/mode',
  CONTROL_COMMAND: 'smart_clothesline/control/command',
  DEVICE: 'smart_clothesline/device',
  INFO_CONNECTED: '.info/connected',
  INFO_SERVER_TIME_OFFSET: '.info/serverTimeOffset',
  FCM_TOKENS: 'fcm_tokens',
  NOTIFICATION_EVENTS: 'notification_events',
} as const;

// Typed Database Payload Schemas matching ESP32 firmware
export type ESP32ServoStatus = 'OPEN' | 'PROTECTED' | 'OPENING' | 'CLOSING';
export type ESP32OperatingMode = 'AUTO' | 'MANUAL';
export type ESP32ControlCommand = 'OPEN' | 'CLOSE' | 'NONE';

export interface ESP32DeviceData {
  firmwareVersion: string;
  lastSeen: number;
}

export interface ESP32SensorData {
  value: number;
  rainDetected: boolean;
  isDaylight: boolean;
}

export interface ESP32ServoData {
  position: number;
  status: ESP32ServoStatus;
}

export interface ESP32ControlData {
  mode: ESP32OperatingMode;
  command: ESP32ControlCommand;
}

export interface SmartClotheslineData {
  sensor?: ESP32SensorData;
  servo?: ESP32ServoData;
  control?: ESP32ControlData;
  device?: ESP32DeviceData;
}
