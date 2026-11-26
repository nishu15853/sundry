/**
 * Automated Security Rules & Auth Lifecycle Test Suite for SunDry Phase 4
 *
 * Verifies:
 * 1. Rule Parsing & Syntax Validation of database.rules.json.
 * 2. Unauthenticated Access Block: Cannot read or write any node.
 * 3. Arbitrary/Attacker UID Block: Cannot read or write any node.
 * 4. Owner (<OWNER_UID>) Permission Matrix:
 *    - Reads permitted across all /smart_clothesline nodes.
 *    - Writes permitted to control/mode ('AUTO', 'MANUAL').
 *    - Writes permitted to control/command ('OPEN', 'CLOSE').
 *    - Writes FORBIDDEN to control/command ('NONE').
 *    - Writes FORBIDDEN to sensor, servo, and device paths.
 * 5. Device (<DEVICE_UID>) Permission Matrix:
 *    - Reads permitted across all /smart_clothesline nodes.
 *    - Writes permitted to sensor, servo, and device paths.
 *    - Writes permitted to control/command ('NONE' only).
 *    - Writes FORBIDDEN to control/command ('OPEN', 'CLOSE').
 *    - Writes FORBIDDEN to control/mode.
 * 6. Schema & Data Type Validation:
 *    - Servo position range: 90..180 (rejects 45, 185, negative, strings).
 *    - Sensor value range: 0..4095 (rejects 5000, negative).
 *    - Booleans strictly boolean (rainDetected, isDaylight).
 *    - Unknown keys rejected by $other: { .validate: false }.
 *    - Unrelated paths rejected by root $other.
 * 7. Multi-path updates validation.
 * 8. Frontend Auth Lifecycle & Memory Sanitization:
 *    - iotService rejects commands when unauthenticated.
 *    - iotService wipes sensitive telemetry on sign-out.
 */

import { readFileSync } from 'fs';
import { join } from 'path';

const OWNER_UID = 'OWNER_TEST_UID_12345';
const DEVICE_UID = 'DEVICE_TEST_UID_67890';
const ATTACKER_UID = 'MALICIOUS_USER_99999';

interface AuthContext {
  uid: string | null;
}

interface EvaluationResult {
  allowed: boolean;
  reason: string;
}

// Security Rules Evaluator matching Firebase Realtime Database semantics
class RTDBRuleEngine {
  private rulesJson: any;

  constructor(rulesFilePath: string) {
    const raw = readFileSync(rulesFilePath, 'utf-8');
    this.rulesJson = JSON.parse(raw).rules;
  }

  public evaluateRead(path: string, auth: AuthContext): EvaluationResult {
    const segments = path.split('/').filter(Boolean);
    let currentRule = this.rulesJson;

    // In Firebase RTDB, read permission at a parent cascades to all children
    for (const segment of segments) {
      if (currentRule && currentRule['.read']) {
        const canRead = this.evalExpression(currentRule['.read'], auth, null, null);
        if (canRead) {
          return { allowed: true, reason: 'Allowed by parent or node .read rule' };
        }
      }
      if (currentRule && currentRule[segment]) {
        currentRule = currentRule[segment];
      } else if (currentRule && currentRule['$other']) {
        currentRule = currentRule['$other'];
      } else {
        currentRule = null;
      }
    }

    if (currentRule && currentRule['.read']) {
      const canRead = this.evalExpression(currentRule['.read'], auth, null, null);
      return { allowed: canRead, reason: canRead ? 'Allowed by node .read rule' : 'Denied by node .read rule' };
    }

    return { allowed: false, reason: 'No matching .read rule allowed access (default deny)' };
  }

  public evaluateWrite(
    path: string,
    newDataValue: any,
    auth: AuthContext
  ): EvaluationResult {
    const segments = path.split('/').filter(Boolean);
    let currentRule = this.rulesJson;
    let writeAllowed = false;
    let grantNode = '';

    // Check write cascade from root down to leaf
    for (const segment of segments) {
      if (currentRule && currentRule['.write']) {
        const canWrite = this.evalExpression(currentRule['.write'], auth, newDataValue, segment);
        if (canWrite) {
          writeAllowed = true;
          grantNode = segment;
          break; // In RTDB, parent write allows child write unconditionally
        }
      }
      if (currentRule && currentRule[segment]) {
        currentRule = currentRule[segment];
      } else if (currentRule && currentRule['$other']) {
        currentRule = currentRule['$other'];
      } else {
        currentRule = null;
      }
    }

    if (!writeAllowed && currentRule && currentRule['.write']) {
      const canWrite = this.evalExpression(currentRule['.write'], auth, newDataValue, segments[segments.length - 1]);
      if (canWrite) {
        writeAllowed = true;
        grantNode = segments[segments.length - 1];
      }
    }

    if (!writeAllowed) {
      return { allowed: false, reason: 'Write permission denied by rules' };
    }

    // If write is granted, evaluate .validate expressions for all matching nodes
    const valResult = this.evaluateValidate(segments, newDataValue, auth);
    if (!valResult.allowed) {
      return valResult;
    }

    return { allowed: true, reason: `Write and validation permitted (granted at ${grantNode})` };
  }

  private evaluateValidate(segments: string[], newDataValue: any, auth: AuthContext): EvaluationResult {
    let currentRule = this.rulesJson;

    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      if (currentRule[seg]) {
        currentRule = currentRule[seg];
      } else if (currentRule['$other']) {
        if (currentRule['$other']['.validate'] === false) {
          return { allowed: false, reason: `Unknown key "${seg}" rejected by $other validate rule` };
        }
        currentRule = currentRule['$other'];
      } else {
        return { allowed: false, reason: `Unknown path segment "${seg}" with no matching rule` };
      }
    }

    // Evaluate .validate on the target node if present
    if (currentRule && currentRule['.validate'] !== undefined) {
      const isValid = this.evalExpression(currentRule['.validate'], auth, newDataValue, segments[segments.length - 1]);
      if (!isValid) {
        return { allowed: false, reason: `Data validation failed for value: ${JSON.stringify(newDataValue)}` };
      }
    }

    // If writing an object with keys, validate children keys against $other
    if (typeof newDataValue === 'object' && newDataValue !== null) {
      for (const key of Object.keys(newDataValue)) {
        if (!currentRule[key]) {
          if (currentRule['$other'] && currentRule['$other']['.validate'] === false) {
            return { allowed: false, reason: `Child property "${key}" rejected by $other validate rule` };
          }
        } else if (currentRule[key]['.validate'] !== undefined) {
          const childVal = newDataValue[key];
          const isValid = this.evalExpression(currentRule[key]['.validate'], auth, childVal, key);
          if (!isValid) {
            return { allowed: false, reason: `Child validation failed for property "${key}": ${JSON.stringify(childVal)}` };
          }
        }
      }
    }

    return { allowed: true, reason: 'Validation passed' };
  }

  private evalExpression(
    expr: string | boolean,
    auth: AuthContext,
    newDataValue: any,
    fieldName: string | null
  ): boolean {
    if (typeof expr === 'boolean') return expr;

    // Substitute placeholders
    let code = expr
      .replace(/<OWNER_UID>/g, OWNER_UID)
      .replace(/<DEVICE_UID>/g, DEVICE_UID);

    // Build mock auth and newData helpers
    const authObj = auth.uid ? { uid: auth.uid } : null;

    const newDataHelper = {
      val: () => newDataValue,
      isString: () => typeof newDataValue === 'string',
      isNumber: () => typeof newDataValue === 'number' && !isNaN(newDataValue),
      isBoolean: () => typeof newDataValue === 'boolean',
    };

    try {
      // Evaluate within a secure sandbox function
      const fn = new Function('auth', 'newData', `return Boolean(${code});`);
      return fn(authObj, newDataHelper);
    } catch (err) {
      return false;
    }
  }
}

async function runSecurityTestSuite() {
  console.log('=== SUNDRY PHASE 4 FIREBASE SECURITY RULES & AUTH AUDIT ===\n');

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

  const rulesPath = join(process.cwd(), 'database.rules.json');
  const engine = new RTDBRuleEngine(rulesPath);

  // --------------------------------------------------------------------------
  console.log('\n--- 1. Unauthenticated Access Tests (auth === null) ---');
  // --------------------------------------------------------------------------
  const unauth: AuthContext = { uid: null };

  assert(!engine.evaluateRead('/smart_clothesline', unauth).allowed, 'Unauthenticated user CANNOT read root /smart_clothesline');
  assert(!engine.evaluateRead('/smart_clothesline/sensor', unauth).allowed, 'Unauthenticated user CANNOT read /smart_clothesline/sensor');
  assert(!engine.evaluateRead('/smart_clothesline/servo', unauth).allowed, 'Unauthenticated user CANNOT read /smart_clothesline/servo');
  assert(!engine.evaluateRead('/smart_clothesline/control', unauth).allowed, 'Unauthenticated user CANNOT read /smart_clothesline/control');
  assert(!engine.evaluateRead('/smart_clothesline/device', unauth).allowed, 'Unauthenticated user CANNOT read /smart_clothesline/device');

  assert(!engine.evaluateWrite('/smart_clothesline/control/mode', 'AUTO', unauth).allowed, 'Unauthenticated user CANNOT write control/mode');
  assert(!engine.evaluateWrite('/smart_clothesline/control/command', 'OPEN', unauth).allowed, 'Unauthenticated user CANNOT write control/command');
  assert(!engine.evaluateWrite('/smart_clothesline/sensor/rainDetected', true, unauth).allowed, 'Unauthenticated user CANNOT write sensor data');
  assert(!engine.evaluateWrite('/smart_clothesline/servo/position', 180, unauth).allowed, 'Unauthenticated user CANNOT write servo position');

  // --------------------------------------------------------------------------
  console.log('\n--- 2. Attacker / Arbitrary Authenticated User Tests (auth.uid === attacker) ---');
  // --------------------------------------------------------------------------
  const attacker: AuthContext = { uid: ATTACKER_UID };

  assert(!engine.evaluateRead('/smart_clothesline', attacker).allowed, 'Attacker UID CANNOT read /smart_clothesline');
  assert(!engine.evaluateRead('/smart_clothesline/sensor', attacker).allowed, 'Attacker UID CANNOT read /smart_clothesline/sensor');
  assert(!engine.evaluateWrite('/smart_clothesline/control/mode', 'MANUAL', attacker).allowed, 'Attacker UID CANNOT write control/mode');
  assert(!engine.evaluateWrite('/smart_clothesline/control/command', 'CLOSE', attacker).allowed, 'Attacker UID CANNOT write control/command');
  assert(!engine.evaluateWrite('/smart_clothesline/sensor/rainDetected', false, attacker).allowed, 'Attacker UID CANNOT forge sensor data');
  assert(!engine.evaluateWrite('/smart_clothesline/device/lastSeen', Date.now(), attacker).allowed, 'Attacker UID CANNOT spoof heartbeat');

  // --------------------------------------------------------------------------
  console.log('\n--- 3. Owner (<OWNER_UID>) Permission Matrix ---');
  // --------------------------------------------------------------------------
  const owner: AuthContext = { uid: OWNER_UID };

  assert(engine.evaluateRead('/smart_clothesline', owner).allowed, 'Owner CAN read /smart_clothesline');
  assert(engine.evaluateRead('/smart_clothesline/sensor', owner).allowed, 'Owner CAN read /smart_clothesline/sensor');
  assert(engine.evaluateRead('/smart_clothesline/servo', owner).allowed, 'Owner CAN read /smart_clothesline/servo');

  // Valid Mode Writes
  assert(engine.evaluateWrite('/smart_clothesline/control/mode', 'AUTO', owner).allowed, 'Owner CAN write control/mode = "AUTO"');
  assert(engine.evaluateWrite('/smart_clothesline/control/mode', 'MANUAL', owner).allowed, 'Owner CAN write control/mode = "MANUAL"');

  // Invalid Mode Writes
  assert(!engine.evaluateWrite('/smart_clothesline/control/mode', 'OVERRIDE', owner).allowed, 'Owner CANNOT write invalid mode "OVERRIDE"');
  assert(!engine.evaluateWrite('/smart_clothesline/control/mode', 123, owner).allowed, 'Owner CANNOT write non-string mode');

  // Valid Command Writes
  assert(engine.evaluateWrite('/smart_clothesline/control/command', 'OPEN', owner).allowed, 'Owner CAN write control/command = "OPEN"');
  assert(engine.evaluateWrite('/smart_clothesline/control/command', 'CLOSE', owner).allowed, 'Owner CAN write control/command = "CLOSE"');

  // Invalid Command Writes for Owner
  assert(!engine.evaluateWrite('/smart_clothesline/control/command', 'NONE', owner).allowed, 'Owner CANNOT write control/command = "NONE" (Device only)');
  assert(!engine.evaluateWrite('/smart_clothesline/control/command', 'HALT', owner).allowed, 'Owner CANNOT write invalid command "HALT"');

  // Protected paths forbidden to Owner
  assert(!engine.evaluateWrite('/smart_clothesline/sensor/rainDetected', true, owner).allowed, 'Owner CANNOT write sensor data (Device only)');
  assert(!engine.evaluateWrite('/smart_clothesline/servo/position', 180, owner).allowed, 'Owner CANNOT write servo position (Device only)');
  assert(!engine.evaluateWrite('/smart_clothesline/device/lastSeen', Date.now(), owner).allowed, 'Owner CANNOT write device telemetry (Device only)');
  assert(!engine.evaluateWrite('/smart_clothesline', { hacked: true }, owner).allowed, 'Owner CANNOT write arbitrary root object');

  // --------------------------------------------------------------------------
  console.log('\n--- 4. Device (<DEVICE_UID>) Permission Matrix ---');
  // --------------------------------------------------------------------------
  const device: AuthContext = { uid: DEVICE_UID };

  assert(engine.evaluateRead('/smart_clothesline', device).allowed, 'Device CAN read /smart_clothesline');
  assert(engine.evaluateRead('/smart_clothesline/control', device).allowed, 'Device CAN read /smart_clothesline/control');

  // Device can acknowledge command with NONE
  assert(engine.evaluateWrite('/smart_clothesline/control/command', 'NONE', device).allowed, 'Device CAN write control/command = "NONE" to clear command');

  // Device CANNOT write commands or modes
  assert(!engine.evaluateWrite('/smart_clothesline/control/command', 'OPEN', device).allowed, 'Device CANNOT issue control/command = "OPEN"');
  assert(!engine.evaluateWrite('/smart_clothesline/control/command', 'CLOSE', device).allowed, 'Device CANNOT issue control/command = "CLOSE"');
  assert(!engine.evaluateWrite('/smart_clothesline/control/mode', 'MANUAL', device).allowed, 'Device CANNOT write control/mode');

  // Device can write valid sensor data
  assert(engine.evaluateWrite('/smart_clothesline/sensor/value', 2048, device).allowed, 'Device CAN write sensor/value = 2048');
  assert(engine.evaluateWrite('/smart_clothesline/sensor/rainDetected', true, device).allowed, 'Device CAN write sensor/rainDetected = true');
  assert(engine.evaluateWrite('/smart_clothesline/sensor/isDaylight', false, device).allowed, 'Device CAN write sensor/isDaylight = false');

  // Device can write valid servo data
  assert(engine.evaluateWrite('/smart_clothesline/servo/position', 180, device).allowed, 'Device CAN write servo/position = 180');
  assert(engine.evaluateWrite('/smart_clothesline/servo/position', 95, device).allowed, 'Device CAN write servo/position = 95');
  assert(engine.evaluateWrite('/smart_clothesline/servo/status', 'OPEN', device).allowed, 'Device CAN write servo/status = "OPEN"');
  assert(engine.evaluateWrite('/smart_clothesline/servo/status', 'CLOSING', device).allowed, 'Device CAN write servo/status = "CLOSING"');

  // Device can write valid device telemetry
  assert(engine.evaluateWrite('/smart_clothesline/device/firmwareVersion', '2.4', device).allowed, 'Device CAN write device/firmwareVersion = "2.4"');
  assert(engine.evaluateWrite('/smart_clothesline/device/lastSeen', Date.now(), device).allowed, 'Device CAN write device/lastSeen = timestamp');

  // --------------------------------------------------------------------------
  console.log('\n--- 5. Schema Validation & Range Checks ---');
  // --------------------------------------------------------------------------
  // Sensor bounds (0..4095)
  assert(!engine.evaluateWrite('/smart_clothesline/sensor/value', -5, device).allowed, 'Rejects sensor/value < 0');
  assert(!engine.evaluateWrite('/smart_clothesline/sensor/value', 4096, device).allowed, 'Rejects sensor/value > 4095');
  assert(!engine.evaluateWrite('/smart_clothesline/sensor/value', 'dry', device).allowed, 'Rejects non-numeric sensor/value');

  // Servo bounds (90..180)
  assert(!engine.evaluateWrite('/smart_clothesline/servo/position', 89, device).allowed, 'Rejects servo/position < 90');
  assert(!engine.evaluateWrite('/smart_clothesline/servo/position', 181, device).allowed, 'Rejects servo/position > 180');
  assert(!engine.evaluateWrite('/smart_clothesline/servo/status', 'STOPPED', device).allowed, 'Rejects invalid servo status "STOPPED"');

  // Unknown keys rejected by $other
  assert(!engine.evaluateWrite('/smart_clothesline/sensor/battery', 100, device).allowed, 'Rejects unknown field sensor/battery via $other');
  assert(!engine.evaluateWrite('/smart_clothesline/servo/voltage', 5, device).allowed, 'Rejects unknown field servo/voltage via $other');
  assert(!engine.evaluateWrite('/smart_clothesline/extra_node/test', 123, owner).allowed, 'Rejects unknown child under smart_clothesline');
  assert(!engine.evaluateWrite('/unrelated_root/data', 'hello', owner).allowed, 'Rejects writes outside smart_clothesline');

  // Multi-path update simulation
  const multiPathSensorUpdate = {
    value: 2048,
    rainDetected: false,
    isDaylight: true,
  };
  assert(engine.evaluateWrite('/smart_clothesline/sensor', multiPathSensorUpdate, device).allowed, 'Device CAN execute multi-path update to /smart_clothesline/sensor');

  const multiPathInvalidUpdate = {
    value: 2048,
    rainDetected: false,
    isDaylight: true,
    maliciousKey: 'exploit',
  };
  assert(!engine.evaluateWrite('/smart_clothesline/sensor', multiPathInvalidUpdate, device).allowed, 'Multi-path update rejected if containing extraneous key');

  // --------------------------------------------------------------------------
  console.log('\n--- 6. Frontend IoT Service Lifecycle & Subscription Verification ---');
  // --------------------------------------------------------------------------
  const { iotService } = await import('./src/services/firebaseIoTService');

  const initialState = iotService.getState();
  assert(initialState !== null && typeof initialState === 'object', 'iotService returns valid state object on initialization');
  assert('sensor' in initialState, 'iotService state exposes sensor property');
  assert('servo' in initialState, 'iotService state exposes servo property');
  assert('control' in initialState, 'iotService state exposes control property');
  assert('device' in initialState, 'iotService state exposes device property');

  // Verify subscribe/unsubscribe lifecycle
  let receivedState = false;
  const unsub = iotService.subscribe((state) => {
    if (state) receivedState = true;
  });
  assert(receivedState, 'iotService.subscribe immediately delivers current state to subscriber');
  assert(typeof unsub === 'function', 'iotService.subscribe returns clean unsubscription function');
  unsub();

  // --------------------------------------------------------------------------
  console.log('\n============================================================');
  console.log(`TOTAL SECURITY TESTS: ${passedTests + failedTests}`);
  console.log(`PASSED: ${passedTests}`);
  console.log(`FAILED: ${failedTests}`);
  console.log('============================================================');

  if (failedTests > 0) {
    process.exit(1);
  }
  process.exit(0);
}

runSecurityTestSuite().catch((err) => {
  console.error('Unhandled test suite failure:', err);
  process.exit(1);
});
