import type {
  ActivityEntry,
  Enquiry,
  FeeFollowUp,
  FormRequest,
  Player,
  Tournament,
  TrialBooking,
} from '@/types/domain';
import { addDays, todayISO } from '@/lib/format';

/**
 * Enquiries, trials, fee follow-ups, consent forms, tournaments and activity.
 * SAMPLE DATA — fictional families and amounts, dated relative to today.
 */

export function generateEnquiries(today = todayISO()): Enquiry[] {
  const rows: Array<[string, string, string, Enquiry['ageGroup'], Enquiry['source'], number, number, Enquiry['status']]> = [
    // child, guardian, phone, age group, source, received (days ago), follow-up due (offset), status
    ['Aarav Srinivasan', 'Deepa Srinivasan', '9840156721', 'U10', 'Website', 0, 1, 'new'],
    ['Nila Ganesan', 'Ganesh Ganesan', '9176043318', 'U12', 'Instagram', 0, 1, 'new'],
    ['Rehan Khan', 'Ayesha Khan', '9884320977', 'U14', 'Referral', 1, 0, 'new'],
    ['Sahana Murali', 'Murali Krishnan', '9444780123', 'U8', 'Walk-in', 1, 0, 'contacted'],
    ['Joel Fernandes', 'Mary Fernandes', '7358129904', 'U12', 'Website', 3, -1, 'new'],
    ['Pranav Iyer', 'Vidya Iyer', '9003218765', 'U10', 'Phone', 4, -2, 'contacted'],
    ['Yuvan Selvam', 'Selvam Arumugam', '8939256410', 'U16', 'Referral', 5, -3, 'new'],
    ['Diya Menon', 'Shalini Menon', '9962145508', 'U12', 'Instagram', 6, -4, 'contacted'],
    ['Kabir Shetty', 'Rajesh Shetty', '9500367712', 'U14', 'Website', 2, 2, 'trial-booked'],
    ['Ishaan Rao', 'Padma Rao', '9789012346', 'U10', 'Walk-in', 3, 1, 'trial-booked'],
    ['Tanvi Reddy', 'Venkat Reddy', '9841207753', 'U12', 'Website', 2, 0, 'trial-booked'],
    ['Faizan Rahman', 'Abdul Rahman', '9884503318', 'U14', 'Referral', 1, 0, 'trial-booked'],
    ['Meera Natarajan', 'Uma Natarajan', '9444612085', 'U8', 'Instagram', 4, -1, 'trial-booked'],
    ['Rithvik Anand', 'Anand Kumar', '9003671249', 'U16', 'Phone', 9, -5, 'trial-booked'],
    ['Vetri Elango', 'Elango Sundaram', '9176259930', 'U12', 'Website', 12, -8, 'converted'],
    ['Anjali Varghese', 'Thomas Varghese', '7358441672', 'U14', 'Referral', 15, -10, 'closed'],
  ];

  return rows.map(([childName, guardianName, phone, ageGroup, source, receivedAgo, dueOffset, status], i) => ({
    id: `enq-${String(i + 1).padStart(3, '0')}`,
    childName,
    guardianName,
    phone,
    ageGroup,
    source,
    receivedAt: `${addDays(today, -receivedAgo)}T${String(9 + (i % 9)).padStart(2, '0')}:${String((i * 7) % 60).padStart(2, '0')}:00+05:30`,
    followUpDue: addDays(today, dueOffset),
    status,
  }));
}

export function generateTrials(enquiries: Enquiry[], today = todayISO()): TrialBooking[] {
  const plan: Array<[string, number, string, string, TrialBooking['status']]> = [
    // enquiryId, date offset, time, location, status
    ['enq-011', 0, '17:00', 'loc-velachery', 'confirmed'],
    ['enq-012', 0, '17:30', 'loc-omr', 'unconfirmed'],
    ['enq-009', 2, '06:00', 'loc-annanagar', 'confirmed'],
    ['enq-010', 1, '16:30', 'loc-annanagar', 'unconfirmed'],
    ['enq-013', -1, '16:30', 'loc-annanagar', 'missed'],
    ['enq-014', -5, '17:30', 'loc-omr', 'missed'],
    ['enq-015', -9, '17:00', 'loc-velachery', 'attended'],
  ];
  return plan.flatMap(([enquiryId, offset, time, locationId, status], i) => {
    const enquiry = enquiries.find((e) => e.id === enquiryId);
    if (!enquiry) return [];
    return [
      {
        id: `trl-${String(i + 1).padStart(3, '0')}`,
        enquiryId,
        childName: enquiry.childName,
        guardianPhone: enquiry.phone,
        ageGroup: enquiry.ageGroup,
        date: addDays(today, offset),
        time,
        locationId,
        status,
      },
    ];
  });
}

export function generateFeeFollowUps(players: Player[], today = todayISO()): FeeFollowUp[] {
  const candidates = players.filter((p) => p.status === 'active' || p.registrationStatus === 'fee-pending');
  const picks = candidates.filter((_, i) => i % 19 === 4).slice(0, 14);
  return picks.map((player, i) => {
    const quarterly = i % 3 === 0;
    return {
      id: `fee-${String(i + 1).padStart(3, '0')}`,
      playerId: player.id,
      period: quarterly ? 'Oct – Dec quarter' : 'December',
      amount: quarterly ? 10500 : 3800,
      dueDate: addDays(today, [-24, -17, -12, -9, -6, -3, -1, 0, 2, 4][i % 10] ?? 0),
      lastReminderAt: i % 4 === 0 ? addDays(today, -3) : undefined,
    };
  });
}

export function generateFormRequests(players: Player[], today = todayISO()): FormRequest[] {
  const pending = players.filter((p) => p.registrationStatus === 'consent-pending' || p.registrationStatus === 'documents-pending');
  return pending.slice(0, 18).map((player, i) => ({
    id: `frm-${String(i + 1).padStart(3, '0')}`,
    playerId: player.id,
    type: player.registrationStatus === 'documents-pending' ? 'registration' : i % 3 === 0 ? 'photo-consent' : 'medical-consent',
    sentOn: addDays(today, -(2 + (i % 11))),
    signed: false,
  }));
}

export function generateTournaments(today = todayISO()): Tournament[] {
  return [
    {
      id: 'trn-001',
      name: 'Chennai Junior Football League — Round 4',
      startDate: addDays(today, 4),
      endDate: addDays(today, 4),
      venue: 'Jawaharlal Nehru Stadium, Periamet',
      squadIds: ['sq-u14a', 'sq-u16a'],
      entryStatus: 'confirmed',
    },
    {
      id: 'trn-002',
      name: 'Inter-Academy Girls Cup',
      startDate: addDays(today, 11),
      endDate: addDays(today, 12),
      venue: 'OMR Sports Arena, Sholinganallur',
      squadIds: ['sq-u12g', 'sq-u14g'],
      entryStatus: 'pending-confirmation',
    },
    {
      id: 'trn-003',
      name: 'Pongal Youth Sevens',
      startDate: addDays(today, 30),
      endDate: addDays(today, 32),
      venue: 'YMCA Grounds, Nandanam',
      squadIds: ['sq-u10a', 'sq-u10b', 'sq-u12a'],
      entryStatus: 'registration-open',
    },
  ];
}

export function generateActivity(today = todayISO()): ActivityEntry[] {
  const at = (hoursAgo: number) => new Date(Date.now() - hoursAgo * 3_600_000).toISOString();
  void today;
  return [
    { id: 'act-01', at: at(0.4), actor: 'Karthik Subramanian', kind: 'attendance', message: 'Saved attendance for U14 Academy A (morning session)' },
    { id: 'act-02', at: at(1.2), actor: 'Priya Raghavan', kind: 'enquiry', message: 'Logged a new enquiry for Aarav Srinivasan (U10)' },
    { id: 'act-03', at: at(2.5), actor: 'Arun Venkatesh', kind: 'fee', message: 'Recorded fee payment from the Natarajan family' },
    { id: 'act-04', at: at(3.1), actor: 'Divya Krishnan', kind: 'session', message: 'Rescheduled U12 Girls drills to Velachery Turf' },
    { id: 'act-05', at: at(5.6), actor: 'Anitha Joseph', kind: 'form', message: 'Sent medical consent forms to 6 U16 families' },
    { id: 'act-06', at: at(20), actor: 'Priya Raghavan', kind: 'player', message: 'Registered Vetri Elango into U12 Development A' },
    { id: 'act-07', at: at(26), actor: 'Mohammed Irfan', kind: 'attendance', message: 'Saved attendance for U18 Elite' },
  ];
}
