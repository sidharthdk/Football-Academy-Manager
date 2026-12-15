import { describe, expect, it } from 'vitest';
import { computeEligibleAgeGroup, DEFAULT_AGE_CUTOFF_POLICY, isPlayingUp } from '../../src/lib/ageGroup.js';
import { formatPaiseINR, paiseToRupees, rupeesToPaise } from '../../src/lib/money.js';

describe('money helpers (integer paise)', () => {
  it('converts between rupees and integer paise without float drift', () => {
    expect(rupeesToPaise(3800)).toBe(380000);
    expect(rupeesToPaise(10500.5)).toBe(1050050);
    expect(paiseToRupees(380000)).toBe(3800);
    expect(paiseToRupees(1050050)).toBe(10500.5);
  });

  it('formats paise in Indian rupee style', () => {
    expect(formatPaiseINR(1050000)).toContain('10,500');
    expect(formatPaiseINR(380050)).toContain('3,800.5');
  });

  it('rejects negative or non-integer values', () => {
    expect(() => rupeesToPaise(-1)).toThrow();
    expect(() => paiseToRupees(12.5)).toThrow();
  });
});

describe('age-group cutoff policy', () => {
  it('computes eligible band on Jan 1 AIFF calendar-year cutoff', () => {
    // On 2026-12-15, cutoff is 2026-01-01.
    // Born 2013-06-10 -> age on 2026-01-01 is 12 -> U14
    expect(computeEligibleAgeGroup('2013-06-10', '2026-12-15', DEFAULT_AGE_CUTOFF_POLICY)).toBe('U14');
    // Born 2012-01-01 -> age on 2026-01-01 is 14 -> U16
    expect(computeEligibleAgeGroup('2012-01-01', '2026-12-15', DEFAULT_AGE_CUTOFF_POLICY)).toBe('U16');
  });

  it('supports custom academic-year cutoff policy (e.g., June 1)', () => {
    const juneCutoff = { mode: 'custom_cutoff' as const, cutoffMonth: 6, cutoffDay: 1 };
    // On 2026-04-15, season cutoff is 2025-06-01. Born 2015-07-01 -> age 9 on 2025-06-01 -> U10
    expect(computeEligibleAgeGroup('2015-07-01', '2026-04-15', juneCutoff)).toBe('U10');
  });

  it('detects when a student is playing up in an older squad', () => {
    expect(isPlayingUp('U12', 'U14')).toBe(true);
    expect(isPlayingUp('U14', 'U14')).toBe(false);
  });
});
