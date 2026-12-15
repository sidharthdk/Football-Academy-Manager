import { createBrowserRouter } from 'react-router';
import { SessionProvider } from '@/app/session';
import { AppShell } from '@/components/layout/AppShell';
import { AttendancePage } from '@/pages/AttendancePage';
import { CommunicationsPage } from '@/pages/CommunicationsPage';
import { DashboardPage } from '@/pages/DashboardPage';
import { DevelopmentPage } from '@/pages/DevelopmentPage';
import { EnquiriesPage } from '@/pages/EnquiriesPage';
import { FeesPage } from '@/pages/FeesPage';
import { FormsPage } from '@/pages/FormsPage';
import { NotFoundPage } from '@/pages/PlannedModulePage';
import { PlayerProfilePage } from '@/pages/PlayerProfilePage';
import { PlayersPage } from '@/pages/PlayersPage';
import { PublicConsentPage } from '@/pages/PublicConsentPage';
import { SettingsPage } from '@/pages/SettingsPage';
import { TournamentsPage } from '@/pages/TournamentsPage';

export const router = createBrowserRouter([
  {
    path: '/consent/:token',
    element: <PublicConsentPage />,
  },
  {
    path: '/',
    element: (
      <SessionProvider>
        <AppShell />
      </SessionProvider>
    ),
    children: [
      { index: true, element: <DashboardPage /> },
      { path: 'players', element: <PlayersPage /> },
      { path: 'players/:playerId', element: <PlayerProfilePage /> },
      { path: 'attendance', element: <AttendancePage /> },
      { path: 'enquiries', element: <EnquiriesPage /> },
      { path: 'fees', element: <FeesPage /> },
      { path: 'development', element: <DevelopmentPage /> },
      { path: 'forms', element: <FormsPage /> },
      { path: 'communications', element: <CommunicationsPage /> },
      { path: 'tournaments', element: <TournamentsPage /> },
      { path: 'settings', element: <SettingsPage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]);
