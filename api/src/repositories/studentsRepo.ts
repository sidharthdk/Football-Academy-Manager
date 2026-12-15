import type { AgeGroup } from '../lib/ageGroup.js';
import { DEFAULT_AGE_CUTOFF_POLICY, type AgeCutoffPolicy } from '../lib/ageGroup.js';

export interface PlayerListItem {
  id: string;
  academyCode: string;
  firstName: string;
  lastName: string;
  fullName: string;
  dateOfBirth: string;
  ageGroup: AgeGroup;
  squadId: string;
  squadName: string;
  batchId: string;
  batchName: string;
  locationName: string;
  status: 'active' | 'trial' | 'on-hold' | 'inactive';
  registrationStatus: 'complete' | 'documents-pending' | 'consent-pending' | 'fee-pending';
  guardian: {
    name: string;
    relation: 'Father' | 'Mother' | 'Guardian';
    phone: string;
    email?: string;
  };
  joinedOn: string;
  preferredPosition?: 'Goalkeeper' | 'Defender' | 'Midfielder' | 'Forward';
}

export interface DbStudentRow {
  id: string;
  academy_code: string;
  first_name: string;
  last_name: string;
  date_of_birth: string;
  status: PlayerListItem['status'];
  registration_status: PlayerListItem['registrationStatus'];
  preferred_position: PlayerListItem['preferredPosition'] | null;
  joined_on: string;
  archived_at: string | null;
  squad_id: string;
  squad_name: string;
  squad_age_group: AgeGroup;
  batch_id: string;
  batch_name: string;
  location_name: string;
  guardian_name: string | null;
  guardian_relation: 'Father' | 'Mother' | 'Guardian' | null;
  guardian_phone: string | null;
  guardian_email: string | null;
}

export function mapStudentRow(row: DbStudentRow): PlayerListItem {
  return {
    id: row.id,
    academyCode: row.academy_code,
    firstName: row.first_name,
    lastName: row.last_name,
    fullName: `${row.first_name} ${row.last_name}`,
    dateOfBirth: row.date_of_birth,
    ageGroup: row.squad_age_group,
    squadId: row.squad_id,
    squadName: row.squad_name,
    batchId: row.batch_id,
    batchName: row.batch_name,
    locationName: row.location_name,
    status: row.status,
    registrationStatus: row.registration_status,
    guardian: {
      name: row.guardian_name ?? 'Unassigned',
      relation: row.guardian_relation ?? 'Guardian',
      phone: row.guardian_phone ?? '',
      ...(row.guardian_email ? { email: row.guardian_email } : {}),
    },
    joinedOn: row.joined_on,
    ...(row.preferred_position ? { preferredPosition: row.preferred_position } : {}),
  };
}

export const STUDENT_SELECT_SQL = `
  SELECT
    st.id, st.academy_code, st.first_name, st.last_name, st.date_of_birth,
    st.status, st.registration_status, st.preferred_position, st.joined_on, st.archived_at,
    se.squad_id, sq.name AS squad_name, sq.age_group AS squad_age_group,
    se.batch_id, bt.name AS batch_name, loc.name AS location_name,
    g.name AS guardian_name, sg.relation AS guardian_relation,
    g.phone AS guardian_phone, g.email AS guardian_email
  FROM students st
  JOIN student_enrollments se ON se.student_id = st.id AND se.effective_to IS NULL
  JOIN squads sq ON sq.id = se.squad_id
  JOIN batches bt ON bt.id = se.batch_id
  JOIN locations loc ON loc.id = bt.location_id
  LEFT JOIN student_guardians sg ON sg.student_id = st.id AND sg.is_primary = 1
  LEFT JOIN guardians g ON g.id = sg.guardian_id
`;

export async function getAgeCutoffPolicy(db: D1Database): Promise<AgeCutoffPolicy> {
  const row = await db
    .prepare("SELECT value_json FROM academy_settings WHERE key = 'age_cutoff_policy'")
    .first<{ value_json: string }>();
  if (!row) return DEFAULT_AGE_CUTOFF_POLICY;
  try {
    return JSON.parse(row.value_json) as AgeCutoffPolicy;
  } catch {
    return DEFAULT_AGE_CUTOFF_POLICY;
  }
}

export async function isCoachMedicalReadEnabled(db: D1Database): Promise<boolean> {
  const row = await db
    .prepare("SELECT value_json FROM academy_settings WHERE key = 'coach_medical_read_access'")
    .first<{ value_json: string }>();
  if (!row) return true;
  return row.value_json === 'true';
}
