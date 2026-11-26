/**
 * Firebase Realtime Database Official Emulator Security Test Suite (Phase 4 Final UIDs)
 *
 * Runs against the actual Google Firebase Realtime Database Emulator (Java 21 runtime).
 *
 * Configured with user's actual UIDs:
 * - TRUSTED_LAPTOP_UID = 'PASTE_LAPTOP_UID_HERE'
 * - DEVICE_UID = 'PASTE_ESP32_UID_HERE'
 * - Mobile UID requirement REMOVED for now (to be authorized post-deployment).
 *
 * Verifies:
 * 1. Unauthenticated requests are completely blocked from read, write, and delete.
 * 2. Unapproved anonymous visitors are completely blocked from read, write, and delete.
 * 3. Approved Laptop Browser (PASTE_LAPTOP_UID_HERE):
 *    - Telemetry read allowed.
 *    - Mode changes (AUTO, MANUAL) require fresh heartbeat (< 20s).
 *    - Mode changes rejected when heartbeat is stale (> 20s) or in future.
 *    - Invalid mode strings rejected.
 *    - Hardware movement commands require MANUAL mode (rejected in AUTO).
 *    - Hardware movement commands require fresh heartbeat (< 20s).
 *    - Command 'NONE' forbidden to owner (device only).
 *    - Sensor, servo, and device writes forbidden to owner.
 *    - Deletion of fields or subtrees completely forbidden.
 * 4. Unregistered Mobile / Secondary Devices:
 *    - Confirms all read/write operations rejected (401) until explicitly authorized.
 * 5. ESP32 Hardware Device (PASTE_ESP32_UID_HERE):
 *    - Reset command to 'NONE' allowed upon execution.
 *    - Generating commands ('OPEN', 'CLOSE') forbidden.
 *    - Changing operating mode forbidden.
 *    - Sensor, servo, and device telemetry writes allowed.
 *    - Exact ESP32 V2.4 combined PATCH payload with Firebase server-generated timestamp { ".sv": "timestamp" } verified.
 *    - Future heartbeat timestamps strictly rejected.
 *    - Strict servo position range (95..180 degrees) enforced (rejects 94, 90, 181).
 *    - Strict sensor range (0..4095) enforced.
 *    - Unknown fields rejected by $other.
 *    - Deletion of fields or subtrees completely forbidden.
 */

import { spawn } from 'child_process';
import { readFileSync } from 'fs';
import { join } from 'path';

const EMULATOR_PORT = 9125;
const EMULATOR_URL = `http://127.0.0.1:${EMULATOR_PORT}`;
const NAMESPACE = 'smart-clothesline-a3c1b';

const TRUSTED_LAPTOP_UID = '5gvj1Zj4CaMWS2wo7wriMr3ZXGE3';
const TRUSTED_SECOND_PROFILE_UID = 'b3mczVeNdjYrZt0yLFm8uIFzP8p1';
const PREVIOUS_LAPTOP_UID = '15f4hxocYMUOLPYQvVatEKbGQ0v1';
const DEVICE_UID = 'sslZkQtF0Cb8IA8Hgx5PhGWdkeG2';
const UNAPPROVED_MOBILE_UID = 'unapproved_mobile_uid_awaiting_deployment';
const UNAPPROVED_VISITOR_UID = 'unapproved_visitor_anonymous_999';

function makeJwt(uid: string | null): string | null {
  if (!uid) return null;
  const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
  const nowSec = Math.floor(Date.now() / 1000);
  const payload = Buffer.from(
    JSON.stringify({
      iss: `https://securetoken.google.com/${NAMESPACE}`,
      aud: NAMESPACE,
      auth_time: nowSec,
      user_id: uid,
      sub: uid,
      iat: nowSec,
      exp: nowSec + 3600,
    })
  ).toString('base64url');
  return `${header}.${payload}.`;
}

async function dbRequest(
  method: 'GET' | 'PUT' | 'PATCH' | 'DELETE',
  path: string,
  body?: any,
  uid: string | null = null,
  isAdmin = false
): Promise<{ status: number; data: any }> {
  let url = `${EMULATOR_URL}${path}.json?ns=${NAMESPACE}`;
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };

  if (isAdmin) {
    headers['Authorization'] = 'Bearer owner';
  } else if (uid) {
    const token = makeJwt(uid);
    if (token) {
      url += `&auth=${token}`;
    }
  }

  const res = await fetch(url, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }

  return { status: res.status, data };
}

async function runTestSuite() {
  console.log('=== SUNDRY PHASE 4 FIREBASE REALTIME DATABASE EMULATOR TEST SUITE ===');
  console.log(`Configured UIDs:\n  - TRUSTED_LAPTOP_UID: ${TRUSTED_LAPTOP_UID}\n  - DEVICE_UID:         ${DEVICE_UID}\n  - Mobile UID:         REMOVED FOR NOW (unregistered)\n`);
  console.log('Spawning official Firebase Database Emulator with Java 21 runtime...\n');

  const javaExe = 'C:\\Users\\nishu\\.jre\\jdk-21.0.13.1+2-jre\\bin\\java.exe';
  const jarPath = 'C:\\Users\\nishu\\.cache\\firebase\\emulators\\firebase-database-emulator-v4.11.2.jar';

  const emulatorProcess = spawn(javaExe, ['-jar', jarPath, '--port', String(EMULATOR_PORT)], {
    stdio: 'ignore',
  });

  let passedTests = 0;
  let failedTests = 0;

  function assert(condition: boolean, title: string, details?: string) {
    if (condition) {
      console.log(`  ✓ PASS: ${title}`);
      passedTests++;
    } else {
      console.error(`  ✗ FAIL: ${title}${details ? ` -> ${details}` : ''}`);
      failedTests++;
    }
  }

  try {
    // Wait for emulator readiness
    let ready = false;
    for (let i = 0; i < 30; i++) {
      await new Promise((r) => setTimeout(r, 400));
      try {
        const check = await fetch(`${EMULATOR_URL}/.json?ns=${NAMESPACE}`);
        if (check.status === 200 || check.status === 401 || check.status === 404) {
          ready = true;
          break;
        }
      } catch {}
    }

    if (!ready) {
      throw new Error('Emulator failed to become ready within 12 seconds');
    }
    console.log(`[Emulator] Online and listening on ${EMULATOR_URL}.\n`);

    // 1. Read and install database.rules.json directly into emulator
    const rulesSource = readFileSync(join(process.cwd(), 'database.rules.json'), 'utf-8');

    // Verify no placeholders remain in database.rules.json
    const placeholderRegex = /PASTE_[A-Z_]+|<[A-Z_]+>|\[INSERT/g;
    const foundPlaceholders = rulesSource.match(placeholderRegex);
    assert(
      !foundPlaceholders,
      'database.rules.json contains ZERO placeholders or unpopulated tokens',
      foundPlaceholders ? `Found: ${foundPlaceholders.join(', ')}` : undefined
    );

    const rulesPut = await fetch(`${EMULATOR_URL}/.settings/rules.json?ns=${NAMESPACE}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer owner',
      },
      body: rulesSource,
    });

    if (rulesPut.status !== 200) {
      const errText = await rulesPut.text();
      throw new Error(`Failed to load security rules into emulator: HTTP ${rulesPut.status} - ${errText}`);
    }
    console.log('[Emulator] Security rules successfully compiled and installed.\n');

    // 2. Seed baseline initial state using admin connection
    const now = Date.now();
    await dbRequest('PUT', '/smart_clothesline', {
      control: { mode: 'MANUAL', command: 'NONE' },
      sensor: { value: 2048, rainDetected: false, isDaylight: true },
      servo: { position: 180, status: 'OPEN' },
      device: { firmwareVersion: '2.4', lastSeen: now },
    }, null, true);

    // ========================================================================
    console.log('--- 1. Unauthenticated Client Access Tests (auth == null) ---');
    // ========================================================================
    let res = await dbRequest('GET', '/smart_clothesline', undefined, null);
    assert(res.status === 401, 'Unauthenticated GET /smart_clothesline rejected (401)');

    res = await dbRequest('GET', '/smart_clothesline/sensor', undefined, null);
    assert(res.status === 401, 'Unauthenticated GET /smart_clothesline/sensor rejected (401)');

    res = await dbRequest('PUT', '/smart_clothesline/control/command', 'OPEN', null);
    assert(res.status === 401, 'Unauthenticated PUT command = OPEN rejected (401)');

    res = await dbRequest('PUT', '/smart_clothesline/control/mode', 'AUTO', null);
    assert(res.status === 401, 'Unauthenticated PUT mode = AUTO rejected (401)');

    res = await dbRequest('PUT', '/smart_clothesline/sensor/rainDetected', true, null);
    assert(res.status === 401, 'Unauthenticated PUT sensor/rainDetected rejected (401)');

    res = await dbRequest('DELETE', '/smart_clothesline/control/command', undefined, null);
    assert(res.status === 401, 'Unauthenticated DELETE command rejected (401)');

    // ========================================================================
    console.log('\n--- 2. Unapproved Anonymous Visitor Tests (unapproved UID) ---');
    // ========================================================================
    res = await dbRequest('GET', '/smart_clothesline', undefined, UNAPPROVED_VISITOR_UID);
    assert(res.status === 401, 'Unapproved anonymous visitor GET /smart_clothesline rejected (401)');

    res = await dbRequest('GET', '/smart_clothesline/sensor', undefined, UNAPPROVED_VISITOR_UID);
    assert(res.status === 401, 'Unapproved anonymous visitor GET sensor rejected (401)');

    res = await dbRequest('PUT', '/smart_clothesline/control/command', 'OPEN', UNAPPROVED_VISITOR_UID);
    assert(res.status === 401, 'Unapproved anonymous visitor PUT command = OPEN rejected (401)');

    res = await dbRequest('PUT', '/smart_clothesline/control/mode', 'AUTO', UNAPPROVED_VISITOR_UID);
    assert(res.status === 401, 'Unapproved anonymous visitor PUT mode = AUTO rejected (401)');

    res = await dbRequest('PUT', '/smart_clothesline/sensor', { value: 100, rainDetected: false, isDaylight: true }, UNAPPROVED_VISITOR_UID);
    assert(res.status === 401, 'Unapproved anonymous visitor PUT sensor object rejected (401)');

    res = await dbRequest('DELETE', '/smart_clothesline/device', undefined, UNAPPROVED_VISITOR_UID);
    assert(res.status === 401, 'Unapproved anonymous visitor DELETE device rejected (401)');

    // ========================================================================
    console.log(`\n--- 3. Approved Laptop Browser Tests (${TRUSTED_LAPTOP_UID}) ---`);
    // ========================================================================
    res = await dbRequest('GET', '/smart_clothesline', undefined, TRUSTED_LAPTOP_UID);
    assert(res.status === 200 && res.data.control.mode === 'MANUAL', 'Approved laptop browser CAN read /smart_clothesline (200)');

    res = await dbRequest('GET', '/smart_clothesline/sensor', undefined, TRUSTED_LAPTOP_UID);
    assert(res.status === 200 && res.data.value === 2048, 'Approved laptop browser CAN read sensor telemetry (200)');

    // 3a. Mode changes with fresh heartbeat (< 20s)
    await dbRequest('PUT', '/smart_clothesline/device/lastSeen', Date.now(), null, true); // Fresh heartbeat
    res = await dbRequest('PUT', '/smart_clothesline/control/mode', 'AUTO', TRUSTED_LAPTOP_UID);
    assert(res.status === 200, 'Approved laptop browser CAN write control/mode = "AUTO" with fresh heartbeat (200)');

    res = await dbRequest('PUT', '/smart_clothesline/control/mode', 'MANUAL', TRUSTED_LAPTOP_UID);
    assert(res.status === 200, 'Approved laptop browser CAN write control/mode = "MANUAL" with fresh heartbeat (200)');

    // 3b. Mode changes with stale heartbeat (> 20s, e.g. 25s ago) MUST BE REJECTED
    const staleHeartbeat25s = Date.now() - 25000;
    await dbRequest('PUT', '/smart_clothesline/device/lastSeen', staleHeartbeat25s, null, true);
    res = await dbRequest('PUT', '/smart_clothesline/control/mode', 'AUTO', TRUSTED_LAPTOP_UID);
    assert(res.status === 401, 'Mode change REJECTED when heartbeat age > 20s (401)');

    // 3c. Mode changes with future heartbeat MUST BE REJECTED
    const futureHeartbeat = Date.now() + 60000;
    await dbRequest('PUT', '/smart_clothesline/device/lastSeen', futureHeartbeat, null, true);
    res = await dbRequest('PUT', '/smart_clothesline/control/mode', 'AUTO', TRUSTED_LAPTOP_UID);
    assert(res.status === 401, 'Mode change REJECTED when heartbeat timestamp is in future (401)');

    // Restore fresh heartbeat
    await dbRequest('PUT', '/smart_clothesline/device/lastSeen', Date.now(), null, true);

    res = await dbRequest('PUT', '/smart_clothesline/control/mode', 'INVALID_OVERRIDE', TRUSTED_LAPTOP_UID);
    assert(res.status === 401, 'Approved laptop browser CANNOT write invalid mode string (401)');

    res = await dbRequest('PUT', '/smart_clothesline/control/mode', 999, TRUSTED_LAPTOP_UID);
    assert(res.status === 401, 'Approved laptop browser CANNOT write numeric mode (401)');

    // 3d. Movement command in AUTO mode must be rejected
    await dbRequest('PUT', '/smart_clothesline/control/mode', 'AUTO', TRUSTED_LAPTOP_UID);
    await dbRequest('PUT', '/smart_clothesline/device/lastSeen', Date.now(), null, true); // Ensure fresh heartbeat

    res = await dbRequest('PUT', '/smart_clothesline/control/command', 'OPEN', TRUSTED_LAPTOP_UID);
    assert(res.status === 401, 'Command "OPEN" rejected when system is in AUTO mode (401)');

    res = await dbRequest('PUT', '/smart_clothesline/control/command', 'CLOSE', TRUSTED_LAPTOP_UID);
    assert(res.status === 401, 'Command "CLOSE" rejected when system is in AUTO mode (401)');

    // 3e. Movement command in MANUAL mode with fresh heartbeat (< 20s) must be accepted
    await dbRequest('PUT', '/smart_clothesline/control/mode', 'MANUAL', TRUSTED_LAPTOP_UID);
    await dbRequest('PUT', '/smart_clothesline/device/lastSeen', Date.now(), null, true); // Fresh heartbeat

    res = await dbRequest('PUT', '/smart_clothesline/control/command', 'OPEN', TRUSTED_LAPTOP_UID);
    assert(res.status === 200, 'Command "OPEN" accepted in MANUAL mode with fresh heartbeat < 20s (200)');

    res = await dbRequest('PUT', '/smart_clothesline/control/command', 'CLOSE', TRUSTED_LAPTOP_UID);
    assert(res.status === 200, 'Command "CLOSE" accepted in MANUAL mode with fresh heartbeat < 20s (200)');

    res = await dbRequest('PUT', '/smart_clothesline/control/command', 'NONE', TRUSTED_LAPTOP_UID);
    assert(res.status === 401, 'Command "NONE" rejected for owner (Device only) (401)');

    res = await dbRequest('PUT', '/smart_clothesline/control/command', 'UNKNOWN_MOVE', TRUSTED_LAPTOP_UID);
    assert(res.status === 401, 'Invalid command "UNKNOWN_MOVE" rejected (401)');

    // 3f. Movement command in MANUAL mode with stale heartbeat (> 20s, e.g. 25s ago) must be rejected
    await dbRequest('PUT', '/smart_clothesline/device/lastSeen', Date.now() - 25000, null, true);
    res = await dbRequest('PUT', '/smart_clothesline/control/command', 'OPEN', TRUSTED_LAPTOP_UID);
    assert(res.status === 401, 'Movement command REJECTED when heartbeat age > 20s (401)');

    // 3g. Movement command with future heartbeat must be rejected
    await dbRequest('PUT', '/smart_clothesline/device/lastSeen', Date.now() + 60000, null, true);
    res = await dbRequest('PUT', '/smart_clothesline/control/command', 'OPEN', TRUSTED_LAPTOP_UID);
    assert(res.status === 401, 'Movement command REJECTED when heartbeat is in future (401)');

    // Restore fresh heartbeat
    await dbRequest('PUT', '/smart_clothesline/device/lastSeen', Date.now(), null, true);

    // 3h. Telemetry overwrite protection (Owner CANNOT write to hardware paths)
    res = await dbRequest('PUT', '/smart_clothesline/sensor/rainDetected', true, TRUSTED_LAPTOP_UID);
    assert(res.status === 401, 'Approved laptop browser CANNOT write sensor data (Device only) (401)');

    res = await dbRequest('PUT', '/smart_clothesline/servo/position', 95, TRUSTED_LAPTOP_UID);
    assert(res.status === 401, 'Approved laptop browser CANNOT write servo position (Device only) (401)');

    res = await dbRequest('PUT', '/smart_clothesline/device/firmwareVersion', '3.0', TRUSTED_LAPTOP_UID);
    assert(res.status === 401, 'Approved laptop browser CANNOT write device telemetry (Device only) (401)');

    // 3i. Deletion protection for Approved Browser
    res = await dbRequest('DELETE', '/smart_clothesline/control/mode', undefined, TRUSTED_LAPTOP_UID);
    assert(res.status === 401, 'Approved laptop browser CANNOT delete control/mode (401)');

    res = await dbRequest('DELETE', '/smart_clothesline/control/command', undefined, TRUSTED_LAPTOP_UID);
    assert(res.status === 401, 'Approved laptop browser CANNOT delete control/command (401)');

    res = await dbRequest('PUT', '/smart_clothesline/control/mode', null, TRUSTED_LAPTOP_UID);
    assert(res.status === 401, 'Null write to control/mode rejected by newData.exists() (401)');

    res = await dbRequest('DELETE', '/smart_clothesline/control', undefined, TRUSTED_LAPTOP_UID);
    assert(res.status === 401, 'Approved laptop browser CANNOT delete control subtree (401)');

    res = await dbRequest('DELETE', '/smart_clothesline', undefined, TRUSTED_LAPTOP_UID);
    assert(res.status === 401, 'Approved laptop browser CANNOT delete root smart_clothesline (401)');

    // ========================================================================
    console.log(`\n--- 3j. Second Trusted Chrome Browser Profile Tests (${TRUSTED_SECOND_PROFILE_UID}) ---`);
    // ========================================================================
    res = await dbRequest('GET', '/smart_clothesline', undefined, TRUSTED_SECOND_PROFILE_UID);
    assert(res.status === 200, 'Second Chrome profile CAN read /smart_clothesline (200)');

    await dbRequest('PUT', '/smart_clothesline/device/lastSeen', Date.now(), null, true); // Fresh heartbeat
    res = await dbRequest('PUT', '/smart_clothesline/control/mode', 'MANUAL', TRUSTED_SECOND_PROFILE_UID);
    assert(res.status === 200, 'Second Chrome profile CAN write control/mode = "MANUAL" (200)');

    res = await dbRequest('PUT', '/smart_clothesline/control/command', 'OPEN', TRUSTED_SECOND_PROFILE_UID);
    assert(res.status === 200, 'Second Chrome profile CAN write control/command = "OPEN" (200)');

    res = await dbRequest('PUT', '/smart_clothesline/sensor/rainDetected', false, TRUSTED_SECOND_PROFILE_UID);
    assert(res.status === 401, 'Second Chrome profile CANNOT write sensor data (Device only) (401)');

    // ========================================================================
    console.log('\n--- 4. Unregistered Mobile Device Tests (Removed for Now) ---');
    // ========================================================================
    res = await dbRequest('GET', '/smart_clothesline', undefined, UNAPPROVED_MOBILE_UID);
    assert(res.status === 401, 'Unregistered mobile device CANNOT read /smart_clothesline (401)');

    res = await dbRequest('GET', '/smart_clothesline/sensor', undefined, UNAPPROVED_MOBILE_UID);
    assert(res.status === 401, 'Unregistered mobile device CANNOT read sensor data (401)');

    res = await dbRequest('PUT', '/smart_clothesline/control/mode', 'MANUAL', UNAPPROVED_MOBILE_UID);
    assert(res.status === 401, 'Unregistered mobile device CANNOT change control/mode (401)');

    res = await dbRequest('PUT', '/smart_clothesline/control/command', 'OPEN', UNAPPROVED_MOBILE_UID);
    assert(res.status === 401, 'Unregistered mobile device CANNOT issue commands (401)');

    res = await dbRequest('PUT', '/smart_clothesline/sensor/rainDetected', false, UNAPPROVED_MOBILE_UID);
    assert(res.status === 401, 'Unregistered mobile device CANNOT write sensor data (401)');

    // ========================================================================
    console.log(`\n--- 5. ESP32 Hardware Device Tests (${DEVICE_UID}) ---`);
    // ========================================================================
    res = await dbRequest('GET', '/smart_clothesline', undefined, DEVICE_UID);
    assert(res.status === 200, 'ESP32 device CAN read /smart_clothesline (200)');

    // Command acknowledgment
    res = await dbRequest('PUT', '/smart_clothesline/control/command', 'NONE', DEVICE_UID);
    assert(res.status === 200, 'ESP32 device CAN reset control/command to "NONE" upon execution (200)');

    // Command generation forbidden
    res = await dbRequest('PUT', '/smart_clothesline/control/command', 'OPEN', DEVICE_UID);
    assert(res.status === 401, 'ESP32 device CANNOT issue command "OPEN" (401)');

    res = await dbRequest('PUT', '/smart_clothesline/control/command', 'CLOSE', DEVICE_UID);
    assert(res.status === 401, 'ESP32 device CANNOT issue command "CLOSE" (401)');

    res = await dbRequest('PUT', '/smart_clothesline/control/mode', 'AUTO', DEVICE_UID);
    assert(res.status === 401, 'ESP32 device CANNOT change control/mode (Owner only) (401)');

    // ========================================================================
    console.log('\n--- 6. Exact ESP32 V2.4 Combined PATCH Payload with Server Timestamp ---');
    // ========================================================================
    const combinedEsp32Patch = {
      sensor: {
        value: 4095,
        rainDetected: false,
        isDaylight: true,
      },
      servo: {
        position: 180,
        status: 'OPEN',
      },
      device: {
        firmwareVersion: '2.4',
        lastSeen: { '.sv': 'timestamp' },
      },
    };

    res = await dbRequest('PATCH', '/smart_clothesline', combinedEsp32Patch, DEVICE_UID);
    assert(res.status === 200, 'ESP32 combined PATCH with server timestamp { ".sv": "timestamp" } SUCCEEDS (200)');

    // Verify written data
    const readBack = await dbRequest('GET', '/smart_clothesline', undefined, DEVICE_UID);
    assert(
      readBack.status === 200 &&
      readBack.data.sensor.value === 4095 &&
      readBack.data.servo.position === 180 &&
      typeof readBack.data.device.lastSeen === 'number' &&
      Math.abs(readBack.data.device.lastSeen - Date.now()) < 5000,
      'Verified server-generated timestamp is resolved and matches current server time'
    );

    // Reject future heartbeat timestamps
    const futureTimestampPatch = {
      device: {
        firmwareVersion: '2.4',
        lastSeen: Date.now() + 60000, // 60s in future
      },
    };
    res = await dbRequest('PATCH', '/smart_clothesline', futureTimestampPatch, DEVICE_UID);
    assert(res.status === 401, 'PATCH with future heartbeat timestamp REJECTED by newData.val() <= now (401)');

    // Combined PATCH from Approved Browser trying to write hardware data must be rejected
    res = await dbRequest('PATCH', '/smart_clothesline', combinedEsp32Patch, TRUSTED_LAPTOP_UID);
    assert(res.status === 401, 'Combined PATCH from approved browser rejected (Device only) (401)');

    // Combined PATCH from Unapproved Visitor must be rejected
    res = await dbRequest('PATCH', '/smart_clothesline', combinedEsp32Patch, UNAPPROVED_VISITOR_UID);
    assert(res.status === 401, 'Combined PATCH from unapproved visitor rejected (401)');

    // ========================================================================
    console.log('\n--- 7. Correct Servo Position Range Tests (95..180 degrees) ---');
    // ========================================================================
    // Valid positions
    res = await dbRequest('PUT', '/smart_clothesline/servo/position', 95, DEVICE_UID);
    assert(res.status === 200, 'Servo position 95° (minimum protected angle) ACCEPTED (200)');

    res = await dbRequest('PUT', '/smart_clothesline/servo/position', 180, DEVICE_UID);
    assert(res.status === 200, 'Servo position 180° (maximum open angle) ACCEPTED (200)');

    res = await dbRequest('PUT', '/smart_clothesline/servo/position', 135, DEVICE_UID);
    assert(res.status === 200, 'Servo position 135° (mid-angle) ACCEPTED (200)');

    // Invalid positions
    res = await dbRequest('PUT', '/smart_clothesline/servo/position', 94, DEVICE_UID);
    assert(res.status === 401, 'Servo position 94° (below 95°) REJECTED (401)');

    res = await dbRequest('PUT', '/smart_clothesline/servo/position', 90, DEVICE_UID);
    assert(res.status === 401, 'Servo position 90° (below 95°) REJECTED (401)');

    res = await dbRequest('PUT', '/smart_clothesline/servo/position', 181, DEVICE_UID);
    assert(res.status === 401, 'Servo position 181° (above 180°) REJECTED (401)');

    res = await dbRequest('PUT', '/smart_clothesline/servo/status', 'BROKEN_SERVO', DEVICE_UID);
    assert(res.status === 401, 'Rejects invalid servo status string (401)');

    // ========================================================================
    console.log('\n--- 8. Sensor Bounds & Deletion Protection ---');
    // ========================================================================
    res = await dbRequest('PUT', '/smart_clothesline/sensor/value', 5000, DEVICE_UID);
    assert(res.status === 401, 'Rejects sensor/value > 4095 (401)');

    res = await dbRequest('PUT', '/smart_clothesline/sensor/value', -10, DEVICE_UID);
    assert(res.status === 401, 'Rejects sensor/value < 0 (401)');

    // Extraneous keys rejected by $other
    const maliciousSensorPayload = { value: 1024, rainDetected: true, isDaylight: true, forged_key: 'hacked' };
    res = await dbRequest('PUT', '/smart_clothesline/sensor', maliciousSensorPayload, DEVICE_UID);
    assert(res.status === 401, 'Rejects payload with unknown child key via $other (401)');

    // Deletion protection for ESP32
    res = await dbRequest('DELETE', '/smart_clothesline/sensor/value', undefined, DEVICE_UID);
    assert(res.status === 401, 'ESP32 CANNOT delete sensor/value (401)');

    res = await dbRequest('DELETE', '/smart_clothesline/servo/status', undefined, DEVICE_UID);
    assert(res.status === 401, 'ESP32 CANNOT delete servo/status (401)');

    res = await dbRequest('DELETE', '/smart_clothesline/device/lastSeen', undefined, DEVICE_UID);
    assert(res.status === 401, 'ESP32 CANNOT delete device/lastSeen (401)');

    res = await dbRequest('DELETE', '/smart_clothesline/sensor', undefined, DEVICE_UID);
    assert(res.status === 401, 'ESP32 CANNOT delete sensor subtree (401)');

    // Partial payload missing required child (deletion by omission)
    const partialSensorPayload = { value: 1024, rainDetected: true }; // Missing isDaylight
    res = await dbRequest('PUT', '/smart_clothesline/sensor', partialSensorPayload, DEVICE_UID);
    assert(res.status === 401, 'Rejects sensor payload missing required child isDaylight (401)');

    // ========================================================================
    console.log('\n--- 9. FCM Tokens & Notification Events Security Rules (Phase 5) ---');
    // ========================================================================
    const validFcmTokenPayload = {
      token: 'fcm_valid_browser_token_abc123456789',
      enabled: true,
    };

    // 9a. Approved browser can write and read its own tokens
    res = await dbRequest(
      'PUT',
      `/fcm_tokens/${TRUSTED_LAPTOP_UID}/tok_browser_1`,
      validFcmTokenPayload,
      TRUSTED_LAPTOP_UID
    );
    assert(res.status === 200, 'Approved browser CAN register its own FCM token in /fcm_tokens (200)');

    res = await dbRequest('GET', `/fcm_tokens/${TRUSTED_LAPTOP_UID}`, undefined, TRUSTED_LAPTOP_UID);
    assert(res.status === 200, 'Approved browser CAN read its own FCM tokens (200)');

    // 9b. Second approved profile can write its own tokens
    res = await dbRequest(
      'PUT',
      `/fcm_tokens/${TRUSTED_SECOND_PROFILE_UID}/tok_browser_2`,
      validFcmTokenPayload,
      TRUSTED_SECOND_PROFILE_UID
    );
    assert(res.status === 200, 'Second approved browser profile CAN register its own FCM token (200)');

    // 9c. Cross-user token tampering strictly rejected
    res = await dbRequest(
      'PUT',
      `/fcm_tokens/${TRUSTED_SECOND_PROFILE_UID}/tok_malicious`,
      validFcmTokenPayload,
      TRUSTED_LAPTOP_UID
    );
    assert(res.status === 401, 'Approved browser CANNOT write to another user\'s token path (401)');

    res = await dbRequest('GET', `/fcm_tokens/${TRUSTED_SECOND_PROFILE_UID}`, undefined, TRUSTED_LAPTOP_UID);
    assert(res.status === 401, 'Approved browser CANNOT read another user\'s tokens (401)');

    // 9d. Unapproved visitor rejected from FCM tokens
    res = await dbRequest(
      'PUT',
      `/fcm_tokens/${UNAPPROVED_VISITOR_UID}/tok_visitor`,
      validFcmTokenPayload,
      UNAPPROVED_VISITOR_UID
    );
    assert(res.status === 401, 'Unapproved anonymous visitor CANNOT register FCM tokens (401)');

    res = await dbRequest('GET', '/fcm_tokens', undefined, UNAPPROVED_VISITOR_UID);
    assert(res.status === 401, 'Unapproved visitor CANNOT read /fcm_tokens tree (401)');

    // 9e. ESP32 hardware device rejected from FCM tokens
    res = await dbRequest(
      'PUT',
      `/fcm_tokens/${DEVICE_UID}/tok_esp32`,
      validFcmTokenPayload,
      DEVICE_UID
    );
    assert(res.status === 401, 'ESP32 device CANNOT write to /fcm_tokens (401)');

    // 9f. Notification events path completely protected from all client writes
    res = await dbRequest('PUT', '/notification_events/lastRainAlert', { fake: true }, TRUSTED_LAPTOP_UID);
    assert(res.status === 401, 'Client CANNOT write to /notification_events (Server/Admin only) (401)');

    res = await dbRequest('GET', '/notification_events', undefined, TRUSTED_LAPTOP_UID);
    assert(res.status === 401, 'Client CANNOT read /notification_events (Server/Admin only) (401)');

    console.log('\n============================================================');
    console.log(`REAL EMULATOR TESTS COMPLETED: ${passedTests + failedTests}`);
    console.log(`PASSED: ${passedTests}`);
    console.log(`FAILED: ${failedTests}`);
    console.log('============================================================\n');

  } finally {
    emulatorProcess.kill();
    console.log('[Emulator] Process terminated cleanly.');
  }

  if (failedTests > 0) {
    process.exit(1);
  }
}

runTestSuite().catch((err) => {
  console.error('Test suite failed unexpectedly:', err);
  process.exit(1);
});
