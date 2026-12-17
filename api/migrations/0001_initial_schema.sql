-- Football Academy Manager — D1 Initial Schema (Milestone B1)
-- Auth: Clerk is the sole identity provider (no password hashes or custom session tables).
-- Money: All monetary columns store integer paise (*_paise). Convert to INR for display only.
-- Age groups: Derived from students.date_of_birth + academy_settings cutoff vs. squads.age_group.

PRAGMA foreign_keys = ON;

-- ============================================================================
-- 1. Identity (Clerk-mapped), Webhooks, Settings & Audit
-- ============================================================================

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  clerk_user_id TEXT NULL UNIQUE,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  phone TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'coach')),
  status TEXT NOT NULL DEFAULT 'invited' CHECK (status IN ('invited', 'active', 'deactivated')),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  deactivated_at TEXT NULL,
  last_seen_at TEXT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE UNIQUE INDEX uq_users_active_phone ON users (phone) WHERE is_active = 1;
CREATE INDEX idx_users_role_active ON users (role, is_active);

CREATE TABLE webhook_events (
  svix_id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  processed_at TEXT NOT NULL
);

CREATE TABLE academy_settings (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_by_user_id TEXT NULL REFERENCES users (id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE audit_logs (
  id TEXT PRIMARY KEY,
  actor_user_id TEXT NULL REFERENCES users (id) ON DELETE RESTRICT,
  actor_name TEXT NOT NULL,
  category TEXT NOT NULL CHECK (
    category IN ('attendance', 'player', 'enquiry', 'fee', 'form', 'session', 'tournament', 'auth', 'settings')
  ),
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  summary TEXT NOT NULL,
  metadata_json TEXT NULL,
  ip_address TEXT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX idx_audit_created ON audit_logs (created_at DESC);
CREATE INDEX idx_audit_entity ON audit_logs (entity_type, entity_id);
CREATE INDEX idx_audit_actor ON audit_logs (actor_user_id, created_at DESC);

-- ============================================================================
-- 2. Academy Structure: Locations, Batches, Squads & Coach Assignments
-- ============================================================================

CREATE TABLE locations (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  area TEXT NOT NULL,
  address TEXT NULL,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE batches (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  location_id TEXT NOT NULL REFERENCES locations (id) ON DELETE RESTRICT,
  days_json TEXT NOT NULL,
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (end_time > start_time)
);

CREATE INDEX idx_batches_location ON batches (location_id, is_active);

CREATE TABLE squads (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  age_group TEXT NOT NULL CHECK (age_group IN ('U8', 'U10', 'U12', 'U14', 'U16', 'U18')),
  default_batch_id TEXT NOT NULL REFERENCES batches (id) ON DELETE RESTRICT,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX idx_squads_age_active ON squads (age_group, is_active);
CREATE INDEX idx_squads_default_batch ON squads (default_batch_id);

CREATE TABLE coach_assignments (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  squad_id TEXT NOT NULL REFERENCES squads (id) ON DELETE RESTRICT,
  assignment_role TEXT NOT NULL DEFAULT 'lead' CHECK (assignment_role IN ('lead', 'assistant')),
  effective_from TEXT NOT NULL,
  effective_to TEXT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (effective_to IS NULL OR effective_to >= effective_from)
);

CREATE UNIQUE INDEX uq_active_coach_squad ON coach_assignments (user_id, squad_id) WHERE effective_to IS NULL;
CREATE UNIQUE INDEX uq_active_lead_coach ON coach_assignments (squad_id)
  WHERE assignment_role = 'lead' AND effective_to IS NULL;
CREATE INDEX idx_coach_assignments_user_active ON coach_assignments (user_id) WHERE effective_to IS NULL;

CREATE TRIGGER trg_coach_assignments_insert
BEFORE INSERT ON coach_assignments
FOR EACH ROW
WHEN (SELECT role FROM users WHERE id = NEW.user_id) != 'coach'
BEGIN
  SELECT RAISE(ABORT, 'Only users with coach role can be assigned to squads');
END;

CREATE TRIGGER trg_coach_assignments_update
BEFORE UPDATE OF user_id ON coach_assignments
FOR EACH ROW
WHEN (SELECT role FROM users WHERE id = NEW.user_id) != 'coach'
BEGIN
  SELECT RAISE(ABORT, 'Only users with coach role can be assigned to squads');
END;

CREATE TRIGGER trg_users_role_change_check
BEFORE UPDATE OF role ON users
FOR EACH ROW
WHEN OLD.role = 'coach' AND NEW.role != 'coach'
  AND EXISTS (SELECT 1 FROM coach_assignments WHERE user_id = NEW.id AND effective_to IS NULL)
BEGIN
  SELECT RAISE(ABORT, 'Close active coach assignments before changing user role');
END;

-- ============================================================================
-- 3. Students, Isolated Medical Profiles, Documents, Guardians & Enrollments
-- ============================================================================

CREATE TABLE students (
  id TEXT PRIMARY KEY,
  academy_code TEXT NOT NULL UNIQUE,
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  date_of_birth TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'trial' CHECK (status IN ('active', 'trial', 'on-hold', 'inactive')),
  registration_status TEXT NOT NULL DEFAULT 'documents-pending'
    CHECK (registration_status IN ('complete', 'documents-pending', 'consent-pending', 'fee-pending')),
  preferred_position TEXT NULL CHECK (preferred_position IN ('Goalkeeper', 'Defender', 'Midfielder', 'Forward')),
  joined_on TEXT NOT NULL,
  archived_at TEXT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE UNIQUE INDEX uq_student_identity
  ON students (LOWER(first_name), LOWER(last_name), date_of_birth)
  WHERE archived_at IS NULL;
CREATE INDEX idx_students_status_archived ON students (status, archived_at);
CREATE INDEX idx_students_name ON students (LOWER(first_name), LOWER(last_name));

CREATE TABLE student_medical_profiles (
  student_id TEXT PRIMARY KEY REFERENCES students (id) ON DELETE RESTRICT,
  blood_group TEXT NULL CHECK (blood_group IN ('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-')),
  allergies TEXT NULL,
  medical_conditions TEXT NULL,
  medications TEXT NULL,
  emergency_contact_name TEXT NULL,
  emergency_contact_relation TEXT NULL,
  emergency_contact_phone TEXT NULL,
  updated_by_user_id TEXT NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE student_documents (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL REFERENCES students (id) ON DELETE RESTRICT,
  doc_type TEXT NOT NULL CHECK (
    doc_type IN ('photo', 'birth_certificate', 'medical_waiver_scan', 'id_proof', 'other')
  ),
  r2_object_key TEXT NOT NULL UNIQUE,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL CHECK (size_bytes > 0),
  sha256_hex TEXT NOT NULL,
  uploaded_by_user_id TEXT NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  archived_at TEXT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE UNIQUE INDEX uq_student_active_photo
  ON student_documents (student_id)
  WHERE doc_type = 'photo' AND archived_at IS NULL;
CREATE INDEX idx_student_docs_student ON student_documents (student_id, doc_type) WHERE archived_at IS NULL;

CREATE TABLE guardians (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  alternate_phone TEXT NULL,
  email TEXT NULL,
  whatsapp_opt_in INTEGER NOT NULL DEFAULT 1 CHECK (whatsapp_opt_in IN (0, 1)),
  archived_at TEXT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- Non-unique phone index supports shared family numbers without forced merging
CREATE INDEX idx_guardians_phone ON guardians (phone);
CREATE INDEX idx_guardians_name ON guardians (LOWER(name));

CREATE TABLE student_guardians (
  student_id TEXT NOT NULL REFERENCES students (id) ON DELETE RESTRICT,
  guardian_id TEXT NOT NULL REFERENCES guardians (id) ON DELETE RESTRICT,
  relation TEXT NOT NULL CHECK (relation IN ('Father', 'Mother', 'Guardian')),
  is_primary INTEGER NOT NULL DEFAULT 0 CHECK (is_primary IN (0, 1)),
  can_pickup INTEGER NOT NULL DEFAULT 1 CHECK (can_pickup IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (student_id, guardian_id)
);

CREATE UNIQUE INDEX uq_student_primary_guardian
  ON student_guardians (student_id)
  WHERE is_primary = 1;
CREATE INDEX idx_student_guardians_guardian ON student_guardians (guardian_id);

CREATE TABLE student_enrollments (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL REFERENCES students (id) ON DELETE RESTRICT,
  squad_id TEXT NOT NULL REFERENCES squads (id) ON DELETE RESTRICT,
  batch_id TEXT NOT NULL REFERENCES batches (id) ON DELETE RESTRICT,
  effective_from TEXT NOT NULL,
  effective_to TEXT NULL,
  change_reason TEXT NULL,
  changed_by_user_id TEXT NULL REFERENCES users (id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (effective_to IS NULL OR effective_to >= effective_from)
);

CREATE UNIQUE INDEX uq_student_current_enrollment
  ON student_enrollments (student_id)
  WHERE effective_to IS NULL;
CREATE INDEX idx_enrollments_squad_current ON student_enrollments (squad_id) WHERE effective_to IS NULL;
CREATE INDEX idx_enrollments_batch_current ON student_enrollments (batch_id) WHERE effective_to IS NULL;
CREATE INDEX idx_enrollments_student_history ON student_enrollments (student_id, effective_from DESC);

-- ============================================================================
-- 4. Training Sessions & Attendance
-- ============================================================================

CREATE TABLE training_sessions (
  id TEXT PRIMARY KEY,
  session_date TEXT NOT NULL,
  squad_id TEXT NOT NULL REFERENCES squads (id) ON DELETE RESTRICT,
  batch_id TEXT NOT NULL REFERENCES batches (id) ON DELETE RESTRICT,
  location_id TEXT NOT NULL REFERENCES locations (id) ON DELETE RESTRICT,
  coach_id TEXT NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'completed', 'cancelled')),
  cancellation_reason TEXT NULL,
  attendance_saved_at TEXT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (session_date, squad_id, start_time),
  CHECK (end_time > start_time),
  CHECK (status != 'cancelled' OR (cancellation_reason IS NOT NULL AND LENGTH(TRIM(cancellation_reason)) > 0))
);

CREATE INDEX idx_sessions_date_squad ON training_sessions (session_date, squad_id);
CREATE INDEX idx_sessions_date_location ON training_sessions (session_date, location_id);
CREATE INDEX idx_sessions_date_batch ON training_sessions (session_date, batch_id);
CREATE INDEX idx_sessions_coach_date ON training_sessions (coach_id, session_date);

CREATE TABLE student_attendance (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES training_sessions (id) ON DELETE RESTRICT,
  student_id TEXT NOT NULL REFERENCES students (id) ON DELETE RESTRICT,
  status TEXT NOT NULL CHECK (status IN ('present', 'late', 'absent', 'excused')),
  note TEXT NULL,
  marked_by_user_id TEXT NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  marked_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (session_id, student_id)
);

CREATE INDEX idx_student_attendance_student ON student_attendance (student_id, marked_at DESC);
CREATE INDEX idx_student_attendance_session ON student_attendance (session_id);

CREATE TABLE coach_attendance (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES training_sessions (id) ON DELETE RESTRICT,
  coach_id TEXT NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  status TEXT NOT NULL CHECK (status IN ('present', 'late', 'absent', 'substituted')),
  note TEXT NULL,
  recorded_by_user_id TEXT NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (session_id, coach_id)
);

CREATE INDEX idx_coach_attendance_coach ON coach_attendance (coach_id, created_at DESC);

-- ============================================================================
-- 5. Enquiries & Trial Bookings
-- ============================================================================

CREATE TABLE enquiries (
  id TEXT PRIMARY KEY,
  child_name TEXT NOT NULL,
  guardian_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  email TEXT NULL,
  age_group TEXT NOT NULL CHECK (age_group IN ('U8', 'U10', 'U12', 'U14', 'U16', 'U18')),
  source TEXT NOT NULL CHECK (source IN ('Website', 'Walk-in', 'Referral', 'Instagram', 'Phone')),
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'contacted', 'trial-booked', 'converted', 'closed')),
  received_at TEXT NOT NULL,
  follow_up_due TEXT NOT NULL,
  notes TEXT NULL,
  assigned_user_id TEXT NULL REFERENCES users (id) ON DELETE RESTRICT,
  converted_student_id TEXT NULL REFERENCES students (id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX idx_enquiries_status_due ON enquiries (status, follow_up_due);
CREATE INDEX idx_enquiries_phone ON enquiries (phone);

CREATE TABLE trial_bookings (
  id TEXT PRIMARY KEY,
  enquiry_id TEXT NOT NULL REFERENCES enquiries (id) ON DELETE RESTRICT,
  location_id TEXT NOT NULL REFERENCES locations (id) ON DELETE RESTRICT,
  squad_id TEXT NULL REFERENCES squads (id) ON DELETE RESTRICT,
  trial_date TEXT NOT NULL,
  trial_time TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'unconfirmed' CHECK (status IN ('confirmed', 'unconfirmed', 'attended', 'missed')),
  coach_feedback TEXT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX idx_trials_date_status ON trial_bookings (trial_date, status);
CREATE INDEX idx_trials_enquiry ON trial_bookings (enquiry_id);

-- ============================================================================
-- 6. Fees, Concurrent-Safe Payments (Integer Paise) & Follow-Ups
-- ============================================================================

CREATE TABLE fee_categories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  billing_cycle TEXT NOT NULL CHECK (billing_cycle IN ('monthly', 'quarterly', 'one-time')),
  default_amount_paise INTEGER NOT NULL CHECK (default_amount_paise >= 0),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE fee_charges (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL REFERENCES students (id) ON DELETE RESTRICT,
  category_id TEXT NOT NULL REFERENCES fee_categories (id) ON DELETE RESTRICT,
  period_label TEXT NOT NULL,
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  discount_paise INTEGER NOT NULL DEFAULT 0 CHECK (discount_paise >= 0 AND discount_paise <= amount_paise),
  paid_paise INTEGER NOT NULL DEFAULT 0 CHECK (paid_paise >= 0 AND paid_paise <= amount_paise - discount_paise),
  due_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'unpaid' CHECK (status IN ('unpaid', 'partial', 'paid', 'waived')),
  notes TEXT NULL,
  created_by_user_id TEXT NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (student_id, category_id, period_label)
);

CREATE INDEX idx_fee_charges_status_due ON fee_charges (status, due_date);
CREATE INDEX idx_fee_charges_student ON fee_charges (student_id, due_date DESC);

CREATE TABLE payments (
  id TEXT PRIMARY KEY,
  idempotency_key TEXT NULL UNIQUE,
  fee_charge_id TEXT NOT NULL REFERENCES fee_charges (id) ON DELETE RESTRICT,
  student_id TEXT NOT NULL REFERENCES students (id) ON DELETE RESTRICT,
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  payment_date TEXT NOT NULL,
  payment_method TEXT NOT NULL CHECK (payment_method IN ('upi', 'cash', 'card', 'bank_transfer')),
  reference_code TEXT NULL,
  notes TEXT NULL,
  recorded_by_user_id TEXT NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  voided_at TEXT NULL,
  void_reason TEXT NULL,
  voided_by_user_id TEXT NULL REFERENCES users (id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (
    voided_at IS NULL
    OR (void_reason IS NOT NULL AND LENGTH(TRIM(void_reason)) > 0 AND voided_by_user_id IS NOT NULL)
  )
);

CREATE INDEX idx_payments_charge_active ON payments (fee_charge_id) WHERE voided_at IS NULL;
CREATE INDEX idx_payments_student_date ON payments (student_id, payment_date DESC);

CREATE TABLE fee_followups (
  id TEXT PRIMARY KEY,
  fee_charge_id TEXT NOT NULL REFERENCES fee_charges (id) ON DELETE RESTRICT,
  channel TEXT NOT NULL CHECK (channel IN ('phone', 'whatsapp', 'email', 'in-person')),
  outcome TEXT NOT NULL,
  reminded_at TEXT NOT NULL,
  next_followup_date TEXT NULL,
  logged_by_user_id TEXT NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX idx_fee_followups_charge ON fee_followups (fee_charge_id, reminded_at DESC);

-- ============================================================================
-- 7. Player Development, Registration Requests & Strengthened Consents
-- ============================================================================

CREATE TABLE player_assessments (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL REFERENCES students (id) ON DELETE RESTRICT,
  squad_id TEXT NOT NULL REFERENCES squads (id) ON DELETE RESTRICT,
  coach_id TEXT NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  term_label TEXT NOT NULL,
  assessed_on TEXT NOT NULL,
  technical_score INTEGER NULL CHECK (technical_score BETWEEN 1 AND 5),
  tactical_score INTEGER NULL CHECK (tactical_score BETWEEN 1 AND 5),
  physical_score INTEGER NULL CHECK (physical_score BETWEEN 1 AND 5),
  attitude_score INTEGER NULL CHECK (attitude_score BETWEEN 1 AND 5),
  strengths TEXT NULL,
  areas_to_improve TEXT NULL,
  shared_with_guardian_at TEXT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX idx_assessments_student_date ON player_assessments (student_id, assessed_on DESC);
CREATE INDEX idx_assessments_squad_term ON player_assessments (squad_id, term_label);

CREATE TABLE registration_requests (
  id TEXT PRIMARY KEY,
  enquiry_id TEXT NULL REFERENCES enquiries (id) ON DELETE RESTRICT,
  student_id TEXT NULL REFERENCES students (id) ON DELETE RESTRICT,
  token_hash TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'sent' CHECK (status IN ('sent', 'submitted', 'approved', 'expired')),
  expires_at TEXT NOT NULL,
  submitted_payload_json TEXT NULL,
  submitted_at TEXT NULL,
  reviewed_by_user_id TEXT NULL REFERENCES users (id) ON DELETE RESTRICT,
  created_by_user_id TEXT NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX idx_reg_requests_status ON registration_requests (status, expires_at);

CREATE TABLE consent_templates (
  id TEXT PRIMARY KEY,
  form_type TEXT NOT NULL CHECK (form_type IN ('registration', 'medical-consent', 'photo-consent', 'travel-consent')),
  purpose TEXT NOT NULL,
  version TEXT NOT NULL,
  title TEXT NOT NULL,
  body_text TEXT NOT NULL,
  choices_schema_json TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_by_user_id TEXT NULL REFERENCES users (id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (form_type, purpose, version)
);

CREATE TABLE consent_records (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL REFERENCES students (id) ON DELETE RESTRICT,
  guardian_id TEXT NULL REFERENCES guardians (id) ON DELETE RESTRICT,
  template_id TEXT NOT NULL REFERENCES consent_templates (id) ON DELETE RESTRICT,
  form_type TEXT NOT NULL CHECK (form_type IN ('registration', 'medical-consent', 'photo-consent', 'travel-consent')),
  purpose TEXT NOT NULL,
  form_version TEXT NOT NULL,
  consent_text_snapshot TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  sent_on TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'granted', 'declined', 'withdrawn', 'expired')),
  explicit_choices_json TEXT NULL,
  guardian_relation TEXT NULL CHECK (guardian_relation IN ('Father', 'Mother', 'Guardian')),
  signer_name TEXT NULL,
  signer_phone_snapshot TEXT NULL,
  verification_method TEXT NULL CHECK (
    verification_method IN ('link_token', 'link_token_plus_otp', 'in_person_paper_logged')
  ),
  signed_at TEXT NULL,
  signer_ip TEXT NULL,
  signer_user_agent TEXT NULL,
  withdrawn_at TEXT NULL,
  withdrawal_reason TEXT NULL,
  withdrawn_by_user_id TEXT NULL REFERENCES users (id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (status != 'withdrawn' OR withdrawn_at IS NOT NULL),
  CHECK (
    status != 'granted'
    OR (signed_at IS NOT NULL AND signer_name IS NOT NULL AND explicit_choices_json IS NOT NULL)
  )
);

CREATE INDEX idx_consent_status_sent ON consent_records (status, sent_on);
CREATE INDEX idx_consent_student_purpose ON consent_records (student_id, form_type, purpose);

CREATE TABLE consent_events (
  id TEXT PRIMARY KEY,
  consent_record_id TEXT NOT NULL REFERENCES consent_records (id) ON DELETE RESTRICT,
  event_type TEXT NOT NULL CHECK (event_type IN ('sent', 'viewed', 'granted', 'declined', 'withdrawn', 'expired')),
  actor_type TEXT NOT NULL CHECK (actor_type IN ('guardian', 'staff', 'system')),
  actor_id TEXT NULL,
  choices_snapshot_json TEXT NULL,
  reason TEXT NULL,
  ip_address TEXT NULL,
  user_agent TEXT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX idx_consent_events_record ON consent_events (consent_record_id, created_at DESC);

-- ============================================================================
-- 8. Communication Centre & Extended Tournaments
-- ============================================================================

CREATE TABLE message_templates (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  channel TEXT NOT NULL CHECK (channel IN ('whatsapp', 'sms', 'email')),
  body_template TEXT NOT NULL,
  allowed_roles TEXT NOT NULL DEFAULT 'admin' CHECK (allowed_roles IN ('admin', 'both')),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE message_logs (
  id TEXT PRIMARY KEY,
  template_id TEXT NULL REFERENCES message_templates (id) ON DELETE RESTRICT,
  student_id TEXT NULL REFERENCES students (id) ON DELETE RESTRICT,
  guardian_id TEXT NULL REFERENCES guardians (id) ON DELETE RESTRICT,
  squad_id TEXT NULL REFERENCES squads (id) ON DELETE RESTRICT,
  channel TEXT NOT NULL CHECK (channel IN ('whatsapp', 'sms', 'email')),
  recipient TEXT NOT NULL,
  rendered_body TEXT NOT NULL,
  delivery_status TEXT NOT NULL DEFAULT 'queued' CHECK (delivery_status IN ('queued', 'sent', 'failed', 'manual-link')),
  sent_by_user_id TEXT NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  sent_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX idx_message_logs_sent ON message_logs (sent_at DESC);
CREATE INDEX idx_message_logs_squad ON message_logs (squad_id, sent_at DESC);

CREATE TABLE tournaments (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  venue TEXT NOT NULL,
  venue_address TEXT NULL,
  venue_map_url TEXT NULL,
  default_reporting_time TEXT NULL,
  kit_requirements TEXT NULL,
  organizer_name TEXT NULL,
  organizer_phone TEXT NULL,
  coordinator_user_id TEXT NULL REFERENCES users (id) ON DELETE RESTRICT,
  emergency_contact_phone TEXT NULL,
  entry_status TEXT NOT NULL CHECK (entry_status IN ('confirmed', 'pending-confirmation', 'registration-open')),
  notes TEXT NULL,
  archived_at TEXT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (end_date >= start_date)
);

CREATE INDEX idx_tournaments_dates ON tournaments (end_date, start_date);

CREATE TABLE tournament_squads (
  tournament_id TEXT NOT NULL REFERENCES tournaments (id) ON DELETE RESTRICT,
  squad_id TEXT NOT NULL REFERENCES squads (id) ON DELETE RESTRICT,
  matchday_coach_id TEXT NULL REFERENCES users (id) ON DELETE RESTRICT,
  reporting_time TEXT NULL,
  kit_override TEXT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (tournament_id, squad_id)
);

CREATE TABLE tournament_matches (
  id TEXT PRIMARY KEY,
  tournament_id TEXT NOT NULL REFERENCES tournaments (id) ON DELETE RESTRICT,
  squad_id TEXT NOT NULL REFERENCES squads (id) ON DELETE RESTRICT,
  match_date TEXT NOT NULL,
  reporting_time TEXT NOT NULL,
  kickoff_time TEXT NOT NULL,
  opponent_name TEXT NOT NULL,
  pitch_name TEXT NULL,
  match_format TEXT NULL,
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'completed', 'postponed', 'cancelled')),
  result_summary TEXT NULL,
  notes TEXT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (kickoff_time >= reporting_time)
);

CREATE INDEX idx_tournament_matches_schedule ON tournament_matches (tournament_id, match_date, kickoff_time);

CREATE TABLE tournament_participants (
  id TEXT PRIMARY KEY,
  tournament_id TEXT NOT NULL REFERENCES tournaments (id) ON DELETE RESTRICT,
  squad_id TEXT NOT NULL REFERENCES squads (id) ON DELETE RESTRICT,
  student_id TEXT NOT NULL REFERENCES students (id) ON DELETE RESTRICT,
  availability TEXT NOT NULL DEFAULT 'invited' CHECK (availability IN ('invited', 'confirmed', 'declined')),
  kit_confirmed INTEGER NOT NULL DEFAULT 0 CHECK (kit_confirmed IN (0, 1)),
  travel_consent_id TEXT NULL REFERENCES consent_records (id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (tournament_id, student_id)
);

CREATE INDEX idx_tournament_participants_squad ON tournament_participants (tournament_id, squad_id);
