/**
 * Firebase Realtime Database IoT Service for ESP32 SunDry V2.3
 *
 * Responsibilities:
 * - Subscribes to real Firebase Realtime Database paths (smart_clothesline).
 * - Tracks browser connection to Firebase (.info/connected).
 * - Distinguishes Firebase website connection from unknown ESP32 hardware connectivity.
 * - Writes control commands exclusively to /smart_clothesline/control paths.
 * - NEVER writes to /smart_clothesline/sensor or /smart_clothesline/servo paths.
 * - Ensures anonymous authentication is fully established BEFORE attaching protected listeners.
 * - Automatically reattaches database listeners upon authentication state changes.
 * - Accurately captures permission denied errors and their exact database paths.
 */

import {
  ref,
  onValue,
  set,
  Unsubscribe,
  DataSnapshot,
} from 'firebase/database';
import {
  auth,
  database,
  DB_PATHS,
  ensureAnonymousAuth,
  getCurrentBrowserUid,
  onSunDryAuthStateChanged,
  ESP32ControlCommand,
  ESP32ControlData,
  ESP32DeviceData,
  ESP32OperatingMode,
  ESP32SensorData,
  ESP32ServoData,
  ESP32ServoStatus,
  SmartClotheslineData,
} from '../lib/firebase';

export interface IoTDeviceState {
  sensor: ESP32SensorData | null;
  servo: ESP32ServoData | null;
  control: ESP32ControlData | null;
  device: ESP32DeviceData | null;
  serverTimeOffset: number;
  firebaseConnected: boolean;
  initialDataLoaded: boolean;
  lastUpdateReceived: Date | null;
  error: Error | null;
  permissionDenied: boolean;
  permissionDeniedPath: string | null;
  currentBrowserUid: string | null;
}

export type IoTStateListener = (state: IoTDeviceState) => void;

class FirebaseIoTService {
  private state: IoTDeviceState = {
    sensor: null,
    servo: null,
    control: null,
    device: null,
    serverTimeOffset: 0,
    firebaseConnected: false,
    initialDataLoaded: false,
    lastUpdateReceived: null,
    error: null,
    permissionDenied: false,
    permissionDeniedPath: null,
    currentBrowserUid: null,
  };

  private listeners: Set<IoTStateListener> = new Set();
  private unsubscribers: Unsubscribe[] = [];
  private authUnsubscribe: Unsubscribe | null = null;
  private activeSubscriptions = 0;

  public getState(): IoTDeviceState {
    return { ...this.state, currentBrowserUid: getCurrentBrowserUid() };
  }

  public subscribe(listener: IoTStateListener): () => void {
    this.listeners.add(listener);
    listener(this.getState());

    if (this.activeSubscriptions === 0) {
      // 1. Listen continuously to auth state changes so database subscriptions reattach automatically
      this.authUnsubscribe = onSunDryAuthStateChanged(async (user) => {
        if (user) {
          this.state.currentBrowserUid = user.uid;
          try {
            await user.getIdToken();
          } catch {}
          if (this.activeSubscriptions > 0) {
            this.initFirebaseListeners();
          }
        } else {
          this.state.currentBrowserUid = null;
          // Ensure anonymous session is initiated
          ensureAnonymousAuth().catch((err) => {
            console.error('[SunDry Security] Error ensuring anonymous auth:', err);
          });
        }
        this.notify();
      });

      // 2. Proactively start anonymous auth initialization
      ensureAnonymousAuth()
        .then((user) => {
          if (user) {
            this.state.currentBrowserUid = user.uid;
          }
          if (this.activeSubscriptions > 0) {
            this.initFirebaseListeners();
          }
        })
        .catch((err) => {
          console.error('[SunDry Security] Error during initial anonymous auth:', err);
          if (this.activeSubscriptions > 0) {
            this.initFirebaseListeners();
          }
        });
    }
    this.activeSubscriptions++;

    return () => {
      this.listeners.delete(listener);
      this.activeSubscriptions--;
      if (this.activeSubscriptions === 0) {
        if (this.authUnsubscribe) {
          this.authUnsubscribe();
          this.authUnsubscribe = null;
        }
        this.cleanupFirebaseListeners();
      }
    };
  }

  private notify() {
    const currentState = this.getState();
    this.listeners.forEach((listener) => {
      try {
        listener(currentState);
      } catch (err) {
        console.error('Error in IoT state listener:', err);
      }
    });
  }

  public initFirebaseListeners() {
    this.cleanupFirebaseListeners();

    // 1. Monitor browser connection to Firebase Realtime Database (.info/connected)
    try {
      const connectedRef = ref(database, DB_PATHS.INFO_CONNECTED);
      const unsubConnected = onValue(
        connectedRef,
        (snapshot: DataSnapshot) => {
          const isConnected = Boolean(snapshot.val());
          this.state.firebaseConnected = isConnected;
          if (isConnected) {
            this.state.lastUpdateReceived = new Date();
          }
          this.notify();
        },
        (error) => {
          console.warn('Firebase .info/connected listener error:', error);
          this.state.firebaseConnected = false;
          this.notify();
        }
      );
      this.unsubscribers.push(unsubConnected);
    } catch (err) {
      console.error('Failed to attach .info/connected listener:', err);
    }

    // 2. Track Firebase server time offset (.info/serverTimeOffset)
    try {
      const offsetRef = ref(database, DB_PATHS.INFO_SERVER_TIME_OFFSET);
      const unsubOffset = onValue(
        offsetRef,
        (snapshot: DataSnapshot) => {
          const offsetVal = snapshot.val();
          this.state.serverTimeOffset = typeof offsetVal === 'number' ? offsetVal : 0;
          this.notify();
        },
        (error) => {
          console.warn('Firebase .info/serverTimeOffset listener error:', error);
          this.state.serverTimeOffset = 0;
        }
      );
      this.unsubscribers.push(unsubOffset);
    } catch (err) {
      console.error('Failed to attach .info/serverTimeOffset listener:', err);
    }

    // 3. Monitor smart_clothesline tree
    // Only subscribe to protected /smart_clothesline once authentication is present or auth is unavailable
    if (auth && !auth.currentUser) {
      // Defer attaching protected listener until auth completes to avoid race-condition PERMISSION_DENIED
      console.info('[SunDry Security] Deferring /smart_clothesline subscription until authentication completes...');
      return;
    }

    try {
      const rootRef = ref(database, DB_PATHS.ROOT);
      const unsubRoot = onValue(
        rootRef,
        (snapshot: DataSnapshot) => {
          const val = snapshot.val() as SmartClotheslineData | null;
          this.state.initialDataLoaded = true;
          this.state.lastUpdateReceived = new Date();
          this.state.permissionDenied = false; // Successfully cleared upon authenticated read!
          this.state.permissionDeniedPath = null;
          this.state.error = null;

          if (val && typeof val === 'object') {
            // Safely parse sensor data
            if (val.sensor && typeof val.sensor === 'object') {
              this.state.sensor = {
                value: typeof val.sensor.value === 'number' ? val.sensor.value : 0,
                rainDetected: Boolean(val.sensor.rainDetected),
                isDaylight: Boolean(val.sensor.isDaylight),
              };
            } else {
              this.state.sensor = null;
            }

            // Safely parse servo data
            if (val.servo && typeof val.servo === 'object') {
              const rawStatus = String(val.servo.status || '').toUpperCase();
              const validStatus: ESP32ServoStatus =
                rawStatus === 'OPEN' ||
                rawStatus === 'PROTECTED' ||
                rawStatus === 'OPENING' ||
                rawStatus === 'CLOSING'
                  ? (rawStatus as ESP32ServoStatus)
                  : 'PROTECTED';

              this.state.servo = {
                position: typeof val.servo.position === 'number' ? val.servo.position : 95,
                status: validStatus,
              };
            } else {
              this.state.servo = null;
            }

            // Safely parse control data
            if (val.control && typeof val.control === 'object') {
              const rawMode = String(val.control.mode || '').toUpperCase();
              const validMode: ESP32OperatingMode =
                rawMode === 'AUTO' || rawMode === 'MANUAL'
                  ? (rawMode as ESP32OperatingMode)
                  : 'AUTO';

              const rawCmd = String(val.control.command || '').toUpperCase();
              const validCmd: ESP32ControlCommand =
                rawCmd === 'OPEN' || rawCmd === 'CLOSE' || rawCmd === 'NONE'
                  ? (rawCmd as ESP32ControlCommand)
                  : 'NONE';

              this.state.control = {
                mode: validMode,
                command: validCmd,
              };
            } else {
              this.state.control = null;
            }

            // Safely parse device heartbeat data (SunDry V2.4)
            if (val.device && typeof val.device === 'object') {
              const rawVersion = (val.device as any).firmwareVersion;
              const rawLastSeen = (val.device as any).lastSeen;
              this.state.device = {
                firmwareVersion:
                  typeof rawVersion === 'string' || typeof rawVersion === 'number'
                    ? String(rawVersion)
                    : '2.4',
                lastSeen:
                  typeof rawLastSeen === 'number'
                    ? rawLastSeen
                    : Number(rawLastSeen) || 0,
              };
            } else {
              this.state.device = null;
            }
          } else {
            this.state.sensor = null;
            this.state.servo = null;
            this.state.control = null;
            this.state.device = null;
          }

          this.notify();
        },
        (error) => {
          console.error('Firebase smart_clothesline subscription error:', error);
          this.state.initialDataLoaded = true;
          this.state.error = error;
          const isPermissionDenied =
            error.message?.includes('permission_denied') ||
            (error as { code?: string }).code === 'PERMISSION_DENIED';

          if (isPermissionDenied) {
            this.state.permissionDenied = true;
            this.state.permissionDeniedPath = DB_PATHS.ROOT;
            this.state.currentBrowserUid = getCurrentBrowserUid();
          }
          this.notify();
        }
      );
      this.unsubscribers.push(unsubRoot);
    } catch (err) {
      console.error('Failed to attach smart_clothesline listener:', err);
      this.state.error = err instanceof Error ? err : new Error(String(err));
      this.notify();
    }
  }

  public cleanupFirebaseListeners() {
    this.unsubscribers.forEach((unsub) => {
      try {
        unsub();
      } catch (err) {
        console.warn('Error during Firebase listener unsubscribe:', err);
      }
    });
    this.unsubscribers = [];
  }

  /**
   * Manually triggers re-authentication and re-attaches listeners.
   * Useful when recovering from permission issues or updating rules.
   */
  public async retryConnection(): Promise<void> {
    this.state.permissionDenied = false;
    this.state.permissionDeniedPath = null;
    this.state.error = null;
    this.notify();

    try {
      await ensureAnonymousAuth();
    } catch (err) {
      console.error('[SunDry Security] Error re-authenticating during retry:', err);
    }
    this.initFirebaseListeners();
  }

  /**
   * Set Operating Mode (AUTO or MANUAL)
   * Writes string to /smart_clothesline/control/mode
   */
  public async setOperatingMode(mode: ESP32OperatingMode): Promise<void> {
    await ensureAnonymousAuth();
    const modeRef = ref(database, DB_PATHS.CONTROL_MODE);
    try {
      await set(modeRef, mode);
      this.state.lastUpdateReceived = new Date();
      this.state.permissionDenied = false;
      this.state.permissionDeniedPath = null;
    } catch (err) {
      console.error('Failed to set operating mode:', err);
      if (
        err instanceof Error &&
        (err.message.includes('permission_denied') || (err as { code?: string }).code === 'PERMISSION_DENIED')
      ) {
        this.state.permissionDenied = true;
        this.state.permissionDeniedPath = DB_PATHS.CONTROL_MODE;
        this.state.currentBrowserUid = getCurrentBrowserUid();
        this.notify();
      }
      throw err;
    }
  }

  /**
   * Send Control Command (OPEN or CLOSE)
   * Writes string to /smart_clothesline/control/command
   */
  public async sendControlCommand(command: 'OPEN' | 'CLOSE'): Promise<void> {
    await ensureAnonymousAuth();
    const cmdRef = ref(database, DB_PATHS.CONTROL_COMMAND);
    try {
      await set(cmdRef, command);
      this.state.lastUpdateReceived = new Date();
      this.state.permissionDenied = false;
      this.state.permissionDeniedPath = null;
    } catch (err) {
      console.error('Failed to send control command:', err);
      if (
        err instanceof Error &&
        (err.message.includes('permission_denied') || (err as { code?: string }).code === 'PERMISSION_DENIED')
      ) {
        this.state.permissionDenied = true;
        this.state.permissionDeniedPath = DB_PATHS.CONTROL_COMMAND;
        this.state.currentBrowserUid = getCurrentBrowserUid();
        this.notify();
      }
      throw err;
    }
  }
}

// Export singleton instance
export const iotService = new FirebaseIoTService();
