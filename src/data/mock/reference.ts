import type { Batch, Location, Squad, StaffMember } from '@/types/domain';

/**
 * Reference data: academy grounds, staff, squads and training batches.
 * SAMPLE DATA — names and numbers are fictional.
 */

export const locations: Location[] = [
  { id: 'loc-annanagar', name: 'Anna Nagar Ground', area: 'Anna Nagar West' },
  { id: 'loc-velachery', name: 'Velachery Turf', area: 'Velachery' },
  { id: 'loc-omr', name: 'OMR Sports Arena', area: 'Sholinganallur' },
];

export const staff: StaffMember[] = [
  { id: 'stf-01', name: 'Priya Raghavan', role: 'admin', phone: '9840112233', email: 'priya.raghavan@academy.example', squadIds: [] },
  { id: 'stf-02', name: 'Arun Venkatesh', role: 'admin', phone: '9444053120', email: 'arun.venkatesh@academy.example', squadIds: [] },
  { id: 'stf-03', name: 'Karthik Subramanian', role: 'coach', phone: '9003145678', email: 'karthik.s@academy.example', squadIds: ['sq-u14a', 'sq-u16a'] },
  { id: 'stf-04', name: 'Divya Krishnan', role: 'coach', phone: '9176022841', email: 'divya.k@academy.example', squadIds: ['sq-u12g', 'sq-u14g'] },
  { id: 'stf-05', name: 'Mohammed Irfan', role: 'coach', phone: '9884471205', email: 'irfan.m@academy.example', squadIds: ['sq-u16e', 'sq-u18e'] },
  { id: 'stf-06', name: 'Suresh Babu', role: 'coach', phone: '9500238876', email: 'suresh.b@academy.example', squadIds: ['sq-u8', 'sq-u10a'] },
  { id: 'stf-07', name: 'Joseph Antony', role: 'coach', phone: '7358204419', email: 'joseph.a@academy.example', squadIds: ['sq-u10b', 'sq-u12a'] },
  { id: 'stf-08', name: 'Lakshmi Narayanan', role: 'coach', phone: '8939110257', email: 'lakshmi.n@academy.example', squadIds: ['sq-u12b', 'sq-u14b'] },
  { id: 'stf-09', name: 'Vignesh Ramesh', role: 'coach', phone: '9789345120', email: 'vignesh.r@academy.example', squadIds: [] },
  { id: 'stf-10', name: 'Anitha Joseph', role: 'admin', phone: '9962087731', email: 'anitha.j@academy.example', squadIds: [] },
  { id: 'stf-11', name: 'Rahul Menon', role: 'coach', phone: '9841650092', email: 'rahul.m@academy.example', squadIds: [] },
];

export const batches: Batch[] = [
  { id: 'bt-an-eve', name: 'Anna Nagar evening', days: ['Mon', 'Wed', 'Fri'], startTime: '16:30', endTime: '18:00', locationId: 'loc-annanagar' },
  { id: 'bt-an-morn', name: 'Anna Nagar morning', days: ['Tue', 'Thu', 'Sat'], startTime: '06:00', endTime: '07:30', locationId: 'loc-annanagar' },
  { id: 'bt-vl-eve', name: 'Velachery evening', days: ['Mon', 'Wed', 'Fri'], startTime: '17:00', endTime: '18:30', locationId: 'loc-velachery' },
  { id: 'bt-vl-wknd', name: 'Velachery weekend', days: ['Sat', 'Sun'], startTime: '07:00', endTime: '09:00', locationId: 'loc-velachery' },
  { id: 'bt-omr-tt', name: 'OMR Tue–Thu evening', days: ['Tue', 'Thu'], startTime: '17:30', endTime: '19:00', locationId: 'loc-omr' },
  { id: 'bt-omr-mwf', name: 'OMR late evening', days: ['Mon', 'Wed', 'Fri'], startTime: '18:30', endTime: '20:00', locationId: 'loc-omr' },
];

/** Each squad trains in one batch; `batchId` here drives session generation. */
export const squads: Array<Squad & { batchId: string; size: number }> = [
  { id: 'sq-u8', name: 'U8 Cubs', ageGroup: 'U8', coachId: 'stf-06', batchId: 'bt-an-eve', size: 24 },
  { id: 'sq-u10a', name: 'U10 Juniors A', ageGroup: 'U10', coachId: 'stf-06', batchId: 'bt-an-eve', size: 30 },
  { id: 'sq-u10b', name: 'U10 Juniors B', ageGroup: 'U10', coachId: 'stf-07', batchId: 'bt-vl-wknd', size: 28 },
  { id: 'sq-u12a', name: 'U12 Development A', ageGroup: 'U12', coachId: 'stf-07', batchId: 'bt-vl-eve', size: 32 },
  { id: 'sq-u12b', name: 'U12 Development B', ageGroup: 'U12', coachId: 'stf-08', batchId: 'bt-omr-tt', size: 30 },
  { id: 'sq-u12g', name: 'U12 Girls', ageGroup: 'U12', coachId: 'stf-04', batchId: 'bt-vl-wknd', size: 22 },
  { id: 'sq-u14a', name: 'U14 Academy A', ageGroup: 'U14', coachId: 'stf-03', batchId: 'bt-an-morn', size: 30 },
  { id: 'sq-u14b', name: 'U14 Academy B', ageGroup: 'U14', coachId: 'stf-08', batchId: 'bt-omr-mwf', size: 28 },
  { id: 'sq-u14g', name: 'U14 Girls', ageGroup: 'U14', coachId: 'stf-04', batchId: 'bt-omr-tt', size: 20 },
  { id: 'sq-u16a', name: 'U16 Academy', ageGroup: 'U16', coachId: 'stf-03', batchId: 'bt-an-morn', size: 28 },
  { id: 'sq-u16e', name: 'U16 Elite', ageGroup: 'U16', coachId: 'stf-05', batchId: 'bt-omr-tt', size: 22 },
  { id: 'sq-u18e', name: 'U18 Elite', ageGroup: 'U18', coachId: 'stf-05', batchId: 'bt-vl-eve', size: 24 },
];
