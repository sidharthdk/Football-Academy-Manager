import type {
  AgeGroup,
  AttendanceStatus,
  CreateStaffInput,
  MedicalProfile,
  MedicalProfileInput,
  NewPlayerInput,
  PlayerStatus,
  Role,
  StaffMember,
  StaffMemberRecord,
  TransferEnrollmentInput,
  UpdatePlayerInput,
  UpdateStaffInput,
  UserStatus,
} from '@/types/domain';
import type {
  AdminDashboardData,
  CoachDashboardData,
  PaginatedPlayersResult,
  PlayerListItem,
  PlayerProfile,
  ReferenceData,
  SessionDetail,
  SessionSummary,
} from '@/types/views';
import { ApiError, apiFetch } from './http';

export { ApiError };

/** Squads visible to a staff member: all for admins, assigned for coaches. */
export function visibleSquadIds(user: StaffMember): Set<string> | null {
  return user.role === 'admin' ? null : new Set(user.squadIds);
}

export function isAttendanceComplete(s: Pick<SessionSummary, 'status' | 'markedCount' | 'rosterCount'>): boolean {
  return s.status === 'completed' || (s.status !== 'cancelled' && s.rosterCount > 0 && s.markedCount >= s.rosterCount);
}

function buildQuery(params: Record<string, string | number | undefined>): string {
  const sp = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') {
      sp.set(key, String(value));
    }
  }
  const qs = sp.toString();
  return qs ? `?${qs}` : '';
}

/* ---------- Auth & Reference ---------- */

export async function getCurrentUser(signal?: AbortSignal): Promise<StaffMember> {
  const data = await apiFetch<{ user: StaffMember }>('/api/v1/auth/me', { signal });
  return data.user;
}

export async function getReferenceData(signal?: AbortSignal): Promise<ReferenceData> {
  return apiFetch<ReferenceData>('/api/v1/reference', { signal });
}

/* ---------- Dashboards ---------- */

export async function getAdminDashboard(signal?: AbortSignal): Promise<AdminDashboardData> {
  return apiFetch<AdminDashboardData>('/api/v1/dashboard/admin', { signal });
}

export async function getCoachDashboard(signal?: AbortSignal): Promise<CoachDashboardData> {
  return apiFetch<CoachDashboardData>('/api/v1/dashboard/coach', { signal });
}

/* ---------- Players, Enrollments & Medical ---------- */

export interface ListPlayersParams {
  q?: string;
  ageGroup?: AgeGroup;
  squadId?: string;
  batchId?: string;
  status?: PlayerStatus;
  page?: number;
  limit?: number;
}

export async function listPlayers(
  params: ListPlayersParams = {},
  signal?: AbortSignal,
): Promise<PaginatedPlayersResult> {
  const qs = buildQuery({
    q: params.q?.trim() || undefined,
    ageGroup: params.ageGroup,
    squadId: params.squadId,
    batchId: params.batchId,
    status: params.status,
    page: params.page,
    limit: params.limit,
  });
  return apiFetch<PaginatedPlayersResult>(`/api/v1/students${qs}`, { signal });
}

export async function getPlayerProfile(playerId: string, signal?: AbortSignal): Promise<PlayerProfile | null> {
  try {
    return await apiFetch<PlayerProfile>(`/api/v1/students/${encodeURIComponent(playerId)}`, { signal });
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) {
      return null;
    }
    throw err;
  }
}

export async function createPlayer(input: NewPlayerInput): Promise<PlayerListItem> {
  const data = await apiFetch<{ player: PlayerListItem }>('/api/v1/students', {
    method: 'POST',
    json: {
      firstName: input.firstName.trim(),
      lastName: input.lastName.trim(),
      dateOfBirth: input.dateOfBirth,
      squadId: input.squadId,
      batchId: input.batchId,
      guardian: {
        name: input.guardian.name.trim(),
        relation: input.guardian.relation,
        phone: input.guardian.phone.trim(),
        ...(input.guardian.email?.trim() ? { email: input.guardian.email.trim() } : {}),
      },
    },
  });
  return data.player;
}

export async function updatePlayer(playerId: string, input: UpdatePlayerInput): Promise<PlayerListItem> {
  const data = await apiFetch<{ player: PlayerListItem }>(`/api/v1/students/${encodeURIComponent(playerId)}`, {
    method: 'PATCH',
    json: input,
  });
  return data.player;
}

export async function archivePlayer(playerId: string): Promise<void> {
  await apiFetch<void>(`/api/v1/students/${encodeURIComponent(playerId)}`, {
    method: 'DELETE',
  });
}

export async function transferPlayerEnrollment(
  playerId: string,
  input: TransferEnrollmentInput,
): Promise<PlayerListItem> {
  const data = await apiFetch<{ player: PlayerListItem }>(
    `/api/v1/students/${encodeURIComponent(playerId)}/enrollments`,
    {
      method: 'POST',
      json: input,
    },
  );
  return data.player;
}

export async function getPlayerMedical(playerId: string, signal?: AbortSignal): Promise<MedicalProfile> {
  const data = await apiFetch<{ medical: MedicalProfile }>(
    `/api/v1/students/${encodeURIComponent(playerId)}/medical`,
    { signal },
  );
  return data.medical;
}

export async function updatePlayerMedical(
  playerId: string,
  input: MedicalProfileInput,
): Promise<MedicalProfile> {
  const data = await apiFetch<{ medical: MedicalProfile }>(
    `/api/v1/students/${encodeURIComponent(playerId)}/medical`,
    {
      method: 'PUT',
      json: input,
    },
  );
  return data.medical;
}

/* ---------- Training Sessions & Attendance ---------- */

export interface ListSessionsParams {
  date: string;
  locationId?: string;
  batchId?: string;
}

export async function listSessions(
  params: ListSessionsParams,
  signal?: AbortSignal,
): Promise<SessionSummary[]> {
  const qs = buildQuery({
    date: params.date,
    locationId: params.locationId,
    batchId: params.batchId,
  });
  const data = await apiFetch<{ items: SessionSummary[] }>(`/api/v1/sessions${qs}`, { signal });
  return data.items;
}

export async function getSessionDetail(sessionId: string, signal?: AbortSignal): Promise<SessionDetail | null> {
  try {
    return await apiFetch<SessionDetail>(`/api/v1/sessions/${encodeURIComponent(sessionId)}`, { signal });
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) {
      return null;
    }
    throw err;
  }
}

export async function saveAttendance(
  sessionId: string,
  attendance: Record<string, AttendanceStatus>,
): Promise<SessionDetail> {
  return apiFetch<SessionDetail>(`/api/v1/sessions/${encodeURIComponent(sessionId)}/attendance`, {
    method: 'PUT',
    json: { attendance },
  });
}

export async function cancelSession(sessionId: string, reason: string): Promise<SessionSummary> {
  const data = await apiFetch<{ session: SessionSummary }>(
    `/api/v1/sessions/${encodeURIComponent(sessionId)}/cancel`,
    {
      method: 'POST',
      json: { reason },
    },
  );
  return data.session;
}

export async function restoreSession(sessionId: string): Promise<SessionSummary> {
  const data = await apiFetch<{ session: SessionSummary }>(
    `/api/v1/sessions/${encodeURIComponent(sessionId)}/restore`,
    {
      method: 'POST',
    },
  );
  return data.session;
}

/* ---------- Staff & Coach Management (Admin) ---------- */

export interface ListStaffParams {
  role?: Role;
  status?: UserStatus;
  active?: 'true' | 'false';
  q?: string;
}

export async function listStaff(
  params: ListStaffParams = {},
  signal?: AbortSignal,
): Promise<StaffMemberRecord[]> {
  const qs = buildQuery({
    role: params.role,
    status: params.status,
    active: params.active,
    q: params.q?.trim() || undefined,
  });
  const data = await apiFetch<{ items: StaffMemberRecord[] }>(`/api/v1/users${qs}`, { signal });
  return data.items;
}

export async function inviteStaff(input: CreateStaffInput): Promise<{ user: StaffMemberRecord }> {
  return apiFetch<{ user: StaffMemberRecord }>('/api/v1/users', {
    method: 'POST',
    json: input,
  });
}

export async function updateStaff(userId: string, input: UpdateStaffInput): Promise<StaffMemberRecord> {
  const data = await apiFetch<{ user: StaffMemberRecord }>(`/api/v1/users/${encodeURIComponent(userId)}`, {
    method: 'PATCH',
    json: input,
  });
  return data.user;
}

export async function resendStaffInvite(userId: string): Promise<{ invitationId: string }> {
  return apiFetch<{ invitationId: string }>(`/api/v1/users/${encodeURIComponent(userId)}/resend-invite`, {
    method: 'POST',
  });
}
