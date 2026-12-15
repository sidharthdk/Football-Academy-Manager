import { useSession } from '@/app/session';
import { AdminDashboard } from '@/features/dashboard/AdminDashboard';
import { CoachDashboard } from '@/features/dashboard/CoachDashboard';

export function DashboardPage() {
  const { role } = useSession();
  return role === 'admin' ? <AdminDashboard /> : <CoachDashboard />;
}
