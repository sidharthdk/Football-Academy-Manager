import type {
  AttendanceStatus,
  ConsentStatus,
  EnquiryStatus,
  FeeChargeStatus,
  FormType,
  ParticipantAvailability,
  PaymentMethod,
  PlayerStatus,
  RegistrationStatus,
  SessionStatus,
  TournamentMatchStatus,
  TrialStatus,
} from '@/types/domain';
import type { Tone } from '@/components/ui/Badge';

/** Single place that maps domain statuses to user-facing labels and tones. */

export const playerStatusMeta: Record<PlayerStatus, { label: string; tone: Tone }> = {
  active: { label: 'Active', tone: 'success' },
  trial: { label: 'On trial', tone: 'accent' },
  'on-hold': { label: 'On hold', tone: 'warning' },
  inactive: { label: 'Inactive', tone: 'neutral' },
};

export const registrationStatusMeta: Record<RegistrationStatus, { label: string; tone: Tone }> = {
  complete: { label: 'Registered', tone: 'success' },
  'documents-pending': { label: 'Documents pending', tone: 'warning' },
  'consent-pending': { label: 'Consent pending', tone: 'warning' },
  'fee-pending': { label: 'Fee pending', tone: 'error' },
};

export const attendanceStatusMeta: Record<AttendanceStatus, { label: string; short: string; tone: Tone; key: string }> = {
  present: { label: 'Present', short: 'P', tone: 'success', key: 'p' },
  late: { label: 'Late', short: 'L', tone: 'warning', key: 'l' },
  absent: { label: 'Absent', short: 'A', tone: 'error', key: 'a' },
  excused: { label: 'Excused', short: 'E', tone: 'neutral', key: 'e' },
};

export const ATTENDANCE_ORDER: AttendanceStatus[] = ['present', 'late', 'absent', 'excused'];

export const sessionStatusMeta: Record<SessionStatus, { label: string; tone: Tone }> = {
  scheduled: { label: 'Scheduled', tone: 'neutral' },
  completed: { label: 'Attendance complete', tone: 'success' },
  cancelled: { label: 'Cancelled', tone: 'error' },
};

export const enquiryStatusMeta: Record<EnquiryStatus, { label: string; tone: Tone }> = {
  new: { label: 'New', tone: 'accent' },
  contacted: { label: 'Contacted', tone: 'neutral' },
  'trial-booked': { label: 'Trial booked', tone: 'accent' },
  converted: { label: 'Joined', tone: 'success' },
  closed: { label: 'Closed', tone: 'neutral' },
};

export const trialStatusMeta: Record<TrialStatus, { label: string; tone: Tone }> = {
  confirmed: { label: 'Confirmed', tone: 'success' },
  unconfirmed: { label: 'Not confirmed', tone: 'warning' },
  attended: { label: 'Attended', tone: 'success' },
  missed: { label: 'Missed', tone: 'error' },
};

export const formTypeLabel: Record<FormType, string> = {
  registration: 'Registration form',
  'medical-consent': 'Medical consent',
  'photo-consent': 'Photo consent',
  'travel-consent': 'Travel consent',
};

export const feeChargeStatusMeta: Record<FeeChargeStatus, { label: string; tone: Tone }> = {
  unpaid: { label: 'Unpaid', tone: 'error' },
  partial: { label: 'Partial', tone: 'warning' },
  paid: { label: 'Paid', tone: 'success' },
  waived: { label: 'Waived', tone: 'neutral' },
};

export const paymentMethodLabel: Record<PaymentMethod, string> = {
  upi: 'UPI',
  cash: 'Cash',
  card: 'Card',
  bank_transfer: 'Bank transfer',
};

export const consentStatusMeta: Record<ConsentStatus, { label: string; tone: Tone }> = {
  pending: { label: 'Awaiting signature', tone: 'warning' },
  granted: { label: 'Granted', tone: 'success' },
  declined: { label: 'Declined', tone: 'error' },
  withdrawn: { label: 'Withdrawn', tone: 'neutral' },
  expired: { label: 'Expired', tone: 'neutral' },
};

export const tournamentMatchStatusMeta: Record<TournamentMatchStatus, { label: string; tone: Tone }> = {
  scheduled: { label: 'Scheduled', tone: 'accent' },
  completed: { label: 'Completed', tone: 'success' },
  postponed: { label: 'Postponed', tone: 'warning' },
  cancelled: { label: 'Cancelled', tone: 'error' },
};

export const participantAvailabilityMeta: Record<ParticipantAvailability, { label: string; tone: Tone }> = {
  invited: { label: 'Invited', tone: 'neutral' },
  confirmed: { label: 'Confirmed', tone: 'success' },
  declined: { label: 'Declined', tone: 'error' },
};
