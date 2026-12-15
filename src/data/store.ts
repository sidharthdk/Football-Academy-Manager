import type {
  ActivityEntry,
  Enquiry,
  FeeFollowUp,
  FormRequest,
  Player,
  Tournament,
  TrainingSession,
  TrialBooking,
} from '@/types/domain';
import { todayISO } from '@/lib/format';
import { generatePlayers } from './mock/players';
import { generateSessions } from './mock/sessions';
import {
  generateActivity,
  generateEnquiries,
  generateFeeFollowUps,
  generateFormRequests,
  generateTournaments,
  generateTrials,
} from './mock/pipeline';
import { batches, locations, squads, staff } from './mock/reference';

/**
 * In-memory database backing the mock API. Mutations (saving attendance,
 * adding players, cancelling sessions) persist until the page is reloaded.
 * Replace src/data/api.ts with real HTTP calls; nothing in the UI imports
 * this file directly.
 */
interface Database {
  players: Player[];
  sessions: TrainingSession[];
  enquiries: Enquiry[];
  trials: TrialBooking[];
  fees: FeeFollowUp[];
  forms: FormRequest[];
  tournaments: Tournament[];
  activity: ActivityEntry[];
}

let db: Database | null = null;

export function getDb(): Database {
  if (db) return db;
  const today = todayISO();
  const players = generatePlayers(today);
  const enquiries = generateEnquiries(today);
  db = {
    players,
    sessions: generateSessions(players, today),
    enquiries,
    trials: generateTrials(enquiries, today),
    fees: generateFeeFollowUps(players, today),
    forms: generateFormRequests(players, today),
    tournaments: generateTournaments(today),
    activity: generateActivity(today),
  };
  return db;
}

export const reference = { batches, locations, squads, staff };
