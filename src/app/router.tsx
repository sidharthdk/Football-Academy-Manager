import { createBrowserRouter } from 'react-router';
import { AppShell } from '@/components/layout/AppShell';
import { AttendancePage } from '@/pages/AttendancePage';
import { DashboardPage } from '@/pages/DashboardPage';
import { NotFoundPage, PlannedModulePage } from '@/pages/PlannedModulePage';
import { PlayerProfilePage } from '@/pages/PlayerProfilePage';
import { PlayersPage } from '@/pages/PlayersPage';
import { SettingsPage } from '@/pages/SettingsPage';

export const router = createBrowserRouter([
  {
    path: '/',
    element: <AppShell />,
    children: [
      { index: true, element: <DashboardPage /> },
      { path: 'players', element: <PlayersPage /> },
      { path: 'players/:playerId', element: <PlayerProfilePage /> },
      { path: 'attendance', element: <AttendancePage /> },
      { path: 'enquiries', element: <PlannedModulePage moduleKey="enquiries" /> },
      { path: 'fees', element: <PlannedModulePage moduleKey="fees" /> },
      { path: 'development', element: <PlannedModulePage moduleKey="development" /> },
      { path: 'forms', element: <PlannedModulePage moduleKey="forms" /> },
      { path: 'communications', element: <PlannedModulePage moduleKey="communications" /> },
      { path: 'tournaments', element: <PlannedModulePage moduleKey="tournaments" /> },
      { path: 'settings', element: <SettingsPage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]);
