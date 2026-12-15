export const AGE_GROUPS = ['U8', 'U10', 'U12', 'U14', 'U16', 'U18'] as const;
export type AgeGroup = (typeof AGE_GROUPS)[number];

export interface AgeCutoffPolicy {
  mode: 'calendar_year' | 'custom_cutoff';
  cutoffMonth: number; // 1–12
  cutoffDay: number; // 1–31
}

/** Standard AIFF/FIFA youth cutoff: player's age on 1 January of the season year. */
export const DEFAULT_AGE_CUTOFF_POLICY: AgeCutoffPolicy = {
  mode: 'calendar_year',
  cutoffMonth: 1,
  cutoffDay: 1,
};

function parseDateParts(isoDate: string): { year: number; month: number; day: number } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) throw new Error(`Invalid ISO date: ${isoDate}`);
  return {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
  };
}

/**
 * Computes the biological eligible age group from date_of_birth and the academy's
 * cutoff policy. Squads remain authoritative for enrollment (allowing "playing up").
 */
export function computeEligibleAgeGroup(
  dateOfBirth: string,
  referenceDate: string,
  policy: AgeCutoffPolicy = DEFAULT_AGE_CUTOFF_POLICY,
): AgeGroup | null {
  const dob = parseDateParts(dateOfBirth);
  const ref = parseDateParts(referenceDate);

  // Determine the current season's cutoff date
  let seasonYear = ref.year;
  if (
    ref.month < policy.cutoffMonth ||
    (ref.month === policy.cutoffMonth && ref.day < policy.cutoffDay)
  ) {
    seasonYear -= 1;
  }

  let ageAtCutoff = seasonYear - dob.year;
  if (
    policy.cutoffMonth < dob.month ||
    (policy.cutoffMonth === dob.month && policy.cutoffDay < dob.day)
  ) {
    ageAtCutoff -= 1;
  }

  if (ageAtCutoff < 0) return null;

  for (const band of AGE_GROUPS) {
    const upper = Number(band.slice(1));
    if (ageAtCutoff < upper) return band;
  }
  return null;
}

export function isPlayingUp(eligibleAgeGroup: AgeGroup | null, squadAgeGroup: AgeGroup): boolean {
  if (!eligibleAgeGroup) return false;
  return Number(squadAgeGroup.slice(1)) > Number(eligibleAgeGroup.slice(1));
}
