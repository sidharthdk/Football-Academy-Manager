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
    implemented: false,
    summary: 'Lead pipeline, callback tracking and trial session scheduling.',
    plannedFeatures: [
      'Capture walk-in, website, Instagram and referral enquiries with follow-up dates.',
      'Confirm, reschedule or mark trial session attendance.',
      'Convert completed trials directly into player registrations.',
    ],
  },
  {
    key: 'fees',
    label: 'Fees & Collections',
    path: '/fees',
    icon: IndianRupee,
    roles: ['admin'],
    implemented: false,
    summary: 'Monthly and quarterly fee plans, invoices and payment reminders.',
    plannedFeatures: [
      'Track paid, due and overdue fee schedules per player in INR.',
      'Log UPI, card and cash receipts with instant guardian confirmation.',
      'Batch-send payment reminders for overdue accounts.',
    ],
  },
  {
    key: 'development',
    label: 'Player Development',
    path: '/development',
    icon: TrendingUp,
    roles: ['admin', 'coach'],
    implemented: false,
    summary: 'Coach evaluations, fitness benchmarks and term progress reports.',
    plannedFeatures: [
      'Structured technical, tactical, physical and attitude assessments per squad.',
      'Term-by-term player feedback shared with parents.',
      'Individual training notes visible to assigned coaches.',
    ],
  },
  {
    key: 'forms',
    label: 'Forms & Consents',
    path: '/forms',
    icon: FileSignature,
    roles: ['admin'],
    implemented: false,
    summary: 'Digital registration packets, medical waivers and photo consents.',
    plannedFeatures: [
      'Send guardian-facing consent and registration links via WhatsApp or email.',
      'Track signed vs pending documents before a player starts training.',
      'Store emergency medical details alongside player profiles.',
    ],
  },
  {
    key: 'communications',
    label: 'Communication Centre',
    path: '/communications',
    icon: MessageSquare,
    roles: ['admin', 'coach'],
    implemented: false,
    summary: 'Squad announcements, weather alerts and guardian messaging.',
    plannedFeatures: [
      'Broadcast ground closures or schedule changes to affected batches.',
      'Send individual reminders to parents from the academy desk.',
      'Keep a log of sent notices by squad and date.',
    ],
  },
  {
    key: 'tournaments',
    label: 'Tournaments',
    path: '/tournaments',
    icon: Trophy,
    roles: ['admin', 'coach'],
    implemented: false,
    summary: 'Matchday squads, fixture schedules and travel consents.',
    plannedFeatures: [
      'Select tournament matchday squads and track availability.',
      'Manage venue schedules, reporting times and coach assignments.',
      'Verify travel consent forms before departure.',
    ],
  },
  {
    key: 'settings',
    label: 'Settings',
    path: '/settings',
    icon: Settings,
    roles: ['admin'],
    implemented: false,
    summary: 'Academy grounds, batches, fee tiers and staff permissions.',
    plannedFeatures: [
      'Manage Chennai grounds, turf slots and weekly batch timetables.',
      'Add coaches and assign squad-level access.',
      'Configure age-group cutoffs and registration checklists.',
    ],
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
