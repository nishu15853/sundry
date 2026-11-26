/**
 * SunDry Smart Automatic Clothesline — Firebase Cloud Messaging Notification Service
 *
 * Responsibilities:
 * - Manages browser Notification permissions (default, granted, denied).
 * - Registers and manages Service Worker (/firebase-messaging-sw.js).
 * - Retrieves and persists FCM Registration Tokens to Firebase Realtime Database (/fcm_tokens/$uid).
 * - Handles foreground messages (onMessage) and prevents duplicate alerts.
 * - Supports notification click-through to the SunDry Overview dashboard.
 * - Provides graceful error handling for insecure contexts, denied permissions, and unsupported browsers.
 */

import { getToken, deleteToken, onMessage, Messaging } from 'firebase/messaging';
import { ref, set, remove } from 'firebase/database';
import {
  database,
  DB_PATHS,
  ensureAnonymousAuth,
  getCurrentBrowserUid,
  getFirebaseMessaging,
  firebaseVapidKey,
} from '../lib/firebase';

const FCM_LOCAL_TOKEN_KEY = 'sundry_fcm_registration_token';

export interface NotificationState {
  supported: boolean;
  permission: NotificationPermission;
  token: string | null;
  isSubscribed: boolean;
  loading: boolean;
  error: string | null;
  lastAlert: {
    title: string;
    body: string;
    timestamp: number;
  } | null;
}

export type NotificationStateListener = (state: NotificationState) => void;

function createSafeKey(str: string): string {
  // Generates a Firebase-safe key from token string
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash << 5) - hash + str.charCodeAt(i);
    hash |= 0;
  }
  const clean = str.replace(/[^a-zA-Z0-9]/g, '').slice(-16);
  return `tok_${Math.abs(hash)}_${clean}`;
}

class NotificationService {
  private state: NotificationState = {
    supported: false,
    permission: 'default',
    token: null,
    isSubscribed: false,
    loading: false,
    error: null,
    lastAlert: null,
  };

  private listeners: Set<NotificationStateListener> = new Set();
  private foregroundUnsubscribe: (() => void) | null = null;
  private serviceWorkerRegistration: ServiceWorkerRegistration | null = null;
  private isInitialized = false;

  constructor() {
    if (typeof window !== 'undefined') {
      this.state.supported =
        'Notification' in window &&
        'serviceWorker' in navigator &&
        'PushManager' in window;
      this.state.permission = 'Notification' in window ? Notification.permission : 'default';
      this.state.token = localStorage.getItem(FCM_LOCAL_TOKEN_KEY);
      this.state.isSubscribed = Boolean(this.state.token && this.state.permission === 'granted');
    }
  }

  public getState(): NotificationState {
    return { ...this.state };
  }

  public subscribe(listener: NotificationStateListener): () => void {
    this.listeners.add(listener);
    listener(this.getState());

    if (!this.isInitialized && typeof window !== 'undefined') {
      this.init().catch(console.error);
    }

    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify() {
    const current = this.getState();
    this.listeners.forEach((listener) => {
      try {
        listener(current);
      } catch (err) {
        console.error('Error in NotificationService listener:', err);
      }
    });
  }

  /**
   * Initializes Service Worker and Foreground FCM listeners if supported.
   */
  public async init(): Promise<void> {
    if (this.isInitialized || typeof window === 'undefined') return;
    this.isInitialized = true;

    if (!this.state.supported) {
      console.info('[SunDry FCM] Push notifications not supported in this environment.');
      return;
    }

    try {
      // 1. Register background Service Worker
      if ('serviceWorker' in navigator) {
        this.serviceWorkerRegistration = await navigator.serviceWorker.register(
          '/firebase-messaging-sw.js',
          { scope: '/' }
        );
        console.info('[SunDry FCM] Service Worker registered with scope:', this.serviceWorkerRegistration.scope);
      }

      // 2. Attach foreground message handler
      const messaging = await getFirebaseMessaging();
      if (messaging) {
        this.setupForegroundHandler(messaging);
      }
    } catch (err) {
      console.warn('[SunDry FCM] Error initializing service worker or messaging:', err);
    }
  }

  /**
   * Sets up the foreground FCM message listener (onMessage).
   * Avoids duplicate notifications if the app is active and focused.
   */
  private setupForegroundHandler(messaging: Messaging) {
    if (this.foregroundUnsubscribe) {
      this.foregroundUnsubscribe();
    }

    this.foregroundUnsubscribe = onMessage(messaging, (payload) => {
      console.info('[SunDry FCM] Foreground message received:', payload);

      const title = payload.notification?.title || payload.data?.title || 'RAIN ALERT';
      const body = payload.notification?.body || payload.data?.body || "It's raining outside.";
      const timestamp = payload.data?.timestamp ? Number(payload.data.timestamp) : Date.now();

      this.state.lastAlert = { title, body, timestamp };
      this.notify();

      // Show native notification if the tab is hidden or minimized
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden' && Notification.permission === 'granted') {
        try {
          const options: any = {
            body,
            icon: '/favicon.ico',
            tag: 'sundry-rain-alert',
            renotify: true,
            data: { url: '/', timestamp },
          };
          if (this.serviceWorkerRegistration) {
            this.serviceWorkerRegistration.showNotification(title, options);
          } else {
            new Notification(title, options);
          }
        } catch (e) {
          console.warn('[SunDry FCM] Error showing foreground native notification:', e);
        }
      }
    });
  }

  /**
   * Requests Notification permission from the user and registers the FCM token.
   * MUST only be called as a result of direct user interaction (e.g. Button click).
   */
  public async enableNotifications(): Promise<boolean> {
    if (typeof window === 'undefined') return false;

    this.state.loading = true;
    this.state.error = null;
    this.notify();

    try {
      // 1. Verify environment support
      if (!this.state.supported) {
        throw new Error('Push notifications are not supported by this browser.');
      }

      if (window.location.protocol !== 'https:' && window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1') {
        throw new Error('Push notifications require a secure HTTPS connection or localhost.');
      }

      // 2. Request user permission
      const permission = await Notification.requestPermission();
      this.state.permission = permission;

      if (permission !== 'granted') {
        if (permission === 'denied') {
          throw new Error('Notification permission was blocked in browser settings.');
        } else {
          throw new Error('Notification permission was dismissed without granting.');
        }
      }

      // 3. Ensure persistent anonymous authentication
      const user = await ensureAnonymousAuth();
      const uid = user?.uid || getCurrentBrowserUid();
      if (!uid) {
        throw new Error('Could not establish authenticated identity for notification subscription.');
      }

      // 4. Retrieve or register Service Worker
      let swReg = this.serviceWorkerRegistration;
      if (!swReg && 'serviceWorker' in navigator) {
        swReg = await navigator.serviceWorker.register('/firebase-messaging-sw.js', { scope: '/' });
        this.serviceWorkerRegistration = swReg;
      }
      if (swReg) {
        await navigator.serviceWorker.ready;
      }

      // 5. Get Firebase Cloud Messaging instance and token
      const messaging = await getFirebaseMessaging();
      if (!messaging) {
        throw new Error('Firebase Messaging is not available in this browser.');
      }

      const token = await getToken(messaging, {
        vapidKey: firebaseVapidKey || undefined,
        serviceWorkerRegistration: swReg || undefined,
      });

      if (!token) {
        throw new Error('Failed to generate FCM registration token from Firebase.');
      }

      // 6. Save token in Realtime Database under protected path /fcm_tokens/$uid/$tokenId
      const tokenKey = createSafeKey(token);
      const tokenRef = ref(database, `${DB_PATHS.FCM_TOKENS}/${uid}/${tokenKey}`);

      await set(tokenRef, {
        token,
        enabled: true,
        userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : 'Unknown',
        createdAt: Date.now(),
        updatedAt: Date.now(),
      });

      // 7. Persist token locally
      localStorage.setItem(FCM_LOCAL_TOKEN_KEY, token);
      this.state.token = token;
      this.state.isSubscribed = true;
      this.state.loading = false;
      this.state.error = null;
      this.notify();

      console.info('[SunDry FCM] Successfully subscribed to Rain Notifications with token:', token.slice(0, 15) + '...');
      return true;
    } catch (err: any) {
      console.error('[SunDry FCM] Error enabling notifications:', err);
      this.state.loading = false;
      this.state.error = err.message || 'Failed to enable notifications.';
      this.state.isSubscribed = false;
      this.notify();
      return false;
    }
  }

  /**
   * Disables Rain Notifications, unregisters FCM token from RTDB, and clears local token.
   */
  public async disableNotifications(): Promise<boolean> {
    this.state.loading = true;
    this.state.error = null;
    this.notify();

    try {
      const currentToken = this.state.token || localStorage.getItem(FCM_LOCAL_TOKEN_KEY);
      const uid = getCurrentBrowserUid();

      // 1. Delete from Firebase Messaging if available
      try {
        const messaging = await getFirebaseMessaging();
        if (messaging && currentToken) {
          await deleteToken(messaging);
        }
      } catch (e) {
        console.warn('[SunDry FCM] deleteToken error (continuing cleanup):', e);
      }

      // 2. Remove token from RTDB /fcm_tokens/$uid
      if (uid && currentToken) {
        try {
          const tokenKey = createSafeKey(currentToken);
          const tokenRef = ref(database, `${DB_PATHS.FCM_TOKENS}/${uid}/${tokenKey}`);
          await remove(tokenRef);
        } catch (e) {
          console.warn('[SunDry FCM] Database token deletion warning:', e);
        }
      }

      // 3. Clear local storage
      localStorage.removeItem(FCM_LOCAL_TOKEN_KEY);
      this.state.token = null;
      this.state.isSubscribed = false;
      this.state.loading = false;
      this.state.error = null;
      this.notify();

      console.info('[SunDry FCM] Notifications disabled successfully.');
      return true;
    } catch (err: any) {
      console.error('[SunDry FCM] Error disabling notifications:', err);
      this.state.loading = false;
      this.state.error = err.message || 'Failed to disable notifications.';
      this.notify();
      return false;
    }
  }

  /**
   * Sends a local test notification to verify Service Worker and browser notification presentation.
   */
  public async sendTestNotification(): Promise<boolean> {
    if (this.state.permission !== 'granted') {
      this.state.error = 'Please enable notification permissions first.';
      this.notify();
      return false;
    }

    try {
      const title = 'RAIN ALERT (TEST)';
      const options: any = {
        body: "It's raining outside. (SunDry verified physical rain test)",
        icon: '/favicon.ico',
        tag: 'sundry-rain-alert',
        renotify: true,
        data: { url: '/', timestamp: Date.now() },
      };

      if (this.serviceWorkerRegistration) {
        await this.serviceWorkerRegistration.showNotification(title, options);
      } else {
        new Notification(title, options);
      }
      return true;
    } catch (err: any) {
      console.error('[SunDry FCM] Error displaying test notification:', err);
      this.state.error = err.message || 'Could not display test notification.';
      this.notify();
      return false;
    }
  }
}

export const notificationService = new NotificationService();
