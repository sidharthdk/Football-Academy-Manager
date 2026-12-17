/* eslint-disable react-refresh/only-export-components */
import { Suspense, lazy } from 'react';
import { createBrowserRouter } from 'react-router';
import { SessionProvider } from '@/app/session';
import { AppShell } from '@/components/layout/AppShell';
import { RouteFallback, RouteSuspense } from '@/components/ui/RouteFallback';

const DashboardPage = lazy(() => import('@/pages/DashboardPage').then((m) => ({ default: m.DashboardPage })));
const PlayersPage = lazy(() => import('@/pages/PlayersPage').then((m) => ({ default: m.PlayersPage })));
const PlayerProfilePage = lazy(() => import('@/pages/PlayerProfilePage').then((m) => ({ default: m.PlayerProfilePage })));
const AttendancePage = lazy(() => import('@/pages/AttendancePage').then((m) => ({ default: m.AttendancePage })));
const EnquiriesPage = lazy(() => import('@/pages/EnquiriesPage').then((m) => ({ default: m.EnquiriesPage })));
const FeesPage = lazy(() => import('@/pages/FeesPage').then((m) => ({ default: m.FeesPage })));
const DevelopmentPage = lazy(() => import('@/pages/DevelopmentPage').then((m) => ({ default: m.DevelopmentPage })));
const FormsPage = lazy(() => import('@/pages/FormsPage').then((m) => ({ default: m.FormsPage })));
const CommunicationsPage = lazy(() => import('@/pages/CommunicationsPage').then((m) => ({ default: m.CommunicationsPage })));
const TournamentsPage = lazy(() => import('@/pages/TournamentsPage').then((m) => ({ default: m.TournamentsPage })));
const SettingsPage = lazy(() => import('@/pages/SettingsPage').then((m) => ({ default: m.SettingsPage })));
const PublicConsentPage = lazy(() => import('@/pages/PublicConsentPage').then((m) => ({ default: m.PublicConsentPage })));
const NotFoundPage = lazy(() => import('@/pages/PlannedModulePage').then((m) => ({ default: m.NotFoundPage })));

export const router = createBrowserRouter([
  {
    path: '/consent/:token',
    element: (
      <Suspense fallback={<div className="min-h-dvh bg-canvas p-6"><RouteFallback /></div>}>
        <PublicConsentPage />
      </Suspense>
    ),
  },
  {
    path: '/',
    element: (
      <SessionProvider>
        <AppShell />
      </SessionProvider>
    ),
    children: [
      { index: true, element: <RouteSuspense><DashboardPage /></RouteSuspense> },
      { path: 'players', element: <RouteSuspense><PlayersPage /></RouteSuspense> },
      { path: 'players/:playerId', element: <RouteSuspense><PlayerProfilePage /></RouteSuspense> },
      { path: 'attendance', element: <RouteSuspense><AttendancePage /></RouteSuspense> },
      { path: 'enquiries', element: <RouteSuspense><EnquiriesPage /></RouteSuspense> },
      { path: 'fees', element: <RouteSuspense><FeesPage /></RouteSuspense> },
      { path: 'development', element: <RouteSuspense><DevelopmentPage /></RouteSuspense> },
      { path: 'forms', element: <RouteSuspense><FormsPage /></RouteSuspense> },
      { path: 'communications', element: <RouteSuspense><CommunicationsPage /></RouteSuspense> },
      { path: 'tournaments', element: <RouteSuspense><TournamentsPage /></RouteSuspense> },
      { path: 'settings', element: <RouteSuspense><SettingsPage /></RouteSuspense> },
      { path: '*', element: <RouteSuspense><NotFoundPage /></RouteSuspense> },
    ],
  },
]);
