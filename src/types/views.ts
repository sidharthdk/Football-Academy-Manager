import type {
  ActivityEntry,
  AgeGroup,
  AttendanceStatus,
  Batch,
  ConsentChoiceDefinition,
  ConsentRecord,
  ConsentStatus,
  Enquiry,
  EnrollmentHistoryItem,
  FeeChargeRecord,
  FeeFollowUp,
  FeeFollowupLog,
  FeePaymentRecord,
  FormRequest,
  FormType,
  LinkedGuardian,
  Location,
  MessageLog,
  Player,
  PlayerAssessment,
  Squad,
  StaffMember,
  Tournament,
  TournamentMatch,
  TournamentParticipant,
  TrainingSession,
  TrialBooking,
} from './domain';

/**
 * View models returned by the data layer — shaped for screens so components
 * do not join raw tables themselves. A backend can serve these directly
 * (BFF style) or the API client can assemble them.
 */

export interface ReferenceData {
  locations: Location[];
  staff: StaffMember[];
  squads: Squad[];
  batches: Batch[];
}

export interface SessionSummary {
  id: string;
  date: string;
  squadId: string;
  squadName: string;
  batchId: string;
  batchName: string;
  locationId: string;
  locationName: string;
  coachId: string;
  coachName: string;
  startTime: string;
  endTime: string;
  status: TrainingSession['status'];
  cancellationReason?: string;
  rosterCount: number;
  markedCount: number;
  /** present + late */
  attendedCount: number;
}

export interface SessionDetail extends SessionSummary {
  roster: Player[];
  attendance: Record<string, AttendanceStatus>;
  attendanceSavedAt?: string;
}

export interface PlayerListItem extends Player {
  fullName: string;
  squadName: string;
  batchName: string;
  locationName: string;
}

export interface PaginatedPlayersResult {
  items: PlayerListItem[];
  total: number;
  page: number;
  pageSize: number;
}

export interface PlayerProfile extends PlayerListItem {
  coachName: string;
  eligibleAgeGroup?: AgeGroup;
  isPlayingUp?: boolean;
  guardians?: LinkedGuardian[];
  enrollmentHistory?: EnrollmentHistoryItem[];
  recentAttendance: Array<{ sessionId: string; date: string; status: AttendanceStatus | 'unmarked' }>;
  attendanceRate: number | null;
}

export interface FeeFollowUpItem extends FeeFollowUp {
  playerName: string;
  squadName: string;
  guardianName: string;
  guardianPhone: string;
}

export interface FormRequestItem extends FormRequest {
  playerName: string;
  guardianName: string;
  squadName: string;
}

export interface TrialItem extends TrialBooking {
  locationName: string;
}

export interface TournamentItem extends Tournament {
  squadNames: string[];
}

export interface AdminDashboardData {
  date: string;
  sessions: SessionSummary[];
  totals: {
    activePlayers: number;
    trialPlayers: number;
    sessionsToday: number;
    sessionsCancelled: number;
    sessionsAttendanceComplete: number;
    playersExpected: number;
    playersPresent: number;
    playersMarked: number;
  };
  enquiries: { open: number; newToday: Enquiry[]; overdue: Enquiry[] };
  trialsToday: TrialItem[];
  trialsNeedingAction: TrialItem[];
  feeFollowUps: { overdue: FeeFollowUpItem[]; dueSoon: FeeFollowUpItem[]; overdueAmount: number };
  unsignedForms: FormRequestItem[];
  tournaments: TournamentItem[];
  activity: ActivityEntry[];
}

export interface SquadOverview {
  id: string;
  name: string;
  ageGroup: string;
  playerCount: number;
  /** Share of present/late marks over the last 14 days of sessions, 0–1. */
  recentAttendanceRate: number | null;
  nextSession: SessionSummary | null;
}

export interface CoachDashboardData {
  date: string;
  coach: StaffMember;
  sessionsToday: SessionSummary[];
  squads: SquadOverview[];
  playersToFollowUp: Array<{ player: PlayerListItem; missed: number; of: number }>;
  tournaments: TournamentItem[];
}

export interface NewPlayerResult {
  player: PlayerListItem;
}

export interface PaginatedResult<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface FeeChargesListResult extends PaginatedResult<FeeChargeRecord> {
  summary: {
    outstandingPaise: number;
    overduePaise: number;
    collectedMonthPaise: number;
  };
}

export interface FeeChargeDetailResult {
  charge: FeeChargeRecord;
  payments: FeePaymentRecord[];
  followups: FeeFollowupLog[];
}

export interface PublicConsentPayload {
  academyName: string;
  playerFirstName: string;
  squadName: string;
  formType: FormType;
  purpose: string;
  formVersion: string;
  title: string;
  consentTextSnapshot: string;
  choicesSchema: ConsentChoiceDefinition[];
  status: ConsentStatus;
  expiresAt: string;
  signedAt?: string;
  signerName?: string;
}

export interface SendCommunicationResult {
  sentCount: number;
  summary: string;
  launchLinks: Array<{
    recipientName: string;
    recipient: string;
    playerName: string;
    url: string;
  }>;
}

export type AssessmentsListResult = PaginatedResult<PlayerAssessment>;
export type ConsentsListResult = PaginatedResult<ConsentRecord>;
export type MessageLogsListResult = PaginatedResult<MessageLog>;

export interface TournamentDetailResult {
  tournament: TournamentItem;
  squads: Array<{
    squadId: string;
    squadName: string;
    matchdayCoachId?: string;
    coachName?: string;
    reportingTime?: string;
    kitOverride?: string;
  }>;
  matches: TournamentMatch[];
  participants: TournamentParticipant[];
}
