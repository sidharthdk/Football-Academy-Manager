import type {
  AgeGroup,
  AttendanceStatus,
  ConsentEvent,
  ConsentRecord,
  ConsentStatus,
  ConsentTemplate,
  CreateStaffInput,
  Enquiry,
  EnquirySource,
  EnquiryStatus,
  FeeCategory,
  FeeChargeRecord,
  FeeChargeStatus,
  FeeFollowupLog,
  FeePaymentRecord,
  FollowupChannel,
  FormType,
  Guardian,
  MedicalProfile,
  MedicalProfileInput,
  MessageChannel,
  MessageTemplate,
  NewPlayerInput,
  ParticipantAvailability,
  PaymentMethod,
  Player,
  PlayerAssessment,
  PlayerStatus,
  Role,
  StaffMember,
  StaffMemberRecord,
  TournamentMatch,
  TournamentMatchStatus,
  TransferEnrollmentInput,
  TrialBooking,
  TrialStatus,
  UpdatePlayerInput,
  UpdateStaffInput,
  UserStatus,
} from '@/types/domain';
import type {
  AdminDashboardData,
  AssessmentsListResult,
  CoachDashboardData,
  ConsentsListResult,
  FeeChargeDetailResult,
  FeeChargesListResult,
  MessageLogsListResult,
  PaginatedPlayersResult,
  PaginatedResult,
  PlayerListItem,
  PlayerProfile,
  PublicConsentPayload,
  ReferenceData,
  SendCommunicationResult,
  SessionDetail,
  SessionSummary,
  TournamentDetailResult,
  TournamentItem,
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

/* ---------- Enquiries & Trials (Admin) ---------- */

export async function listEnquiries(
  params: { status?: EnquiryStatus; ageGroup?: AgeGroup; overdue?: boolean; q?: string; page?: number; limit?: number } = {},
  signal?: AbortSignal,
): Promise<PaginatedResult<Enquiry>> {
  const qs = buildQuery({
    status: params.status,
    ageGroup: params.ageGroup,
    overdue: params.overdue ? 'true' : undefined,
    q: params.q?.trim() || undefined,
    page: params.page,
    limit: params.limit,
  });
  return apiFetch<PaginatedResult<Enquiry>>(`/api/v1/enquiries${qs}`, { signal });
}

export async function createEnquiry(input: {
  childName: string;
  guardianName: string;
  phone: string;
  email?: string;
  ageGroup: AgeGroup;
  source: EnquirySource;
  followUpDue: string;
  notes?: string;
}): Promise<Enquiry> {
  const data = await apiFetch<{ enquiry: Enquiry }>('/api/v1/enquiries', { method: 'POST', json: input });
  return data.enquiry;
}

export async function updateEnquiry(
  id: string,
  input: { status?: EnquiryStatus; followUpDue?: string; notes?: string | null; assignedUserId?: string | null },
): Promise<Enquiry> {
  const data = await apiFetch<{ enquiry: Enquiry }>(`/api/v1/enquiries/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    json: input,
  });
  return data.enquiry;
}

export async function convertEnquiry(
  id: string,
  input: {
    firstName: string;
    lastName: string;
    dateOfBirth: string;
    squadId: string;
    batchId: string;
    guardianRelation: Guardian['relation'];
    preferredPosition?: Player['preferredPosition'];
  },
): Promise<{ player: PlayerListItem; enquiry: Enquiry }> {
  return apiFetch<{ player: PlayerListItem; enquiry: Enquiry }>(
    `/api/v1/enquiries/${encodeURIComponent(id)}/convert`,
    { method: 'POST', json: input },
  );
}

export async function listTrials(
  params: { date?: string; status?: TrialStatus; locationId?: string; enquiryId?: string } = {},
  signal?: AbortSignal,
): Promise<Array<TrialBooking & { locationName: string }>> {
  const qs = buildQuery(params);
  const data = await apiFetch<{ items: Array<TrialBooking & { locationName: string }> }>(`/api/v1/trials${qs}`, {
    signal,
  });
  return data.items;
}

export async function createTrial(input: {
  enquiryId: string;
  locationId: string;
  squadId?: string;
  date: string;
  time: string;
}): Promise<TrialBooking & { locationName: string }> {
  const data = await apiFetch<{ trial: TrialBooking & { locationName: string } }>('/api/v1/trials', {
    method: 'POST',
    json: input,
  });
  return data.trial;
}

export async function updateTrial(
  id: string,
  input: {
    status?: TrialStatus;
    date?: string;
    time?: string;
    locationId?: string;
    squadId?: string | null;
    coachFeedback?: string | null;
  },
): Promise<TrialBooking & { locationName: string }> {
  const data = await apiFetch<{ trial: TrialBooking & { locationName: string } }>(
    `/api/v1/trials/${encodeURIComponent(id)}`,
    { method: 'PATCH', json: input },
  );
  return data.trial;
}

/* ---------- Fees & Payments (Admin, integer paise) ---------- */

export async function listFeeCategories(signal?: AbortSignal): Promise<FeeCategory[]> {
  const data = await apiFetch<{ items: FeeCategory[] }>('/api/v1/fees/categories', { signal });
  return data.items;
}

export async function listFeeCharges(
  params: { status?: FeeChargeStatus; overdue?: boolean; studentId?: string; squadId?: string; q?: string; page?: number; limit?: number } = {},
  signal?: AbortSignal,
): Promise<FeeChargesListResult> {
  const qs = buildQuery({
    status: params.status,
    overdue: params.overdue ? 'true' : undefined,
    studentId: params.studentId,
    squadId: params.squadId,
    q: params.q?.trim() || undefined,
    page: params.page,
    limit: params.limit,
  });
  return apiFetch<FeeChargesListResult>(`/api/v1/fees/charges${qs}`, { signal });
}

export async function createFeeCharge(input: {
  studentId: string;
  categoryId: string;
  periodLabel: string;
  amountPaise: number;
  discountPaise?: number;
  dueDate: string;
  notes?: string;
}): Promise<FeeChargeRecord> {
  const data = await apiFetch<{ charge: FeeChargeRecord }>('/api/v1/fees/charges', { method: 'POST', json: input });
  return data.charge;
}

export async function getFeeChargeDetail(id: string, signal?: AbortSignal): Promise<FeeChargeDetailResult> {
  return apiFetch<FeeChargeDetailResult>(`/api/v1/fees/charges/${encodeURIComponent(id)}`, { signal });
}

export async function recordFeePayment(
  chargeId: string,
  input: {
    amountPaise: number;
    paymentDate: string;
    paymentMethod: PaymentMethod;
    referenceCode?: string;
    notes?: string;
    idempotencyKey?: string;
  },
): Promise<{ payment: FeePaymentRecord; charge: FeeChargeRecord }> {
  return apiFetch<{ payment: FeePaymentRecord; charge: FeeChargeRecord }>(
    `/api/v1/fees/charges/${encodeURIComponent(chargeId)}/payments`,
    { method: 'POST', json: input },
  );
}

export async function voidFeePayment(
  paymentId: string,
  reason: string,
): Promise<{ payment: FeePaymentRecord; charge: FeeChargeRecord }> {
  return apiFetch<{ payment: FeePaymentRecord; charge: FeeChargeRecord }>(
    `/api/v1/fees/payments/${encodeURIComponent(paymentId)}/void`,
    { method: 'POST', json: { reason } },
  );
}

export async function logFeeFollowup(
  chargeId: string,
  input: { channel: FollowupChannel; outcome: string; nextFollowupDate?: string },
): Promise<FeeFollowupLog> {
  const data = await apiFetch<{ followup: FeeFollowupLog }>(
    `/api/v1/fees/charges/${encodeURIComponent(chargeId)}/followups`,
    { method: 'POST', json: input },
  );
  return data.followup;
}

export async function waiveFeeCharge(chargeId: string, reason: string): Promise<FeeChargeRecord> {
  const data = await apiFetch<{ charge: FeeChargeRecord }>(
    `/api/v1/fees/charges/${encodeURIComponent(chargeId)}/waive`,
    { method: 'POST', json: { reason } },
  );
  return data.charge;
}

/* ---------- Forms & Consents + Public Guardian Link ---------- */

export async function listConsentTemplates(signal?: AbortSignal): Promise<ConsentTemplate[]> {
  const data = await apiFetch<{ items: ConsentTemplate[] }>('/api/v1/consents/templates', { signal });
  return data.items;
}

export async function listConsents(
  params: { status?: ConsentStatus; formType?: FormType; studentId?: string; q?: string; page?: number; limit?: number } = {},
  signal?: AbortSignal,
): Promise<ConsentsListResult> {
  const qs = buildQuery({
    status: params.status,
    formType: params.formType,
    studentId: params.studentId,
    q: params.q?.trim() || undefined,
    page: params.page,
    limit: params.limit,
  });
  return apiFetch<ConsentsListResult>(`/api/v1/consents${qs}`, { signal });
}

export async function createConsentRequest(input: {
  studentId: string;
  guardianId?: string;
  templateId: string;
  expiresInDays?: number;
}): Promise<{ record: ConsentRecord; sharePath: string }> {
  return apiFetch<{ record: ConsentRecord; sharePath: string }>('/api/v1/consents', { method: 'POST', json: input });
}

export async function getConsentEvents(consentId: string, signal?: AbortSignal): Promise<ConsentEvent[]> {
  const data = await apiFetch<{ events: ConsentEvent[] }>(`/api/v1/consents/${encodeURIComponent(consentId)}/events`, {
    signal,
  });
  return data.events;
}

export async function withdrawConsent(consentId: string, reason: string): Promise<ConsentRecord> {
  const data = await apiFetch<{ record: ConsentRecord }>(
    `/api/v1/consents/${encodeURIComponent(consentId)}/withdraw`,
    { method: 'POST', json: { reason } },
  );
  return data.record;
}

export async function getPublicConsent(token: string, signal?: AbortSignal): Promise<PublicConsentPayload> {
  const data = await apiFetch<{ consent: PublicConsentPayload }>(
    `/api/v1/public/consents/${encodeURIComponent(token)}`,
    { signal },
  );
  return data.consent;
}

export async function submitPublicConsent(
  token: string,
  input: {
    decision: 'granted' | 'declined';
    explicitChoices: Record<string, boolean>;
    signerName: string;
    guardianRelation: Guardian['relation'];
    signerPhone: string;
  },
): Promise<{ status: 'granted' | 'declined'; signedAt: string; signerName: string }> {
  return apiFetch<{ status: 'granted' | 'declined'; signedAt: string; signerName: string }>(
    `/api/v1/public/consents/${encodeURIComponent(token)}/submit`,
    { method: 'POST', json: input },
  );
}

/* ---------- Player Development Assessments (Admin + Coach) ---------- */

export async function listAssessments(
  params: { squadId?: string; studentId?: string; termLabel?: string; page?: number; limit?: number } = {},
  signal?: AbortSignal,
): Promise<AssessmentsListResult> {
  const qs = buildQuery({
    squadId: params.squadId,
    studentId: params.studentId,
    termLabel: params.termLabel,
    page: params.page,
    limit: params.limit,
  });
  return apiFetch<AssessmentsListResult>(`/api/v1/assessments${qs}`, { signal });
}

export async function createAssessment(input: {
  studentId: string;
  termLabel: string;
  assessedOn: string;
  technicalScore?: number;
  tacticalScore?: number;
  physicalScore?: number;
  attitudeScore?: number;
  strengths?: string;
  areasToImprove?: string;
}): Promise<PlayerAssessment> {
  const data = await apiFetch<{ assessment: PlayerAssessment }>('/api/v1/assessments', { method: 'POST', json: input });
  return data.assessment;
}

export async function updateAssessment(
  id: string,
  input: {
    termLabel?: string;
    assessedOn?: string;
    technicalScore?: number | null;
    tacticalScore?: number | null;
    physicalScore?: number | null;
    attitudeScore?: number | null;
    strengths?: string | null;
    areasToImprove?: string | null;
    shareWithGuardian?: boolean;
  },
): Promise<PlayerAssessment> {
  const data = await apiFetch<{ assessment: PlayerAssessment }>(`/api/v1/assessments/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    json: input,
  });
  return data.assessment;
}

/* ---------- Communication Centre (Admin + Coach) ---------- */

export async function listMessageTemplates(signal?: AbortSignal): Promise<MessageTemplate[]> {
  const data = await apiFetch<{ items: MessageTemplate[] }>('/api/v1/communications/templates', { signal });
  return data.items;
}

export async function createMessageTemplate(input: {
  code: string;
  title: string;
  channel: MessageChannel;
  bodyTemplate: string;
  allowedRoles: 'admin' | 'both';
}): Promise<MessageTemplate> {
  const data = await apiFetch<{ template: MessageTemplate }>('/api/v1/communications/templates', {
    method: 'POST',
    json: input,
  });
  return data.template;
}

export async function listMessageLogs(
  params: { squadId?: string; channel?: MessageChannel; page?: number; limit?: number } = {},
  signal?: AbortSignal,
): Promise<MessageLogsListResult> {
  const qs = buildQuery({
    squadId: params.squadId,
    channel: params.channel,
    page: params.page,
    limit: params.limit,
  });
  return apiFetch<MessageLogsListResult>(`/api/v1/communications/logs${qs}`, { signal });
}

export async function sendCommunication(input: {
  channel: MessageChannel;
  templateId?: string;
  squadId?: string;
  studentId?: string;
  body: string;
}): Promise<SendCommunicationResult> {
  return apiFetch<SendCommunicationResult>('/api/v1/communications/send', { method: 'POST', json: input });
}

/* ---------- Extended Tournaments (Admin + Coach) ---------- */

export async function listTournaments(includePast = false, signal?: AbortSignal): Promise<TournamentItem[]> {
  const qs = includePast ? '?includePast=true' : '';
  const data = await apiFetch<{ items: TournamentItem[] }>(`/api/v1/tournaments${qs}`, { signal });
  return data.items;
}

export async function getTournamentDetail(id: string, signal?: AbortSignal): Promise<TournamentDetailResult> {
  return apiFetch<TournamentDetailResult>(`/api/v1/tournaments/${encodeURIComponent(id)}`, { signal });
}

export async function createTournament(input: {
  name: string;
  startDate: string;
  endDate: string;
  venue: string;
  venueAddress?: string;
  venueMapUrl?: string;
  defaultReportingTime?: string;
  kitRequirements?: string;
  organizerName?: string;
  organizerPhone?: string;
  coordinatorUserId?: string;
  emergencyContactPhone?: string;
  entryStatus: TournamentItem['entryStatus'];
  notes?: string;
  squadIds: string[];
}): Promise<TournamentItem> {
  const data = await apiFetch<{ tournament: TournamentItem }>('/api/v1/tournaments', { method: 'POST', json: input });
  return data.tournament;
}

export async function updateTournament(
  id: string,
  input: Partial<{
    name: string;
    startDate: string;
    endDate: string;
    venue: string;
    venueAddress: string | null;
    venueMapUrl: string | null;
    defaultReportingTime: string | null;
    kitRequirements: string | null;
    organizerName: string | null;
    organizerPhone: string | null;
    coordinatorUserId: string | null;
    emergencyContactPhone: string | null;
    entryStatus: TournamentItem['entryStatus'];
    notes: string | null;
  }>,
): Promise<TournamentItem> {
  const data = await apiFetch<{ tournament: TournamentItem }>(`/api/v1/tournaments/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    json: input,
  });
  return data.tournament;
}

export async function createTournamentMatch(
  tournamentId: string,
  input: {
    squadId: string;
    matchDate: string;
    reportingTime: string;
    kickoffTime: string;
    opponentName: string;
    pitchName?: string;
    matchFormat?: string;
    notes?: string;
  },
): Promise<TournamentMatch> {
  const data = await apiFetch<{ match: TournamentMatch }>(
    `/api/v1/tournaments/${encodeURIComponent(tournamentId)}/matches`,
    { method: 'POST', json: input },
  );
  return data.match;
}

export async function updateTournamentMatch(
  tournamentId: string,
  matchId: string,
  input: Partial<{
    matchDate: string;
    reportingTime: string;
    kickoffTime: string;
    opponentName: string;
    pitchName: string | null;
    matchFormat: string | null;
    status: TournamentMatchStatus;
    resultSummary: string | null;
    notes: string | null;
  }>,
): Promise<TournamentMatch> {
  const data = await apiFetch<{ match: TournamentMatch }>(
    `/api/v1/tournaments/${encodeURIComponent(tournamentId)}/matches/${encodeURIComponent(matchId)}`,
    { method: 'PATCH', json: input },
  );
  return data.match;
}

export type DemoAccountId = 'stf-01' | 'stf-03' | 'stf-04';

export async function createDemoSession(
  accountId: DemoAccountId,
): Promise<{ token: string; expiresAt: string; user: StaffMember }> {
  return apiFetch<{ token: string; expiresAt: string; user: StaffMember }>('/api/v1/demo-auth/session', {
    method: 'POST',
    json: { accountId },
  });
}

export async function upsertTournamentParticipants(
  tournamentId: string,
  input: {
    squadId: string;
    entries: Array<{ studentId: string; availability: ParticipantAvailability; kitConfirmed: boolean }>;
  },
): Promise<TournamentDetailResult> {
  return apiFetch<TournamentDetailResult>(`/api/v1/tournaments/${encodeURIComponent(tournamentId)}/participants`, {
    method: 'PUT',
    json: input,
  });
}
