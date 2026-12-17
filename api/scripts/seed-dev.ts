import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

/**
 * TEST DATA ONLY — Development & Staging Seed Script.
 * Generates fictional Chennai players (~318), shared-phone family guardians,
 * staff, sessions, attendance, enquiries, trials, paise-denominated fees &
 * partial payments, consents, and extended tournament schedules.
 *
 * Refuses to execute against production environments.
 */

export function assertNonProduction(env: NodeJS.ProcessEnv = process.env, targetName = ''): void {
  const appEnv = (env['APP_ENV'] ?? '').toLowerCase();
  const nodeEnv = (env['NODE_ENV'] ?? '').toLowerCase();
  const target = targetName.toLowerCase();
  if (appEnv === 'production' || nodeEnv === 'production' || target.includes('prod')) {
    throw new Error('Refusing to run dev seed script in a production environment or target.');
  }
}

function createRandom(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int(min: number, max: number) {
      return Math.floor(next() * (max - min + 1)) + min;
    },
    pick<T>(items: readonly T[]): T {
      const item = items[Math.floor(next() * items.length)];
      if (item === undefined) throw new Error('pick() from empty list');
      return item;
    },
    chance(probability: number) {
      return next() < probability;
    },
  };
}

function addDays(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y ?? 2026, (m ?? 1) - 1, d ?? 1));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

function weekdayOf(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y ?? 2026, (m ?? 1) - 1, d ?? 1));
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][dt.getUTCDay()] ?? 'Mon';
}

function sqlVal(v: string | number | null | undefined): string {
  if (v === null || v === undefined) return 'NULL';
  if (typeof v === 'number') return String(v);
  return `'${v.replace(/'/g, "''")}'`;
}

const boyNames = [
  'Aadhav', 'Arjun', 'Aditya', 'Akash', 'Ashwin', 'Bharath', 'Dhruv', 'Dinesh', 'Gautham', 'Harish',
  'Hari', 'Ishaan', 'Jai', 'Kabir', 'Kavin', 'Karthik', 'Lokesh', 'Madhav', 'Manoj', 'Mithun',
  'Naveen', 'Nikhil', 'Pranav', 'Pradeep', 'Rahul', 'Rohan', 'Sanjay', 'Saravanan', 'Shreyas', 'Siddharth',
  'Surya', 'Tarun', 'Varun', 'Vikram', 'Vishal', 'Yash', 'Joel', 'Aaron', 'Faizan', 'Imran',
  'Kevin', 'Nithin', 'Rithvik', 'Sai', 'Tejas', 'Vetri', 'Yuvan', 'Abishek', 'Daniel', 'Sameer',
] as const;

const girlNames = [
  'Aadhya', 'Ananya', 'Aishwarya', 'Bhavana', 'Diya', 'Divya', 'Harini', 'Ishita', 'Janani', 'Kavya',
  'Keerthana', 'Lavanya', 'Meera', 'Nandini', 'Nila', 'Pooja', 'Riya', 'Sahana', 'Sneha', 'Swetha',
  'Tanvi', 'Vaishnavi', 'Yazhini', 'Zara', 'Aleena', 'Fathima', 'Shreya', 'Varsha', 'Mahathi', 'Anjali',
] as const;

const surnames = [
  'Ramesh', 'Kumar', 'Subramanian', 'Krishnan', 'Venkatesan', 'Iyer', 'Nair', 'Menon', 'Pillai', 'Reddy',
  'Rajan', 'Murugan', 'Sundaram', 'Balaji', 'Natarajan', 'Srinivasan', 'Prakash', 'Joseph', 'Thomas', 'Fernandes',
  'Khan', 'Rahman', 'Sharma', 'Gupta', 'Shetty', 'Chandran', 'Ganesan', 'Raghunathan', 'Selvam', 'Anand',
  'Mohan', 'Shankar', 'Arumugam', 'Elango', 'Varghese', 'D’Souza', 'Hussain', 'Jain', 'Rao', 'Sekar',
] as const;

const fatherNames = [
  'Ramesh', 'Senthil', 'Prakash', 'Rajesh', 'Murali', 'Ganesh', 'Suresh', 'Vijay', 'Anand', 'Balaji',
  'Kannan', 'Ravi', 'Shankar', 'Thomas', 'Abdul', 'Sathish', 'Mahesh', 'Venkat', 'Srinivas', 'Dinesh',
] as const;

const motherNames = [
  'Lakshmi', 'Kavitha', 'Priya', 'Revathi', 'Sangeetha', 'Deepa', 'Meena', 'Vidya', 'Shalini', 'Geetha',
  'Anitha', 'Sudha', 'Mary', 'Ayesha', 'Uma', 'Padma', 'Radha', 'Jaya', 'Nirmala', 'Bhuvana',
] as const;

const mobilePrefixes = ['98401', '98410', '94440', '94441', '90030', '91766', '73580', '89391', '99620', '95000', '97890', '63811'] as const;
const positions = ['Goalkeeper', 'Defender', 'Defender', 'Midfielder', 'Midfielder', 'Forward'] as const;

const locations = [
  { id: 'loc-annanagar', name: 'Anna Nagar Ground', area: 'Anna Nagar West', address: '2nd Avenue Sports Complex, Anna Nagar West, Chennai 600040' },
  { id: 'loc-velachery', name: 'Velachery Turf', area: 'Velachery', address: 'Taramani Link Road, Velachery, Chennai 600042' },
  { id: 'loc-omr', name: 'OMR Sports Arena', area: 'Sholinganallur', address: 'Rajiv Gandhi Salai, Sholinganallur, Chennai 600119' },
] as const;

const staff = [
  { id: 'stf-01', clerkId: 'dev_clerk_stf-01', name: 'Priya Raghavan', role: 'admin', phone: '9840112233', email: 'priya.raghavan@test.academy.invalid', squads: [] as string[] },
  { id: 'stf-02', clerkId: 'dev_clerk_stf-02', name: 'Arun Venkatesh', role: 'admin', phone: '9444053120', email: 'arun.venkatesh@test.academy.invalid', squads: [] as string[] },
  { id: 'stf-03', clerkId: 'dev_clerk_stf-03', name: 'Karthik Subramanian', role: 'coach', phone: '9003145678', email: 'karthik.s@test.academy.invalid', squads: ['sq-u14a', 'sq-u16a'] },
  { id: 'stf-04', clerkId: 'dev_clerk_stf-04', name: 'Divya Krishnan', role: 'coach', phone: '9176022841', email: 'divya.k@test.academy.invalid', squads: ['sq-u12g', 'sq-u14g'] },
  { id: 'stf-05', clerkId: 'dev_clerk_stf-05', name: 'Mohammed Irfan', role: 'coach', phone: '9884471205', email: 'irfan.m@test.academy.invalid', squads: ['sq-u16e', 'sq-u18e'] },
  { id: 'stf-06', clerkId: 'dev_clerk_stf-06', name: 'Suresh Babu', role: 'coach', phone: '9500238876', email: 'suresh.b@test.academy.invalid', squads: ['sq-u8', 'sq-u10a'] },
  { id: 'stf-07', clerkId: 'dev_clerk_stf-07', name: 'Joseph Antony', role: 'coach', phone: '7358204419', email: 'joseph.a@test.academy.invalid', squads: ['sq-u10b', 'sq-u12a'] },
  { id: 'stf-08', clerkId: 'dev_clerk_stf-08', name: 'Lakshmi Narayanan', role: 'coach', phone: '8939110257', email: 'lakshmi.n@test.academy.invalid', squads: ['sq-u12b', 'sq-u14b'] },
  { id: 'stf-09', clerkId: 'dev_clerk_stf-09', name: 'Vignesh Ramesh', role: 'coach', phone: '9789345120', email: 'vignesh.r@test.academy.invalid', squads: [] as string[] },
  { id: 'stf-10', clerkId: 'dev_clerk_stf-10', name: 'Anitha Joseph', role: 'admin', phone: '9962087731', email: 'anitha.j@test.academy.invalid', squads: [] as string[] },
  { id: 'stf-11', clerkId: 'dev_clerk_stf-11', name: 'Rahul Menon', role: 'coach', phone: '9841650092', email: 'rahul.m@test.academy.invalid', squads: [] as string[] },
] as const;

const batches = [
  { id: 'bt-an-eve', name: 'Anna Nagar evening', days: ['Mon', 'Wed', 'Fri'], start: '16:30', end: '18:00', loc: 'loc-annanagar' },
  { id: 'bt-an-morn', name: 'Anna Nagar morning', days: ['Tue', 'Thu', 'Sat'], start: '06:00', end: '07:30', loc: 'loc-annanagar' },
  { id: 'bt-vl-eve', name: 'Velachery evening', days: ['Mon', 'Wed', 'Fri'], start: '17:00', end: '18:30', loc: 'loc-velachery' },
  { id: 'bt-vl-wknd', name: 'Velachery weekend', days: ['Sat', 'Sun'], start: '07:00', end: '09:00', loc: 'loc-velachery' },
  { id: 'bt-omr-tt', name: 'OMR Tue–Thu evening', days: ['Tue', 'Thu'], start: '17:30', end: '19:00', loc: 'loc-omr' },
  { id: 'bt-omr-mwf', name: 'OMR late evening', days: ['Mon', 'Wed', 'Fri'], start: '18:30', end: '20:00', loc: 'loc-omr' },
] as const;

const squads = [
  { id: 'sq-u8', name: 'U8 Cubs', age: 'U8', coach: 'stf-06', batch: 'bt-an-eve', size: 24 },
  { id: 'sq-u10a', name: 'U10 Juniors A', age: 'U10', coach: 'stf-06', batch: 'bt-an-eve', size: 30 },
  { id: 'sq-u10b', name: 'U10 Juniors B', age: 'U10', coach: 'stf-07', batch: 'bt-vl-wknd', size: 28 },
  { id: 'sq-u12a', name: 'U12 Development A', age: 'U12', coach: 'stf-07', batch: 'bt-vl-eve', size: 32 },
  { id: 'sq-u12b', name: 'U12 Development B', age: 'U12', coach: 'stf-08', batch: 'bt-omr-tt', size: 30 },
  { id: 'sq-u12g', name: 'U12 Girls', age: 'U12', coach: 'stf-04', batch: 'bt-vl-wknd', size: 22 },
  { id: 'sq-u14a', name: 'U14 Academy A', age: 'U14', coach: 'stf-03', batch: 'bt-an-morn', size: 30 },
  { id: 'sq-u14b', name: 'U14 Academy B', age: 'U14', coach: 'stf-08', batch: 'bt-omr-mwf', size: 28 },
  { id: 'sq-u14g', name: 'U14 Girls', age: 'U14', coach: 'stf-04', batch: 'bt-omr-tt', size: 20 },
  { id: 'sq-u16a', name: 'U16 Academy', age: 'U16', coach: 'stf-03', batch: 'bt-an-morn', size: 28 },
  { id: 'sq-u16e', name: 'U16 Elite', age: 'U16', coach: 'stf-05', batch: 'bt-omr-tt', size: 22 },
  { id: 'sq-u18e', name: 'U18 Elite', age: 'U18', coach: 'stf-05', batch: 'bt-vl-eve', size: 24 },
] as const;

export function buildDevSeedSql(referenceDate = '2026-12-15'): string {
  const rand = createRandom(20261215);
  const ts = `${referenceDate}T04:30:00.000Z`;
  const lines: string[] = [
    '-- TEST DATA ONLY — Fictional development seed for Football Academy Manager.',
    'PRAGMA foreign_keys = ON;',
    '',
  ];

  // 1. Locations
  for (const loc of locations) {
    lines.push(
      `INSERT OR IGNORE INTO locations (id, name, area, address, is_active, created_at, updated_at) VALUES (${sqlVal(loc.id)}, ${sqlVal(loc.name)}, ${sqlVal(loc.area)}, ${sqlVal(loc.address)}, 1, ${sqlVal(ts)}, ${sqlVal(ts)});`,
    );
  }

  // 2. Staff users (Clerk-mapped dev accounts)
  for (const u of staff) {
    lines.push(
      `INSERT OR IGNORE INTO users (id, clerk_user_id, name, email, phone, role, status, is_active, created_at, updated_at) VALUES (${sqlVal(u.id)}, ${sqlVal(u.clerkId)}, ${sqlVal(u.name)}, ${sqlVal(u.email)}, ${sqlVal(u.phone)}, ${sqlVal(u.role)}, 'active', 1, ${sqlVal(ts)}, ${sqlVal(ts)});`,
    );
  }

  // 3. Batches & Squads
  for (const b of batches) {
    lines.push(
      `INSERT OR IGNORE INTO batches (id, name, location_id, days_json, start_time, end_time, is_active, created_at, updated_at) VALUES (${sqlVal(b.id)}, ${sqlVal(b.name)}, ${sqlVal(b.loc)}, ${sqlVal(JSON.stringify(b.days))}, ${sqlVal(b.start)}, ${sqlVal(b.end)}, 1, ${sqlVal(ts)}, ${sqlVal(ts)});`,
    );
  }
  for (const s of squads) {
    lines.push(
      `INSERT OR IGNORE INTO squads (id, name, age_group, default_batch_id, is_active, created_at, updated_at) VALUES (${sqlVal(s.id)}, ${sqlVal(s.name)}, ${sqlVal(s.age)}, ${sqlVal(s.batch)}, 1, ${sqlVal(ts)}, ${sqlVal(ts)});`,
    );
  }

  // 4. Coach assignments
  let caSeq = 1;
  for (const u of staff) {
    for (const squadId of u.squads) {
      lines.push(
        `INSERT OR IGNORE INTO coach_assignments (id, user_id, squad_id, assignment_role, effective_from, effective_to, created_at, updated_at) VALUES (${sqlVal(`ca-${String(caSeq++).padStart(3, '0')}`)}, ${sqlVal(u.id)}, ${sqlVal(squadId)}, 'lead', '2026-01-01', NULL, ${sqlVal(ts)}, ${sqlVal(ts)});`,
      );
    }
  }

  // 5. 318 Students, Guardians (including shared family phones), and Enrollments
  const seenIdentities = new Set<string>();
  const students: Array<{
    id: string;
    squadId: string;
    batchId: string;
    status: string;
    regStatus: string;
    primaryGuardianId: string;
    primaryGuardianName: string;
    primaryGuardianPhone: string;
  }> = [];

  let seq = 1;
  let grdSeq = 1;

  for (const squad of squads) {
    const isGirls = squad.name.includes('Girls');
    const upper = Number(squad.age.slice(1));

    for (let i = 0; i < squad.size; i++) {
      const firstName = rand.pick(isGirls ? girlNames : rand.chance(0.88) ? boyNames : girlNames);
      const lastName = rand.pick(surnames);
      const ageYears = upper - 2 + (rand.chance(0.5) ? 1 : 0);
      let dateOfBirth = addDays(referenceDate, -(ageYears * 365 + rand.int(10, 350)));
      while (seenIdentities.has(`${firstName.toLowerCase()}|${lastName.toLowerCase()}|${dateOfBirth}`)) {
        dateOfBirth = addDays(dateOfBirth, -1);
      }
      seenIdentities.add(`${firstName.toLowerCase()}|${lastName.toLowerCase()}|${dateOfBirth}`);

      const isMother = rand.chance(0.45);
      const guardianFirst = isMother ? rand.pick(motherNames) : rand.pick(fatherNames);
      const guardianPhone = `${rand.pick(mobilePrefixes)}${String(rand.int(0, 99999)).padStart(5, '0')}`;
      const guardianEmail = rand.chance(0.25)
        ? null
        : `${guardianFirst.toLowerCase().replace(/[^a-z]/g, '')}${rand.int(1, 99)}@test.example.invalid`;
      const guardianRelation = rand.chance(0.04) ? 'Guardian' : isMother ? 'Mother' : 'Father';
      const guardianName = `${guardianFirst} ${lastName}`;

      const statusRoll = rand.next();
      const status =
        statusRoll < 0.86 ? 'active' : statusRoll < 0.91 ? 'trial' : statusRoll < 0.96 ? 'on-hold' : 'inactive';
      const regRoll = rand.next();
      const regStatus =
        status === 'trial'
          ? 'documents-pending'
          : regRoll < 0.84
            ? 'complete'
            : regRoll < 0.91
              ? 'consent-pending'
              : regRoll < 0.96
                ? 'documents-pending'
                : 'fee-pending';
      const joinedOn =
        status === 'trial' ? addDays(referenceDate, -rand.int(1, 12)) : addDays(referenceDate, -rand.int(30, 1100));
      const pos = rand.pick(positions);

      const studentId = `pl-${String(seq).padStart(4, '0')}`;
      const academyCode = `FAM-DEV-${String(seq).padStart(4, '0')}`;
      const guardianId = `grd-${String(grdSeq++).padStart(4, '0')}`;

      lines.push(
        `INSERT OR IGNORE INTO students (id, academy_code, first_name, last_name, date_of_birth, status, registration_status, preferred_position, joined_on, archived_at, created_at, updated_at) VALUES (${sqlVal(studentId)}, ${sqlVal(academyCode)}, ${sqlVal(firstName)}, ${sqlVal(lastName)}, ${sqlVal(dateOfBirth)}, ${sqlVal(status)}, ${sqlVal(regStatus)}, ${sqlVal(pos)}, ${sqlVal(joinedOn)}, NULL, ${sqlVal(ts)}, ${sqlVal(ts)});`,
      );
      lines.push(
        `INSERT OR IGNORE INTO guardians (id, name, phone, alternate_phone, email, whatsapp_opt_in, archived_at, created_at, updated_at) VALUES (${sqlVal(guardianId)}, ${sqlVal(guardianName)}, ${sqlVal(guardianPhone)}, NULL, ${sqlVal(guardianEmail)}, 1, NULL, ${sqlVal(ts)}, ${sqlVal(ts)});`,
      );
      lines.push(
        `INSERT OR IGNORE INTO student_guardians (student_id, guardian_id, relation, is_primary, can_pickup, created_at, updated_at) VALUES (${sqlVal(studentId)}, ${sqlVal(guardianId)}, ${sqlVal(guardianRelation)}, 1, 1, ${sqlVal(ts)}, ${sqlVal(ts)});`,
      );

      // Add a secondary guardian sharing the same family mobile number on every 25th student
      if (seq % 25 === 0) {
        const secondaryId = `grd-${String(grdSeq++).padStart(4, '0')}`;
        const secRelation = guardianRelation === 'Mother' ? 'Father' : 'Mother';
        const secFirst = secRelation === 'Mother' ? rand.pick(motherNames) : rand.pick(fatherNames);
        lines.push(
          `INSERT OR IGNORE INTO guardians (id, name, phone, alternate_phone, email, whatsapp_opt_in, archived_at, created_at, updated_at) VALUES (${sqlVal(secondaryId)}, ${sqlVal(`${secFirst} ${lastName}`)}, ${sqlVal(guardianPhone)}, NULL, NULL, 1, NULL, ${sqlVal(ts)}, ${sqlVal(ts)});`,
        );
        lines.push(
          `INSERT OR IGNORE INTO student_guardians (student_id, guardian_id, relation, is_primary, can_pickup, created_at, updated_at) VALUES (${sqlVal(studentId)}, ${sqlVal(secondaryId)}, ${sqlVal(secRelation)}, 0, 1, ${sqlVal(ts)}, ${sqlVal(ts)});`,
        );
      }

      lines.push(
        `INSERT OR IGNORE INTO student_enrollments (id, student_id, squad_id, batch_id, effective_from, effective_to, change_reason, changed_by_user_id, created_at, updated_at) VALUES (${sqlVal(`enr-${String(seq).padStart(4, '0')}`)}, ${sqlVal(studentId)}, ${sqlVal(squad.id)}, ${sqlVal(squad.batch)}, ${sqlVal(joinedOn)}, NULL, 'Initial dev seed enrollment', 'stf-01', ${sqlVal(ts)}, ${sqlVal(ts)});`,
      );

      if (seq <= 5) {
        lines.push(
          `INSERT OR IGNORE INTO student_medical_profiles (student_id, blood_group, allergies, medical_conditions, medications, emergency_contact_name, emergency_contact_relation, emergency_contact_phone, updated_by_user_id, created_at, updated_at) VALUES (${sqlVal(studentId)}, 'O+', ${seq === 1 ? "'Mild dust allergy'" : 'NULL'}, NULL, NULL, ${sqlVal(guardianName)}, ${sqlVal(guardianRelation)}, ${sqlVal(guardianPhone)}, 'stf-01', ${sqlVal(ts)}, ${sqlVal(ts)});`,
        );
      }

      students.push({
        id: studentId,
        squadId: squad.id,
        batchId: squad.batch,
        status,
        regStatus,
        primaryGuardianId: guardianId,
        primaryGuardianName: guardianName,
        primaryGuardianPhone: guardianPhone,
      });
      seq++;
    }
  }

  // 6. Training sessions & attendance (-7 days to +2 days for fast, realistic dev DB)
  let attSeq = 1;
  for (let offset = -7; offset <= 2; offset++) {
    const date = addDays(referenceDate, offset);
    const weekday = weekdayOf(date);
    for (const squad of squads) {
      const batch = batches.find((b) => b.id === squad.batch);
      if (!batch || !(batch.days as readonly string[]).includes(weekday)) continue;
      const sesId = `ses-${date}-${squad.id}`;
      const isCancelled = offset === 0 && squad.id === 'sq-u16e';
      const isCompleted = offset < 0 || (offset === 0 && squad.id === 'sq-u14a');
      const sesStatus = isCancelled ? 'cancelled' : isCompleted ? 'completed' : 'scheduled';

      lines.push(
        `INSERT OR IGNORE INTO training_sessions (id, session_date, squad_id, batch_id, location_id, coach_id, start_time, end_time, status, cancellation_reason, attendance_saved_at, created_at, updated_at) VALUES (${sqlVal(sesId)}, ${sqlVal(date)}, ${sqlVal(squad.id)}, ${sqlVal(batch.id)}, ${sqlVal(batch.loc)}, ${sqlVal(squad.coach)}, ${sqlVal(batch.start)}, ${sqlVal(batch.end)}, ${sqlVal(sesStatus)}, ${isCancelled ? "'Ground waterlogged after heavy rain (test)'" : 'NULL'}, ${isCompleted ? sqlVal(`${date}T12:00:00.000Z`) : 'NULL'}, ${sqlVal(ts)}, ${sqlVal(ts)});`,
      );

      if (isCompleted) {
        const roster = students.filter((st) => st.squadId === squad.id && (st.status === 'active' || st.status === 'trial'));
        for (const p of roster) {
          const r = rand.next();
          const st = r < 0.82 ? 'present' : r < 0.9 ? 'late' : r < 0.95 ? 'excused' : 'absent';
          lines.push(
            `INSERT OR IGNORE INTO student_attendance (id, session_id, student_id, status, note, marked_by_user_id, marked_at, created_at, updated_at) VALUES (${sqlVal(`att-${String(attSeq++).padStart(5, '0')}`)}, ${sqlVal(sesId)}, ${sqlVal(p.id)}, ${sqlVal(st)}, NULL, ${sqlVal(squad.coach)}, ${sqlVal(`${date}T12:00:00.000Z`)}, ${sqlVal(ts)}, ${sqlVal(ts)});`,
          );
        }
      }
    }
  }

  // 7. Sample Enquiries & Trials
  lines.push(
    `INSERT OR IGNORE INTO enquiries (id, child_name, guardian_name, phone, email, age_group, source, status, received_at, follow_up_due, notes, assigned_user_id, converted_student_id, created_at, updated_at) VALUES ('enq-001', 'Aarav Srinivasan', 'Deepa Srinivasan', '9840156721', NULL, 'U10', 'Website', 'new', ${sqlVal(ts)}, ${sqlVal(addDays(referenceDate, 1))}, 'Test enquiry', 'stf-01', NULL, ${sqlVal(ts)}, ${sqlVal(ts)});`,
    `INSERT OR IGNORE INTO enquiries (id, child_name, guardian_name, phone, email, age_group, source, status, received_at, follow_up_due, notes, assigned_user_id, converted_student_id, created_at, updated_at) VALUES ('enq-002', 'Tanvi Reddy', 'Venkat Reddy', '9841207753', NULL, 'U12', 'Website', 'trial-booked', ${sqlVal(ts)}, ${sqlVal(referenceDate)}, 'Test trial booking', 'stf-01', NULL, ${sqlVal(ts)}, ${sqlVal(ts)});`,
    `INSERT OR IGNORE INTO trial_bookings (id, enquiry_id, location_id, squad_id, trial_date, trial_time, status, coach_feedback, created_at, updated_at) VALUES ('trl-001', 'enq-002', 'loc-velachery', 'sq-u12a', ${sqlVal(referenceDate)}, '17:00', 'confirmed', NULL, ${sqlVal(ts)}, ${sqlVal(ts)});`,
  );

  // 8. Sample Fee Charges, Partial/Full Payments (in paise!), and Follow-ups
  const activeSample = students.filter((s) => s.status === 'active').slice(0, 6);
  activeSample.forEach((st, idx) => {
    const chargeId = `fee-${String(idx + 1).padStart(3, '0')}`;
    const isQuarterly = idx % 3 === 0;
    const catId = isQuarterly ? 'fcat-quarterly' : 'fcat-monthly';
    const amountPaise = isQuarterly ? 1050000 : 380000;
    const due = addDays(referenceDate, idx === 0 ? -10 : idx - 2);
    const hasPartial = idx === 1;
    const paidPaise = hasPartial ? 150000 : 0;
    const chargeStatus = hasPartial ? 'partial' : 'unpaid';

    lines.push(
      `INSERT OR IGNORE INTO fee_charges (id, student_id, category_id, period_label, amount_paise, discount_paise, paid_paise, due_date, status, notes, created_by_user_id, created_at, updated_at) VALUES (${sqlVal(chargeId)}, ${sqlVal(st.id)}, ${sqlVal(catId)}, ${sqlVal(isQuarterly ? 'Oct – Dec 2026 (Test)' : 'December 2026 (Test)')}, ${amountPaise}, 0, ${paidPaise}, ${sqlVal(due)}, ${sqlVal(chargeStatus)}, 'Dev seed fee charge', 'stf-01', ${sqlVal(ts)}, ${sqlVal(ts)});`,
    );
    if (hasPartial) {
      lines.push(
        `INSERT OR IGNORE INTO payments (id, idempotency_key, fee_charge_id, student_id, amount_paise, payment_date, payment_method, reference_code, notes, recorded_by_user_id, voided_at, void_reason, voided_by_user_id, created_at, updated_at) VALUES ('pay-001', 'seed-idem-pay-001', ${sqlVal(chargeId)}, ${sqlVal(st.id)}, 150000, ${sqlVal(addDays(referenceDate, -1))}, 'upi', 'TESTUTR001', 'Partial test payment', 'stf-02', NULL, NULL, NULL, ${sqlVal(ts)}, ${sqlVal(ts)});`,
      );
    }
    if (idx < 3) {
      lines.push(
        `INSERT OR IGNORE INTO fee_followups (id, fee_charge_id, channel, outcome, reminded_at, next_followup_date, logged_by_user_id, created_at, updated_at) VALUES (${sqlVal(`ffu-${String(idx + 1).padStart(3, '0')}`)}, ${sqlVal(chargeId)}, 'whatsapp', 'Sent test payment reminder', ${sqlVal(ts)}, ${sqlVal(addDays(referenceDate, 2))}, 'stf-01', ${sqlVal(ts)}, ${sqlVal(ts)});`,
      );
    }
  });

  // 9. Sample Consent Records + Events (pending & granted)
  const consentStudents = students.filter((s) => s.regStatus === 'consent-pending').slice(0, 4);
  consentStudents.forEach((st, idx) => {
    const recId = `cns-${String(idx + 1).padStart(3, '0')}`;
    const isGranted = idx === 0;
    lines.push(
      `INSERT OR IGNORE INTO consent_records (id, student_id, guardian_id, template_id, form_type, purpose, form_version, consent_text_snapshot, token_hash, sent_on, expires_at, status, explicit_choices_json, guardian_relation, signer_name, signer_phone_snapshot, verification_method, signed_at, signer_ip, signer_user_agent, created_at, updated_at) VALUES (${sqlVal(recId)}, ${sqlVal(st.id)}, ${sqlVal(st.primaryGuardianId)}, 'ctpl-med-2026-v1', 'medical-consent', 'emergency_first_aid_and_medical_care', '2026-v1', 'Emergency First Aid & Medical Care Consent (test snapshot)', ${sqlVal(`seed_token_hash_${recId}`)}, ${sqlVal(addDays(referenceDate, -4))}, ${sqlVal(addDays(referenceDate, 10))}, ${sqlVal(isGranted ? 'granted' : 'pending')}, ${isGranted ? '\'{"first_aid_authorised":true,"medical_info_shared":true}\'' : 'NULL'}, ${isGranted ? "'Mother'" : 'NULL'}, ${isGranted ? sqlVal(st.primaryGuardianName) : 'NULL'}, ${isGranted ? sqlVal(st.primaryGuardianPhone) : 'NULL'}, ${isGranted ? "'link_token'" : 'NULL'}, ${isGranted ? sqlVal(ts) : 'NULL'}, ${isGranted ? "'127.0.0.1'" : 'NULL'}, ${isGranted ? "'SeedTestAgent'" : 'NULL'}, ${sqlVal(ts)}, ${sqlVal(ts)});`,
    );
    lines.push(
      `INSERT OR IGNORE INTO consent_events (id, consent_record_id, event_type, actor_type, actor_id, choices_snapshot_json, reason, ip_address, user_agent, created_at) VALUES (${sqlVal(`cev-${String(idx + 1).padStart(3, '0')}-sent`)}, ${sqlVal(recId)}, 'sent', 'staff', 'stf-10', NULL, NULL, NULL, NULL, ${sqlVal(ts)});`,
    );
    if (isGranted) {
      lines.push(
        `INSERT OR IGNORE INTO consent_events (id, consent_record_id, event_type, actor_type, actor_id, choices_snapshot_json, reason, ip_address, user_agent, created_at) VALUES (${sqlVal(`cev-${String(idx + 1).padStart(3, '0')}-grant`)}, ${sqlVal(recId)}, 'granted', 'guardian', ${sqlVal(st.primaryGuardianId)}, '{"first_aid_authorised":true,"medical_info_shared":true}', NULL, '127.0.0.1', 'SeedTestAgent', ${sqlVal(ts)});`,
      );
    }
  });

  // 10. Extended Tournament + Squads + Match Schedule
  const tourDate = addDays(referenceDate, 4);
  lines.push(
    `INSERT OR IGNORE INTO tournaments (id, name, start_date, end_date, venue, venue_address, venue_map_url, default_reporting_time, kit_requirements, organizer_name, organizer_phone, coordinator_user_id, emergency_contact_phone, entry_status, notes, archived_at, created_at, updated_at) VALUES ('trn-001', 'Chennai Junior Football League — Round 4 (Test)', ${sqlVal(tourDate)}, ${sqlVal(tourDate)}, 'Jawaharlal Nehru Stadium, Periamet', 'Raja Muthiah Rd, Periamet, Chennai 600003', NULL, '07:15', 'Home navy jersey, white shorts, shin guards, 2 water bottles', 'CJFL Desk', '9840000001', 'stf-03', '9840112233', 'confirmed', 'Dev seed tournament', NULL, ${sqlVal(ts)}, ${sqlVal(ts)});`,
    `INSERT OR IGNORE INTO tournament_squads (tournament_id, squad_id, matchday_coach_id, reporting_time, kit_override, created_at, updated_at) VALUES ('trn-001', 'sq-u14a', 'stf-03', '07:00', NULL, ${sqlVal(ts)}, ${sqlVal(ts)});`,
    `INSERT OR IGNORE INTO tournament_matches (id, tournament_id, squad_id, match_date, reporting_time, kickoff_time, opponent_name, pitch_name, match_format, status, result_summary, notes, created_at, updated_at) VALUES ('tmat-001', 'trn-001', 'sq-u14a', ${sqlVal(tourDate)}, '07:00', '08:00', 'Madras Sporting U14 (Test)', 'Pitch B', '11v11', 'scheduled', NULL, 'Bring academy ID cards', ${sqlVal(ts)}, ${sqlVal(ts)});`,
  );

  // 11. Sample Audit Log
  lines.push(
    `INSERT OR IGNORE INTO audit_logs (id, actor_user_id, actor_name, category, action, entity_type, entity_id, summary, metadata_json, ip_address, created_at) VALUES ('aud-seed-001', 'stf-01', 'Priya Raghavan', 'settings', 'seed.dev_initialized', 'system', 'fam-dev', 'Initialized fictional development dataset (318 test students)', NULL, NULL, ${sqlVal(ts)});`,
  );

  return lines.join('\n') + '\n';
}

function todayIST(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export function buildDemoResetSql(): string {
  return [
    '-- RESET DEMO DATA ONLY — Refused in production.',
    'PRAGMA foreign_keys = OFF;',
    'DELETE FROM audit_logs;',
    'DELETE FROM consent_events;',
    'DELETE FROM consent_records;',
    'DELETE FROM tournament_participants;',
    'DELETE FROM tournament_matches;',
    'DELETE FROM tournament_squads;',
    'DELETE FROM tournaments;',
    'DELETE FROM message_logs;',
    'DELETE FROM player_assessments;',
    'DELETE FROM fee_followups;',
    'DELETE FROM payments;',
    'DELETE FROM fee_charges;',
    'DELETE FROM trial_bookings;',
    'DELETE FROM enquiries;',
    'DELETE FROM coach_attendance;',
    'DELETE FROM student_attendance;',
    'DELETE FROM training_sessions;',
    'DELETE FROM student_enrollments;',
    'DELETE FROM student_guardians;',
    'DELETE FROM student_documents;',
    'DELETE FROM student_medical_profiles;',
    'DELETE FROM guardians;',
    'DELETE FROM students;',
    'DELETE FROM coach_assignments;',
    'DELETE FROM squads;',
    'DELETE FROM batches;',
    'DELETE FROM locations;',
    'DELETE FROM users;',
    'DELETE FROM webhook_events;',
    'DELETE FROM registration_requests;',
    'PRAGMA foreign_keys = ON;',
    '',
  ].join('\n');
}

function main() {
  const args = process.argv.slice(2);
  const flag = (name: string): string | undefined => {
    const idx = args.indexOf(`--${name}`);
    return idx >= 0 ? args[idx + 1] : undefined;
  };
  const hasFlag = (name: string): boolean => args.includes(`--${name}`);
  const sqlOut = flag('sql-out');
  const sqlitePath = flag('sqlite');
  const target = flag('target') ?? '';
  const dateArg = flag('date') ?? todayIST();

  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateArg)) {
    throw new Error(`Invalid --date "${dateArg}". Expected YYYY-MM-DD.`);
  }

  assertNonProduction(process.env, target);
  const seedSql = buildDevSeedSql(dateArg);
  const sql = hasFlag('reset') ? `${buildDemoResetSql()}${seedSql}` : seedSql;

  if (sqlOut) {
    mkdirSync(path.dirname(path.resolve(sqlOut)), { recursive: true });
    writeFileSync(sqlOut, sql, 'utf8');
    console.log(`Wrote dev seed SQL for ${dateArg} (${Buffer.byteLength(sql)} bytes) to ${sqlOut}`);
  }

  if (sqlitePath) {
    const db = new DatabaseSync(sqlitePath);
    db.exec(sql);
    db.close();
    console.log(`Applied dev seed SQL (${dateArg}) into SQLite database ${sqlitePath}`);
  }

  if (!sqlOut && !sqlitePath) {
    process.stdout.write(sql);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
