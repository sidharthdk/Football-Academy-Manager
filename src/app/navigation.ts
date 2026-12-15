import type { LucideIcon } from 'lucide-react';
import {
  CalendarCheck,
  FileSignature,
  IndianRupee,
  LayoutDashboard,
  MessageSquare,
  Settings,
  TrendingUp,
  Trophy,
  UserPlus,
  Users,
} from 'lucide-react';
import type { Role } from '@/types/domain';

export type NavKey =
  | 'dashboard'
  | 'players'
  | 'attendance'
  | 'enquiries'
  | 'fees'
  | 'development'
  | 'forms'
  | 'communications'
  | 'tournaments'
  | 'settings';

export interface NavItem {
  key: NavKey;
  label: string;
  path: string;
  icon: LucideIcon;
  roles: readonly Role[];
  implemented: boolean;
  summary: string;
  plannedFeatures?: readonly string[];
}

export const NAV_ITEMS: readonly NavItem[] = [
  {
    key: 'dashboard',
    label: 'Dashboard',
    path: '/',
    icon: LayoutDashboard,
    roles: ['admin', 'coach'],
    implemented: true,
    summary: 'Daily academy operations, active sessions and pending follow-ups.',
  },
  {
    key: 'players',
    label: 'Players & Squads',
    path: '/players',
    icon: Users,
    roles: ['admin', 'coach'],
    implemented: true,
    summary: 'Player directory, squad assignments, guardian contacts and profiles.',
  },
  {
    key: 'attendance',
    label: 'Attendance & Sessions',
    path: '/attendance',
    icon: CalendarCheck,
    roles: ['admin', 'coach'],
    implemented: true,
    summary: 'Session register, quick status marking and cancellation handling.',
  },
  {
    key: 'enquiries',
    label: 'Enquiries & Trials',
    path: '/enquiries',
    icon: UserPlus,
    roles: ['admin'],
    implemented: true,
    summary: 'Lead pipeline, callback tracking and trial session scheduling.',
  },
  {
    key: 'fees',
    label: 'Fees & Collections',
    path: '/fees',
    icon: IndianRupee,
    roles: ['admin'],
    implemented: true,
    summary: 'Monthly and quarterly fee charges, payments and follow-ups.',
  },
  {
    key: 'development',
    label: 'Player Development',
    path: '/development',
    icon: TrendingUp,
    roles: ['admin', 'coach'],
    implemented: true,
    summary: 'Coach evaluations, fitness benchmarks and term progress reports.',
  },
  {
    key: 'forms',
    label: 'Forms & Consents',
    path: '/forms',
    icon: FileSignature,
    roles: ['admin'],
    implemented: true,
    summary: 'Digital registration packets, medical waivers and photo consents.',
  },
  {
    key: 'communications',
    label: 'Communication Centre',
    path: '/communications',
    icon: MessageSquare,
    roles: ['admin', 'coach'],
    implemented: true,
    summary: 'Squad announcements, weather alerts and guardian messaging.',
  },
  {
    key: 'tournaments',
    label: 'Tournaments',
    path: '/tournaments',
    icon: Trophy,
    roles: ['admin', 'coach'],
    implemented: true,
    summary: 'Matchday squads, fixture schedules and travel consents.',
  },
  {
    key: 'settings',
    label: 'Settings',
    path: '/settings',
    icon: Settings,
    roles: ['admin'],
    implemented: true,
    summary: 'Academy grounds, batches, fee tiers and staff permissions.',
  },
];

export function visibleNavItems(role: Role): NavItem[] {
  return NAV_ITEMS.filter((item) => item.roles.includes(role));
}

export function findNavItem(pathname: string): NavItem | undefined {
  if (pathname === '/') return NAV_ITEMS[0];
  return NAV_ITEMS.find((item) => item.path !== '/' && (pathname === item.path || pathname.startsWith(`${item.path}/`)));
}

export function canAccessPath(role: Role, pathname: string): boolean {
  const item = findNavItem(pathname);
  if (!item) return true;
  return item.roles.includes(role);
}
