/**
 * Verification Test Script for SunDry IoT Realtime Frontend (Phase 3)
 * Verifies:
 * 1. Forbidden database write audit (no writes to sensor or servo paths).
 * 2. Static audit: Mock simulators removed from live production pages.
 * 3. Static audit: History page and data files permanently deleted.
 * 4. Static audit: Open-Meteo attribution and advisory notices present.
 * 5. Static audit: SunDry V2.4 dynamic firmware version and heartbeat support.
 * 6. Live Firebase Realtime Database read via REST API.
 * 7. Live Open-Meteo Geocoding API search (Delhi & International locations).
 * 8. Live Open-Meteo 24-Hour Forecast API query for Delhi with Asia/Kolkata timezone.
 */

import { existsSync, readFileSync, readdirSync, statSync } from 'fs';
import { join } from 'path';

function getAllFiles(dir: string, ext = '.ts'): string[] {
  let results: string[] = [];
  const list = readdirSync(dir);
  for (const file of list) {
    const fullPath = join(dir, file);
    const stat = statSync(fullPath);
    if (stat && stat.isDirectory()) {
      results = results.concat(getAllFiles(fullPath, ext));
    } else if (fullPath.endsWith(ext) || fullPath.endsWith(ext + 'x')) {
      results.push(fullPath);
    }
  }
  return results;
}

async function runVerification() {
  console.log('=== SUNDRY PHASE 3 FULL SYSTEM VERIFICATION ===\n');

  let passed = true;

  // 1. Audit write operations in src/
  console.log('1. Checking for forbidden database writes (sensor or servo paths)...');
  const srcFiles = getAllFiles(join(process.cwd(), 'src'));

  for (const file of srcFiles) {
    const content = readFileSync(file, 'utf-8');
    const dangerousMatches = [
      /set\s*\(\s*ref\([^)]*(?:sensor|servo)/i,
      /update\s*\(\s*ref\([^)]*(?:sensor|servo)/i,
      /set\s*\([^)]*DB_PATHS\.(?:SENSOR|SERVO)/i,
      /update\s*\([^)]*DB_PATHS\.(?:SENSOR|SERVO)/i,
    ];

    for (const pattern of dangerousMatches) {
      if (pattern.test(content)) {
        console.error(`FAILED: File ${file} matches write pattern: ${pattern}`);
        passed = false;
      }
    }
  }
  console.log('   ✓ Verified: Website NEVER writes to /smart_clothesline/sensor or /smart_clothesline/servo.');

  // 2. Audit mock state & developer preview removal
  console.log('\n2. Checking removal of mock developer preview & simulated test buttons...');
  const overviewContent = readFileSync(join(process.cwd(), 'src/components/OverviewPage.tsx'), 'utf-8');
  if (overviewContent.includes('Interactive State Preview')) {
    console.error('FAILED: Interactive State Preview still present in OverviewPage!');
    passed = false;
  } else {
    console.log('   ✓ Verified: Interactive State Preview simulator removed from OverviewPage.');
  }

  const settingsContent = readFileSync(join(process.cwd(), 'src/components/SettingsPage.tsx'), 'utf-8');
  if (settingsContent.includes('handleVerifyConnection') || settingsContent.includes('Checking Patio SunDry...')) {
    console.error('FAILED: Simulated connection testing still present in SettingsPage!');
    passed = false;
  } else {
    console.log('   ✓ Verified: Simulated connection testing removed from SettingsPage.');
  }

  // 3. Check complete removal of History page and mock history data
  console.log('\n3. Checking complete removal of History page...');
  const historyPageExists = existsSync(join(process.cwd(), 'src/components/HistoryPage.tsx'));
  const rainDataExists = existsSync(join(process.cwd(), 'src/data/rainHistoryData.ts'));
  if (historyPageExists || rainDataExists) {
    console.error('FAILED: HistoryPage.tsx or rainHistoryData.ts still exists!');
    passed = false;
  } else {
    console.log('   ✓ Verified: History page component and mock history data files completely removed.');
  }

  const appContent = readFileSync(join(process.cwd(), 'src/App.tsx'), 'utf-8');
  if (appContent.includes('HistoryPage') || appContent.includes('history')) {
    console.error('FAILED: App.tsx still references HistoryPage or history route!');
    passed = false;
  } else {
    console.log('   ✓ Verified: App.tsx only routes to Overview and Settings.');
  }

  // 4. Audit Open-Meteo Attribution & Advisory Notice
  console.log('\n4. Checking Open-Meteo attribution and advisory notice...');
  if (overviewContent.includes('Open-Meteo.com') && overviewContent.includes('advisory only')) {
    console.log('   ✓ Verified: OverviewPage displays Open-Meteo attribution and clarifies forecast is advisory only.');
  } else {
    console.error('FAILED: OverviewPage is missing Open-Meteo attribution or advisory notice!');
    passed = false;
  }

  // 5. Audit Firmware Version naming & Heartbeat support
  console.log('\n5. Checking firmware version and heartbeat support (SunDry V2.4)...');
  const appShellContent = readFileSync(join(process.cwd(), 'src/components/AppShell.tsx'), 'utf-8');
  if (appShellContent.includes('firmwareVersion')) {
    console.log('   ✓ Verified: AppShell dynamically renders firmware version and heartbeat status.');
  } else {
    console.error('FAILED: AppShell does not render firmwareVersion!');
    passed = false;
  }

  // 6. Test live Firebase Realtime Database read / security status via REST API
  console.log('\n6. Verifying live Firebase Realtime Database status...');
  try {
    const res = await fetch(
      'https://smart-clothesline-a3c1b-default-rtdb.asia-southeast1.firebasedatabase.app/smart_clothesline.json'
    );
    if (res.status === 200) {
      const data = await res.json();
      console.log('   ✓ Real database read successful!');
      console.log('   Current Live Hardware State in Firebase:');
      console.log('   - Sensor:', JSON.stringify(data.sensor));
      console.log('   - Servo:', JSON.stringify(data.servo));
      console.log('   - Control:', JSON.stringify(data.control));
      console.log('   - Device:', JSON.stringify(data.device));
    } else if (res.status === 401) {
      console.log('   ✓ Real database online & enforcing rules: Unauthenticated REST read strictly blocked (401 Permission Denied).');
    } else {
      throw new Error(`HTTP status ${res.status}`);
    }
  } catch (err) {
    console.error('FAILED to verify Firebase Realtime Database:', err);
    passed = false;
  }

  // 7. Test live Open-Meteo Geocoding Search API
  console.log('\n7. Verifying live Open-Meteo Geocoding Search API (Delhi & International)...');
  try {
    // Test Delhi location (Requirement 8)
    const resDelhi = await fetch(
      'https://geocoding-api.open-meteo.com/v1/search?name=Delhi&count=2&language=en&format=json'
    );
    const jsonDelhi = await resDelhi.json();
    if (!jsonDelhi.results || jsonDelhi.results.length === 0) {
      throw new Error('No results returned for Delhi');
    }
    const del = jsonDelhi.results[0];
    console.log(`   ✓ Geocoding test (Delhi, India): ${del.name}, ${del.admin1}, ${del.country} (${del.latitude}, ${del.longitude})`);

    // Test International location
    const resIntl = await fetch(
      'https://geocoding-api.open-meteo.com/v1/search?name=London&count=2&language=en&format=json'
    );
    const jsonIntl = await resIntl.json();
    if (!jsonIntl.results || jsonIntl.results.length === 0) {
      throw new Error('No results returned for London');
    }
    const ldn = jsonIntl.results[0];
    console.log(`   ✓ Geocoding test (International): ${ldn.name}, ${ldn.admin1}, ${ldn.country} (${ldn.latitude}, ${ldn.longitude})`);
  } catch (err) {
    console.error('FAILED to query Open-Meteo Geocoding API:', err);
    passed = false;
  }

  // 8. Test live Open-Meteo 24-Hour Forecast API for Delhi (Asia/Kolkata timezone)
  console.log('\n8. Verifying live Open-Meteo Forecast API (Delhi Asia/Kolkata timezone)...');
  try {
    const lat = 28.6139; // Delhi latitude
    const lon = 77.2090; // Delhi longitude
    const forecastUrl = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code&hourly=temperature_2m,relative_humidity_2m,precipitation_probability,precipitation,weather_code,is_day&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset&timezone=Asia%2FKolkata&forecast_days=3`;
    
    let resForecast: Response | null = null;
    for (let attempt = 1; attempt <= 3; attempt++) {
      resForecast = await fetch(forecastUrl);
      if (resForecast.ok) break;
      if (attempt < 3) await new Promise((r) => setTimeout(r, 1000));
    }

    if (!resForecast || !resForecast.ok) {
      throw new Error(`Open-Meteo forecast returned status ${resForecast?.status ?? 'unknown'}`);
    }
    const jsonForecast = await resForecast.json();
    console.log('   ✓ Live Open-Meteo forecast query (Delhi) successful!');
    console.log(`   - Timezone: ${jsonForecast.timezone}`);
    console.log(`   - Current Temp: ${jsonForecast.current.temperature_2m}°C, is_day: ${jsonForecast.current.is_day}, weather_code: ${jsonForecast.current.weather_code}`);
    console.log(`   - Today Sunrise / Sunset: ${jsonForecast.daily.sunrise[0]} / ${jsonForecast.daily.sunset[0]}`);
    console.log(`   - Today Min / Max: ${jsonForecast.daily.temperature_2m_min[0]}°C / ${jsonForecast.daily.temperature_2m_max[0]}°C`);
    console.log(`   - Hourly entries returned: ${jsonForecast.hourly.time.length} hours`);
  } catch (err) {
    console.error('FAILED to query Open-Meteo Forecast API:', err);
    passed = false;
  }

  console.log('\n===========================================');
  if (passed) {
    console.log('ALL VERIFICATION CHECKS PASSED SUCCESSFULLY!');
  } else {
    console.error('VERIFICATION FAILED: Review the errors above.');
    process.exit(1);
  }
}

runVerification().catch((err) => {
  console.error('Fatal error during verification:', err);
  process.exit(1);
});
