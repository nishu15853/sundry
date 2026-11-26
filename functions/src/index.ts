/**
 * SunDry Smart Automatic Clothesline — Firebase Cloud Function (Phase 5)
 *
 * Realtime Database Trigger: /smart_clothesline/sensor/rainDetected
 * Database Instance: smart-clothesline-a3c1b-default-rtdb
 * Region: asia-southeast1
 *
 * Requirements:
 * 1. Detect false-to-true transitions ONLY (initiates physical rain alert).
 * 2. Rearm automatically when rainDetected returns to false (no notification on false).
 * 3. Never send notifications for darkness, forecast changes, or servo movements.
 * 4. Persistent deduplication via /notification_events/lastRainAlert to prevent double-sends.
 * 5. Outdated event suppression (> 60s delivery lag).
 * 6. Multicast delivery via Firebase Admin SDK with title "RAIN ALERT" and body "It's raining outside."
 * 7. Automatic cleanup of expired or unregistered FCM device tokens.
 * 8. Never modify sensor, servo, or control data in the database.
 */

import { onValueWritten } from "firebase-functions/v2/database";
import * as admin from "firebase-admin";

admin.initializeApp();

export const onRainDetectedChange = onValueWritten(
  {
    ref: "/smart_clothesline/sensor/rainDetected",
    instance: "smart-clothesline-a3c1b-default-rtdb",
    region: "asia-southeast1",
    maxInstances: 5,
    timeoutSeconds: 60,
  },
  async (event) => {
    const beforeVal = event.data.before.val();
    const afterVal = event.data.after.val();

    // 1. Detect false-to-true transition only!
    // Ignore when rain stops (true -> false), or when rain stays true (true -> true), or null.
    if (Boolean(beforeVal) === true || Boolean(afterVal) !== true) {
      console.log(
        `[SunDry FCM] Ignored transition: before=${beforeVal}, after=${afterVal}. Not a false->true rainfall event.`
      );
      return;
    }

    console.log(`[SunDry FCM] Physical rainfall detected! Trigger event: ${event.id}`);

    // 2. Discard stale/delayed execution (> 60 seconds old)
    const eventTime = new Date(event.time).getTime();
    const now = Date.now();
    if (now - eventTime > 60000) {
      console.warn(
        `[SunDry FCM] Event is too old (${Math.round((now - eventTime) / 1000)}s lag). Discarding obsolete trigger.`
      );
      return;
    }

    const db = admin.database();

    // 3. Persistent event deduplication
    const dedupeRef = db.ref("notification_events/lastRainAlert");
    const dedupeSnapshot = await dedupeRef.get();
    const lastAlert = dedupeSnapshot.val();

    // Enforce 15-second minimum cooldown between physical rain triggers to suppress duplicate deliveries
    if (lastAlert && lastAlert.timestamp && now - Number(lastAlert.timestamp) < 15000) {
      console.log(
        `[SunDry FCM] Duplicate rainfall alert suppressed. Last alert sent ${Math.round(
          (now - Number(lastAlert.timestamp)) / 1000
        )}s ago.`
      );
      return;
    }

    // Record the current alert event
    await dedupeRef.set({
      eventId: event.id,
      timestamp: admin.database.ServerValue.TIMESTAMP,
      source: "physical_rain_sensor",
    });

    // 4. Retrieve registered device tokens from /fcm_tokens
    const tokensSnapshot = await db.ref("fcm_tokens").get();
    if (!tokensSnapshot.exists()) {
      console.log("[SunDry FCM] No registered browser tokens found in /fcm_tokens.");
      return;
    }

    const tokensMap = tokensSnapshot.val() as Record<
      string,
      Record<string, { token: string; enabled?: boolean }>
    >;
    const tokenEntries: { uid: string; tokenId: string; token: string }[] = [];

    for (const [uid, userTokens] of Object.entries(tokensMap || {})) {
      if (userTokens && typeof userTokens === "object") {
        for (const [tokenId, record] of Object.entries(userTokens)) {
          if (record && record.token && record.enabled !== false) {
            tokenEntries.push({ uid, tokenId, token: record.token });
          }
        }
      }
    }

    if (tokenEntries.length === 0) {
      console.log("[SunDry FCM] No active, enabled tokens available for notification delivery.");
      return;
    }

    const tokens = tokenEntries.map((e) => e.token);
    console.log(`[SunDry FCM] Dispatching RAIN ALERT to ${tokens.length} registered device(s)...`);

    // 5. Build standardized RAIN ALERT payload
    const payload: admin.messaging.MulticastMessage = {
      tokens,
      notification: {
        title: "RAIN ALERT",
        body: "It's raining outside.",
      },
      data: {
        title: "RAIN ALERT",
        body: "It's raining outside.",
        type: "RAIN_ALERT",
        timestamp: String(now),
        url: "/",
      },
      android: {
        priority: "high",
        notification: {
          tag: "sundry-rain-alert",
          channelId: "sundry_rain_channel",
          defaultSound: true,
          defaultVibrateTimings: true,
        },
      },
      webpush: {
        headers: {
          Urgency: "high",
        },
        notification: {
          title: "RAIN ALERT",
          body: "It's raining outside.",
          icon: "/favicon.ico",
          badge: "/favicon.ico",
          tag: "sundry-rain-alert",
          renotify: true,
          requireInteraction: true,
        },
        fcmOptions: {
          link: "/",
        },
      },
    };

    // 6. Multicast delivery via Firebase Admin
    const response = await admin.messaging().sendEachForMulticast(payload);
    console.log(
      `[SunDry FCM] Multicast delivery results: ${response.successCount} succeeded, ${response.failureCount} failed.`
    );

    // 7. Cleanup invalid/unregistered tokens
    if (response.failureCount > 0) {
      const deadTokenCleanupPromises: Promise<any>[] = [];

      response.responses.forEach((resp, idx) => {
        if (!resp.success && resp.error) {
          const errCode = resp.error.code;
          console.warn(`[SunDry FCM] Token delivery failed for token index ${idx}: ${errCode}`);

          if (
            errCode === "messaging/invalid-registration-token" ||
            errCode === "messaging/registration-token-not-registered"
          ) {
            const entry = tokenEntries[idx];
            if (entry) {
              console.log(
                `[SunDry FCM] Purging dead/expired token from /fcm_tokens/${entry.uid}/${entry.tokenId}`
              );
              deadTokenCleanupPromises.push(
                db.ref(`fcm_tokens/${entry.uid}/${entry.tokenId}`).remove()
              );
            }
          }
        }
      });

      if (deadTokenCleanupPromises.length > 0) {
        await Promise.all(deadTokenCleanupPromises);
        console.log(`[SunDry FCM] Cleaned up ${deadTokenCleanupPromises.length} invalid/expired token(s).`);
      }
    }
  }
);
