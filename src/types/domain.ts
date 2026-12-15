/**
 * Domain models for Football Academy Manager.
 * These interfaces are the contract between the UI and the data layer
 * (src/data/api.ts). When a backend is introduced, its responses should map
 * onto these shapes so UI components stay unchanged.
 */

export type ISODate = string; // 'YYYY-MM-DD'
export type ISODateTime = string; // full ISO timestamp
export type ID = string;

export type Role = 'admin' | 'coach';

export interface StaffMember {
  id: ID;
  name: string;
  role: Role;
  phone: string;
  email: string;
  /** Squads a coach is assigned to. Admins see everything. */
  squadIds: ID[];
}

export type AgeGroup = 'U8' | 'U10' | 'U12' | 'U14' | 'U16' | 'U18';

export interface Location {
  id: ID;
  name: string;
  area: string;
}

export interface Squad {
  id: ID;
  name: string;
  ageGroup: AgeGroup;
  coachId: ID;
}

export type Weekday = 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri' | 'Sat' | 'Sun';

export interface Batch {
  id: ID;
  name: string;
  days: Weekday[];
  startTime: string; // 'HH:mm' 24h
  endTime: string;
  locationId: ID;
}

export type PlayerStatus = 'active' | 'trial' | 'on-hold' | 'inactive';
export type RegistrationStatus = 'complete' | 'documents-pending' | 'consent-pending' | 'fee-pending';

export interface Guardian {
  name: string;
  relation: 'Father' | 'Mother' | 'Guardian';
  phone: string;
  email?: string;
}

export interface Player {
  id: ID;
  firstName: string;
  lastName: string;
  dateOfBirth: ISODate;
  ageGroup: AgeGroup;
  squadId: ID;
  batchId: ID;
  status: PlayerStatus;
  registrationStatus: RegistrationStatus;
  guardian: Guardian;
  photoUrl?: string;
  joinedOn: ISODate;
  preferredPosition?: 'Goalkeeper' | 'Defender' | 'Midfielder' | 'Forward';
}

export type AttendanceStatus = 'present' | 'absent' | 'late' | 'excused';
export type SessionStatus = 'scheduled' | 'completed' | 'cancelled';

export interface TrainingSession {
  id: ID;
  date: ISODate;
  batchId: ID;
  squadId: ID;
  locationId: ID;
  coachId: ID;
  startTime: string;
  endTime: string;
  status: SessionStatus;
  cancellationReason?: string;
  /** playerId → status. Players missing from the map are unmarked. */
  attendance: Record<ID, AttendanceStatus>;
  attendanceSavedAt?: ISODateTime;
}

export type EnquiryStatus = 'new' | 'contacted' | 'trial-booked' | 'converted' | 'closed';
export type EnquirySource = 'Website' | 'Walk-in' | 'Referral' | 'Instagram' | 'Phone';

export interface Enquiry {
  id: ID;
  childName: string;
  guardianName: string;
  phone: string;
  ageGroup: AgeGroup;
  source: EnquirySource;
  receivedAt: ISODateTime;
  followUpDue: ISODate;
  status: EnquiryStatus;
}

export type TrialStatus = 'confirmed' | 'unconfirmed' | 'attended' | 'missed';

export interface TrialBooking {
  id: ID;
  enquiryId: ID;
  childName: string;
  guardianPhone: string;
  ageGroup: AgeGroup;
  date: ISODate;
  time: string;
  locationId: ID;
  status: TrialStatus;
}

export interface FeeFollowUp {
  id: ID;
  playerId: ID;
  period: string;
  amount: number; // INR, whole rupees
  dueDate: ISODate;
  lastReminderAt?: ISODate;
}

export type FormType = 'registration' | 'medical-consent' | 'photo-consent' | 'travel-consent';

export interface FormRequest {
  id: ID;
  playerId: ID;
  type: FormType;
  sentOn: ISODate;
  signed: boolean;
}

export interface Tournament {
  id: ID;
  name: string;
  startDate: ISODate;
  endDate: ISODate;
  venue: string;
  squadIds: ID[];
  entryStatus: 'confirmed' | 'pending-confirmation' | 'registration-open';
}

export type ActivityKind = 'attendance' | 'player' | 'enquiry' | 'fee' | 'form' | 'session';

export interface ActivityEntry {
  id: ID;
  at: ISODateTime;
  actor: string;
  kind: ActivityKind;
  message: string;
}

/** Input for creating a player from the Add player form. */
export interface NewPlayerInput {
  firstName: string;
  lastName: string;
  dateOfBirth: ISODate;
  squadId: ID;
  batchId: ID;
  guardian: Guardian;
}
