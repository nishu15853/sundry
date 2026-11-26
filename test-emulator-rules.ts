/**
 * Firebase Realtime Database Official Emulator Security Test Suite
 * Public Prototype Access Model (Phase 4 Simplified)
 *
 * Runs against the actual Google Firebase Realtime Database Emulator (Java 21 runtime).
 *
 * Verifies:
 * 1. Public Read Access: Unauthenticated clients can read /smart_clothesline.
 * 2. Unauthenticated Write Protection: Writes without authentication strictly rejected (401).
 * 3. Anonymous Web Visitors (any laptop, mobile phone, or incognito tab without pre-approval):
 *    - Can toggle mode (AUTO / MANUAL) with fresh hardware heartbeat (< 20s).
 *    - Mode changes rejected when heartbeat is stale (> 20s) or in future.
 *    - Mode changes rejected with invalid strings or non-string values.
 *    - Can issue OPEN / CLOSE commands in MANUAL mode with fresh heartbeat (< 20s).
 *    - Movement commands rejected in AUTO mode.
 *    - Movement commands rejected when heartbeat is stale (> 20s) or in future.
 *    - Invalid movement commands rejected.
 *    - Command 'NONE' forbidden to web visitors (ESP32 only).
 *    - Telemetry write protection: web visitors CANNOT write to sensor, servo, or device paths.
 *    - Deletion protection: web visitors CANNOT delete fields or subtrees.
 * 4. Multi-Device Compatibility:
 *    - Multiple random anonymous identities (laptop, phone, incognito) operate seamlessly without manual whitelist approval.
 * 5. ESP32 Hardware Device (sslZkQtF0Cb8IA8Hgx5PhGWdkeG2):
 *    - Reset command to 'NONE' allowed upon execution.
 *    - Generating commands ('OPEN', 'CLOSE') forbidden.
 *    - Changing operating mode forbidden.
 *    - Sensor, servo, and device telemetry writes allowed.
 *    - Exact ESP32 V2.4 combined PATCH payload with server timestamp succeeds.
 *    - Future heartbeat timestamps strictly rejected.
 *    - Strict servo position range (95..180 degrees) enforced.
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

const DEVICE_UID = 'sslZkQtF0Cb8IA8Hgx5PhGWdkeG2';

// Arbitrary anonymous identities (simulating random visitors, phones, incognito tabs)
const ANON_LAPTOP_VISITOR = 'anon_laptop_visitor_random_101';
const ANON_MOBILE_PHONE_VISITOR = 'anon_mobile_phone_safari_202';
const ANON_INCOGNITO_TAB_VISITOR = 'anon_incognito_tab_browser_303';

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
  console.log('=== SUNDRY PUBLIC PROTOTYPE FIREBASE EMULATOR SECURITY TEST SUITE ===');
  console.log('Access Model: Public Read + Anonymous Control + Dedicated ESP32 Telemetry\n');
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
    for (let i = 0; i < 60; i++) {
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
      throw new Error('Emulator failed to become ready within 24 seconds');
    }
    console.log(`[Emulator] Online and listening on ${EMULATOR_URL}.\n`);

    // 1. Read and install database.rules.json directly into emulator
    const rulesSource = readFileSync(join(process.cwd(), 'database.rules.json'), 'utf-8');

    // Verify no placeholders remain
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
    console.log('--- 1. Public Read & Unauthenticated Write Protection ---');
    // ========================================================================
    // Public read allows web dashboard to load immediately for anyone
    let res = await dbRequest('GET', '/smart_clothesline', undefined, null);
    assert(res.status === 200, 'Public unauthenticated GET /smart_clothesline SUCCEEDS (200)');

    res = await dbRequest('GET', '/smart_clothesline/sensor', undefined, null);
    assert(res.status === 200 && res.data.value === 2048, 'Public unauthenticated GET /sensor SUCCEEDS (200)');

    res = await dbRequest('GET', '/smart_clothesline/device', undefined, null);
    assert(res.status === 200 && res.data.firmwareVersion === '2.4', 'Public unauthenticated GET /device SUCCEEDS (200)');

    // Unauthenticated writes strictly blocked (must have anonymous auth session)
    res = await dbRequest('PUT', '/smart_clothesline/control/command', 'OPEN', null);
    assert(res.status === 401, 'Unauthenticated PUT command = OPEN rejected (401)');

    res = await dbRequest('PUT', '/smart_clothesline/control/mode', 'AUTO', null);
    assert(res.status === 401, 'Unauthenticated PUT mode = AUTO rejected (401)');

    res = await dbRequest('PUT', '/smart_clothesline/sensor/rainDetected', true, null);
    assert(res.status === 401, 'Unauthenticated PUT sensor/rainDetected rejected (401)');

    res = await dbRequest('DELETE', '/smart_clothesline/control/command', undefined, null);
    assert(res.status === 401, 'Unauthenticated DELETE command rejected (401)');

    // ========================================================================
    console.log('\n--- 2. Anonymous Web Visitor Control & Heartbeat Validation ---');
    // ========================================================================
    // 2a. Mode changes with fresh heartbeat (< 20s)
    await dbRequest('PUT', '/smart_clothesline/device/lastSeen', Date.now(), null, true); // Fresh heartbeat
    res = await dbRequest('PUT', '/smart_clothesline/control/mode', 'AUTO', ANON_LAPTOP_VISITOR);
    assert(res.status === 200, 'Anonymous visitor CAN write control/mode = "AUTO" with fresh heartbeat (200)');

    res = await dbRequest('PUT', '/smart_clothesline/control/mode', 'MANUAL', ANON_LAPTOP_VISITOR);
    assert(res.status === 200, 'Anonymous visitor CAN write control/mode = "MANUAL" with fresh heartbeat (200)');

    // 2b. Mode changes with stale heartbeat (> 20s) rejected
    const staleHeartbeat25s = Date.now() - 25000;
    await dbRequest('PUT', '/smart_clothesline/device/lastSeen', staleHeartbeat25s, null, true);
    res = await dbRequest('PUT', '/smart_clothesline/control/mode', 'AUTO', ANON_LAPTOP_VISITOR);
    assert(res.status === 401, 'Mode change REJECTED when heartbeat age > 20s (401)');

    // 2c. Mode changes with future heartbeat rejected
    const futureHeartbeat = Date.now() + 60000;
    await dbRequest('PUT', '/smart_clothesline/device/lastSeen', futureHeartbeat, null, true);
    res = await dbRequest('PUT', '/smart_clothesline/control/mode', 'AUTO', ANON_LAPTOP_VISITOR);
    assert(res.status === 401, 'Mode change REJECTED when heartbeat timestamp is in future (401)');

    // Restore fresh heartbeat
    await dbRequest('PUT', '/smart_clothesline/device/lastSeen', Date.now(), null, true);

    res = await dbRequest('PUT', '/smart_clothesline/control/mode', 'INVALID_OVERRIDE', ANON_LAPTOP_VISITOR);
    assert(res.status === 401, 'Anonymous visitor CANNOT write invalid mode string (401)');

    res = await dbRequest('PUT', '/smart_clothesline/control/mode', 999, ANON_LAPTOP_VISITOR);
    assert(res.status === 401, 'Anonymous visitor CANNOT write numeric mode (401)');

    // 2d. Movement command in AUTO mode must be rejected
    await dbRequest('PUT', '/smart_clothesline/control/mode', 'AUTO', ANON_LAPTOP_VISITOR);
    await dbRequest('PUT', '/smart_clothesline/device/lastSeen', Date.now(), null, true);

    res = await dbRequest('PUT', '/smart_clothesline/control/command', 'OPEN', ANON_LAPTOP_VISITOR);
    assert(res.status === 401, 'Command "OPEN" rejected when system is in AUTO mode (401)');

    res = await dbRequest('PUT', '/smart_clothesline/control/command', 'CLOSE', ANON_LAPTOP_VISITOR);
    assert(res.status === 401, 'Command "CLOSE" rejected when system is in AUTO mode (401)');

    // 2e. Movement command in MANUAL mode with fresh heartbeat (< 20s) must be accepted
    await dbRequest('PUT', '/smart_clothesline/control/mode', 'MANUAL', ANON_LAPTOP_VISITOR);
    await dbRequest('PUT', '/smart_clothesline/device/lastSeen', Date.now(), null, true);

    res = await dbRequest('PUT', '/smart_clothesline/control/command', 'OPEN', ANON_LAPTOP_VISITOR);
    assert(res.status === 200, 'Command "OPEN" accepted in MANUAL mode with fresh heartbeat < 20s (200)');

    res = await dbRequest('PUT', '/smart_clothesline/control/command', 'CLOSE', ANON_LAPTOP_VISITOR);
    assert(res.status === 200, 'Command "CLOSE" accepted in MANUAL mode with fresh heartbeat < 20s (200)');

    res = await dbRequest('PUT', '/smart_clothesline/control/command', 'NONE', ANON_LAPTOP_VISITOR);
    assert(res.status === 401, 'Command "NONE" rejected for web visitor (Device only) (401)');

    res = await dbRequest('PUT', '/smart_clothesline/control/command', 'UNKNOWN_MOVE', ANON_LAPTOP_VISITOR);
    assert(res.status === 401, 'Invalid command "UNKNOWN_MOVE" rejected (401)');

    // 2f. Movement command with stale heartbeat rejected
    await dbRequest('PUT', '/smart_clothesline/device/lastSeen', Date.now() - 25000, null, true);
    res = await dbRequest('PUT', '/smart_clothesline/control/command', 'OPEN', ANON_LAPTOP_VISITOR);
    assert(res.status === 401, 'Movement command REJECTED when heartbeat age > 20s (401)');

    // 2g. Movement command with future heartbeat rejected
    await dbRequest('PUT', '/smart_clothesline/device/lastSeen', Date.now() + 60000, null, true);
    res = await dbRequest('PUT', '/smart_clothesline/control/command', 'OPEN', ANON_LAPTOP_VISITOR);
    assert(res.status === 401, 'Movement command REJECTED when heartbeat is in future (401)');

    // Restore fresh heartbeat
    await dbRequest('PUT', '/smart_clothesline/device/lastSeen', Date.now(), null, true);

    // 2h. Telemetry overwrite protection (Web visitors CANNOT write hardware data)
    res = await dbRequest('PUT', '/smart_clothesline/sensor/rainDetected', true, ANON_LAPTOP_VISITOR);
    assert(res.status === 401, 'Anonymous visitor CANNOT write sensor data (Device only) (401)');

    res = await dbRequest('PUT', '/smart_clothesline/servo/position', 95, ANON_LAPTOP_VISITOR);
    assert(res.status === 401, 'Anonymous visitor CANNOT write servo position (Device only) (401)');

    res = await dbRequest('PUT', '/smart_clothesline/device/firmwareVersion', '3.0', ANON_LAPTOP_VISITOR);
    assert(res.status === 401, 'Anonymous visitor CANNOT write device telemetry (Device only) (401)');

    // 2i. Deletion protection for Anonymous Visitor
    res = await dbRequest('DELETE', '/smart_clothesline/control/mode', undefined, ANON_LAPTOP_VISITOR);
    assert(res.status === 401, 'Anonymous visitor CANNOT delete control/mode (401)');

    res = await dbRequest('DELETE', '/smart_clothesline/control/command', undefined, ANON_LAPTOP_VISITOR);
    assert(res.status === 401, 'Anonymous visitor CANNOT delete control/command (401)');

    res = await dbRequest('PUT', '/smart_clothesline/control/mode', null, ANON_LAPTOP_VISITOR);
    assert(res.status === 401, 'Null write to control/mode rejected by newData.exists() (401)');

    res = await dbRequest('DELETE', '/smart_clothesline/control', undefined, ANON_LAPTOP_VISITOR);
    assert(res.status === 401, 'Anonymous visitor CANNOT delete control subtree (401)');

    res = await dbRequest('DELETE', '/smart_clothesline', undefined, ANON_LAPTOP_VISITOR);
    assert(res.status === 401, 'Anonymous visitor CANNOT delete root smart_clothesline (401)');

    // ========================================================================
    console.log('\n--- 3. Multi-Device Compatibility (No Manual Whitelist Needed) ---');
    // ========================================================================
    // Phone Visitor
    await dbRequest('PUT', '/smart_clothesline/device/lastSeen', Date.now(), null, true);
    res = await dbRequest('PUT', '/smart_clothesline/control/command', 'OPEN', ANON_MOBILE_PHONE_VISITOR);
    assert(res.status === 200, 'Mobile phone visitor operates clothesline without manual UID approval (200)');

    res = await dbRequest('PUT', '/smart_clothesline/sensor/rainDetected', true, ANON_MOBILE_PHONE_VISITOR);
    assert(res.status === 401, 'Mobile phone visitor CANNOT tamper with sensor data (401)');

    // Incognito Tab Visitor
    res = await dbRequest('PUT', '/smart_clothesline/control/command', 'CLOSE', ANON_INCOGNITO_TAB_VISITOR);
    assert(res.status === 200, 'Incognito tab visitor operates clothesline without manual UID approval (200)');

    res = await dbRequest('PUT', '/smart_clothesline/device/lastSeen', Date.now() + 5000, ANON_INCOGNITO_TAB_VISITOR);
    assert(res.status === 401, 'Incognito tab visitor CANNOT tamper with heartbeat (401)');

    // ========================================================================
    console.log(`\n--- 4. ESP32 Hardware Device Tests (${DEVICE_UID}) ---`);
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
    console.log('\n--- 5. Exact ESP32 V2.4 Combined PATCH Payload with Server Timestamp ---');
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
        lastSeen: Date.now() + 60000,
      },
    };
    res = await dbRequest('PATCH', '/smart_clothesline', futureTimestampPatch, DEVICE_UID);
    assert(res.status === 401, 'PATCH with future heartbeat timestamp REJECTED by newData.val() <= now (401)');

    // Combined PATCH from anonymous web visitor must be rejected
    res = await dbRequest('PATCH', '/smart_clothesline', combinedEsp32Patch, ANON_LAPTOP_VISITOR);
    assert(res.status === 401, 'Combined PATCH from anonymous visitor rejected (Device only) (401)');

    // ========================================================================
    console.log('\n--- 6. Correct Servo Position Range Tests (95..180 degrees) ---');
    // ========================================================================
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
    console.log('\n--- 7. Sensor Bounds & Deletion Protection ---');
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
    const partialSensorPayload = { value: 1024, rainDetected: true };
    res = await dbRequest('PUT', '/smart_clothesline/sensor', partialSensorPayload, DEVICE_UID);
    assert(res.status === 401, 'Rejects sensor payload missing required child isDaylight (401)');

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
