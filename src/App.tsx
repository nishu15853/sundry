/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Agentation } from 'agentation';
import { AppShell } from './components/AppShell';
import { OverviewPage } from './components/OverviewPage';
import { SettingsPage } from './components/SettingsPage';
import { SunDryProvider, useSunDry } from './context/SunDryContext';

function SunDryRouter() {
  const { activeTab } = useSunDry();

  return (
    <AppShell>
      {activeTab === 'overview' && <OverviewPage />}
      {activeTab === 'settings' && <SettingsPage />}
    </AppShell>
  );
}

export default function App() {
  return (
    <SunDryProvider>
      <SunDryRouter />
      <Agentation endpoint="http://localhost:4747" />
    </SunDryProvider>
  );
}
