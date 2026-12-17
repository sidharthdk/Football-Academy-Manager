-- Non-PII operational defaults for Football Academy Manager.
-- Contains NO mock students, staff, or credentials.

INSERT OR IGNORE INTO academy_settings (key, value_json, updated_by_user_id, created_at, updated_at) VALUES
  ('academy_name', '"Chennai Football Academy"', NULL, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('timezone', '"Asia/Kolkata"', NULL, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('currency', '"INR"', NULL, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  (
    'age_cutoff_policy',
    '{"mode":"calendar_year","cutoffMonth":1,"cutoffDay":1,"description":"AIFF/FIFA standard: age on 1 January of the season year"}',
    NULL,
    '2026-01-01T00:00:00.000Z',
    '2026-01-01T00:00:00.000Z'
  ),
  ('coach_medical_read_access', 'true', NULL, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z');

INSERT OR IGNORE INTO fee_categories (id, name, billing_cycle, default_amount_paise, is_active, created_at, updated_at) VALUES
  ('fcat-monthly', 'Monthly Training Fee', 'monthly', 380000, 1, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('fcat-quarterly', 'Quarterly Training Fee', 'quarterly', 1050000, 1, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('fcat-kit', 'Annual Registration & Kit', 'one-time', 250000, 1, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('fcat-tournament', 'Tournament Entry Fee', 'one-time', 150000, 1, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z');

INSERT OR IGNORE INTO consent_templates (
  id, form_type, purpose, version, title, body_text, choices_schema_json, is_active, created_by_user_id, created_at, updated_at
) VALUES
  (
    'ctpl-reg-2026-v1',
    'registration',
    'academy_enrollment_and_policies',
    '2026-v1',
    'Academy Enrollment & Code of Conduct',
    'I confirm that the player registration details provided are accurate and agree to follow the academy training guidelines, attendance rules, and fee policies.',
    '[{"key":"accuracy_confirmed","label":"I confirm the registration details are accurate","required":true},{"key":"code_of_conduct","label":"I agree to the academy code of conduct","required":true}]',
    1,
    NULL,
    '2026-01-01T00:00:00.000Z',
    '2026-01-01T00:00:00.000Z'
  ),
  (
    'ctpl-med-2026-v1',
    'medical-consent',
    'emergency_first_aid_and_medical_care',
    '2026-v1',
    'Emergency First Aid & Medical Care Consent',
    'In the event of injury or medical emergency during training or matches when a parent/guardian cannot be reached immediately, I authorise academy staff to arrange first aid and emergency medical transport.',
    '[{"key":"first_aid_authorised","label":"I authorise pitch-side first aid and emergency medical care","required":true},{"key":"medical_info_shared","label":"I confirm all known allergies and conditions have been disclosed","required":true}]',
    1,
    NULL,
    '2026-01-01T00:00:00.000Z',
    '2026-01-01T00:00:00.000Z'
  ),
  (
    'ctpl-photo-2026-v1',
    'photo-consent',
    'academy_media_and_match_photography',
    '2026-v1',
    'Training & Matchday Photography Consent',
    'Please indicate separately whether academy staff may photograph or record your child for internal coaching review and/or official academy communications.',
    '[{"key":"internal_coaching_video","label":"Allow video/photos for internal coaching analysis","required":false},{"key":"public_academy_media","label":"Allow photos on official academy social channels and website","required":false}]',
    1,
    NULL,
    '2026-01-01T00:00:00.000Z',
    '2026-01-01T00:00:00.000Z'
  ),
  (
    'ctpl-travel-2026-v1',
    'travel-consent',
    'outstation_and_tournament_travel',
    '2026-v1',
    'Tournament Participation & Travel Consent',
    'I give permission for my child to represent the academy at the named tournament venue and travel with academy staff according to the published reporting schedule.',
    '[{"key":"tournament_participation","label":"Approve tournament participation and squad travel","required":true}]',
    1,
    NULL,
    '2026-01-01T00:00:00.000Z',
    '2026-01-01T00:00:00.000Z'
  );
