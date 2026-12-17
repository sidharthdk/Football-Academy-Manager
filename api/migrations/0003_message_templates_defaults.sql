-- Non-PII operational message templates for Communication Centre (Milestone B5).
-- Contains NO mock students, staff, phones, or credentials.

INSERT OR IGNORE INTO message_templates (
  id, code, title, channel, body_template, allowed_roles, is_active, created_at, updated_at
) VALUES
  (
    'mtpl-rain-cancel',
    'rain_cancellation',
    'Session Cancelled — Weather / Ground',
    'whatsapp',
    'Hello Parent, today''s {{squad}} training session at {{ground}} ({{time}}) is cancelled due to ground conditions. Please stay updated on the schedule.',
    'both',
    1,
    '2026-01-01T00:00:00.000Z',
    '2026-01-01T00:00:00.000Z'
  ),
  (
    'mtpl-session-rem',
    'session_reminder',
    'Training Session Reminder',
    'whatsapp',
    'Reminder: {{squad}} trains at {{ground}} ({{time}}). Please ensure your child arrives 15 minutes early in full academy kit with shin guards and water.',
    'both',
    1,
    '2026-01-01T00:00:00.000Z',
    '2026-01-01T00:00:00.000Z'
  ),
  (
    'mtpl-tour-report',
    'tournament_reporting',
    'Tournament Reporting Schedule',
    'whatsapp',
    'Matchday update for {{squad}}: please report at the tournament venue by the scheduled reporting time in full matchday kit with academy ID card.',
    'both',
    1,
    '2026-01-01T00:00:00.000Z',
    '2026-01-01T00:00:00.000Z'
  ),
  (
    'mtpl-trial-conf',
    'trial_confirmation',
    'Trial Session Confirmation',
    'whatsapp',
    'Hello Parent, your child''s trial session at Chennai Football Academy is scheduled. Please arrive 15 minutes before kick-off in sportswear and football boots or turf shoes.',
    'admin',
    1,
    '2026-01-01T00:00:00.000Z',
    '2026-01-01T00:00:00.000Z'
  ),
  (
    'mtpl-fee-rem',
    'fee_reminder',
    'Training Fee Follow-Up Reminder',
    'whatsapp',
    'Hello Parent, a friendly reminder regarding the pending academy training fee for your child. Please share confirmation once completed, or contact the academy desk for assistance.',
    'admin',
    1,
    '2026-01-01T00:00:00.000Z',
    '2026-01-01T00:00:00.000Z'
  );
