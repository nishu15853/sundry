/**
 * SunDry Smart Automatic Clothesline — Firebase Cloud Messaging Service Worker
 *
 * Responsibilities:
 * - Handles background push notifications when SunDry website is closed or in background.
 * - Displays standardized "RAIN ALERT" notification with tag deduplication.
 * - Handles notification clicks to focus or open the SunDry dashboard.
 * - Architecture designed for Phase 6 PWA compatibility without conflicting worker scopes.
 */

// Import Firebase compat libraries inside Service Worker
importScripts('https://www.gstatic.com/firebasejs/10.12.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.12.0/firebase-messaging-compat.js');

// Initialize Firebase inside the Service Worker
firebase.initializeApp({
  apiKey: "AIzaSyDkqDWsdRH0sndzawDp1VoQN2H0AbxafhU",
  authDomain: "smart-clothesline-a3c1b.firebaseapp.com",
  databaseURL: "https://smart-clothesline-a3c1b-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "smart-clothesline-a3c1b",
  storageBucket: "smart-clothesline-a3c1b.appspot.com",
  messagingSenderId: "494961509815",
  appId: "1:494961509815:web:426b768555488721041432",
});

const messaging = firebase.messaging();

// Handle background messages
messaging.onBackgroundMessage((payload) => {
  console.log('[SunDry Service Worker] Background message received:', payload);

  const title = payload.notification?.title || payload.data?.title || 'RAIN ALERT';
  const body = payload.notification?.body || payload.data?.body || "It's raining outside.";
  const url = payload.data?.url || '/';
  const timestamp = payload.data?.timestamp ? Number(payload.data.timestamp) : Date.now();

  const notificationOptions = {
    body,
    icon: '/favicon.ico',
    badge: '/favicon.ico',
    tag: 'sundry-rain-alert', // Deduplicates and replaces previous alerts
    renotify: true,           // Ensures vibration/audio alerts even with same tag
    requireInteraction: true, // Remains on screen until user interacts
    data: {
      url,
      timestamp,
      type: payload.data?.type || 'RAIN_ALERT',
    },
  };

  return self.registration.showNotification(title, notificationOptions);
});

// Handle notification click: Focus existing SunDry tab or open a new one
self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const targetUrl = (event.notification.data && event.notification.data.url) || '/';

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      // If a SunDry window/tab is already open, focus it
      for (const client of windowClients) {
        if ('focus' in client) {
          return client.focus();
        }
      }
      // Otherwise, open a new window to SunDry
      if (clients.openWindow) {
        return clients.openWindow(targetUrl);
      }
    })
  );
});
