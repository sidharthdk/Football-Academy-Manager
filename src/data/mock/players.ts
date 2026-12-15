import type { Guardian, Player, PlayerStatus, RegistrationStatus } from '@/types/domain';
import { addDays, todayISO } from '@/lib/format';
import { createRandom } from './random';
import { squads } from './reference';

/**
 * Generated player register (~320 players). SAMPLE DATA — fictional names and
 * phone numbers following Indian mobile formats.
 */

const boyNames = [
  'Aadhav', 'Arjun', 'Aditya', 'Akash', 'Ashwin', 'Bharath', 'Dhruv', 'Dinesh', 'Gautham', 'Harish',
  'Hari', 'Ishaan', 'Jai', 'Kabir', 'Kavin', 'Karthik', 'Lokesh', 'Madhav', 'Manoj', 'Mithun',
  'Naveen', 'Nikhil', 'Pranav', 'Pradeep', 'Rahul', 'Rohan', 'Sanjay', 'Saravanan', 'Shreyas', 'Siddharth',
  'Surya', 'Tarun', 'Varun', 'Vikram', 'Vishal', 'Yash', 'Joel', 'Aaron', 'Faizan', 'Imran',
  'Kevin', 'Nithin', 'Rithvik', 'Sai', 'Tejas', 'Vetri', 'Yuvan', 'Abishek', 'Daniel', 'Sameer',
];
const girlNames = [
  'Aadhya', 'Ananya', 'Aishwarya', 'Bhavana', 'Diya', 'Divya', 'Harini', 'Ishita', 'Janani', 'Kavya',
  'Keerthana', 'Lavanya', 'Meera', 'Nandini', 'Nila', 'Pooja', 'Riya', 'Sahana', 'Sneha', 'Swetha',
  'Tanvi', 'Vaishnavi', 'Yazhini', 'Zara', 'Aleena', 'Fathima', 'Shreya', 'Varsha', 'Mahathi', 'Anjali',
];
const surnames = [
  'Ramesh', 'Kumar', 'Subramanian', 'Krishnan', 'Venkatesan', 'Iyer', 'Nair', 'Menon', 'Pillai', 'Reddy',
  'Rajan', 'Murugan', 'Sundaram', 'Balaji', 'Natarajan', 'Srinivasan', 'Prakash', 'Joseph', 'Thomas', 'Fernandes',
  'Khan', 'Rahman', 'Sharma', 'Gupta', 'Shetty', 'Chandran', 'Ganesan', 'Raghunathan', 'Selvam', 'Anand',
  'Mohan', 'Shankar', 'Arumugam', 'Elango', 'Varghese', 'D’Souza', 'Hussain', 'Jain', 'Rao', 'Sekar',
];
const fatherNames = [
  'Ramesh', 'Senthil', 'Prakash', 'Rajesh', 'Murali', 'Ganesh', 'Suresh', 'Vijay', 'Anand', 'Balaji',
  'Kannan', 'Ravi', 'Shankar', 'Thomas', 'Abdul', 'Sathish', 'Mahesh', 'Venkat', 'Srinivas', 'Dinesh',
];
const motherNames = [
  'Lakshmi', 'Kavitha', 'Priya', 'Revathi', 'Sangeetha', 'Deepa', 'Meena', 'Vidya', 'Shalini', 'Geetha',
  'Anitha', 'Sudha', 'Mary', 'Ayesha', 'Uma', 'Padma', 'Radha', 'Jaya', 'Nirmala', 'Bhuvana',
];
const mobilePrefixes = ['98401', '98410', '94440', '94441', '90030', '91766', '73580', '89391', '99620', '95000', '97890', '63811'];
const positions = ['Goalkeeper', 'Defender', 'Defender', 'Midfielder', 'Midfielder', 'Forward'] as const;

function randomPhone(rand: ReturnType<typeof createRandom>): string {
  return `${rand.pick(mobilePrefixes)}${String(rand.int(0, 99999)).padStart(5, '0')}`;
}

function emailFor(name: string, rand: ReturnType<typeof createRandom>): string | undefined {
  if (rand.chance(0.25)) return undefined;
  const handle = name.toLowerCase().replace(/[^a-z]/g, '');
  return `${handle}${rand.int(1, 99)}@${rand.pick(['gmail.com', 'yahoo.co.in', 'outlook.com'])}`;
}

export function generatePlayers(today = todayISO()): Player[] {
  const rand = createRandom(20261215);
  const players: Player[] = [];
  let seq = 1;

  for (const squad of squads) {
    const isGirls = squad.name.includes('Girls');
    const upper = Number(squad.ageGroup.slice(1));

    for (let i = 0; i < squad.size; i++) {
      const firstName = rand.pick(isGirls ? girlNames : rand.chance(0.88) ? boyNames : girlNames);
      const lastName = rand.pick(surnames);
      // Age between (upper - 2) and (upper - 1) years, plus random days
      const ageYears = upper - 2 + (rand.chance(0.5) ? 1 : 0);
      const dateOfBirth = addDays(today, -(ageYears * 365 + rand.int(10, 350)));

      const isMother = rand.chance(0.45);
      const guardianFirst = isMother ? rand.pick(motherNames) : rand.pick(fatherNames);
      const guardian: Guardian = {
        name: `${guardianFirst} ${lastName}`,
        relation: rand.chance(0.04) ? 'Guardian' : isMother ? 'Mother' : 'Father',
        phone: randomPhone(rand),
        email: emailFor(guardianFirst, rand),
      };

      const statusRoll = rand.next();
      const status: PlayerStatus =
        statusRoll < 0.86 ? 'active' : statusRoll < 0.91 ? 'trial' : statusRoll < 0.96 ? 'on-hold' : 'inactive';

      const regRoll = rand.next();
      const registrationStatus: RegistrationStatus =
        status === 'trial'
          ? 'documents-pending'
          : regRoll < 0.84
            ? 'complete'
            : regRoll < 0.91
              ? 'consent-pending'
              : regRoll < 0.96
                ? 'documents-pending'
                : 'fee-pending';

      players.push({
        id: `pl-${String(seq).padStart(4, '0')}`,
        firstName,
        lastName,
        dateOfBirth,
        ageGroup: squad.ageGroup,
        squadId: squad.id,
        batchId: squad.batchId,
        status,
        registrationStatus,
        guardian,
        joinedOn: status === 'trial' ? addDays(today, -rand.int(1, 12)) : addDays(today, -rand.int(30, 1100)),
        preferredPosition: rand.pick(positions),
      });
      seq++;
    }
  }
  return players;
}
