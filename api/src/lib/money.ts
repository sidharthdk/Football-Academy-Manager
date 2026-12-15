/**
 * Monetary helpers — all DB values are stored as integer paise (*_paise).
 * Convert to INR rupees only at presentation boundaries.
 */

export function rupeesToPaise(rupees: number): number {
  if (!Number.isFinite(rupees) || rupees < 0) {
    throw new RangeError('Rupee amount must be a non-negative finite number.');
  }
  return Math.round(rupees * 100);
}

export function paiseToRupees(paise: number): number {
  if (!Number.isSafeInteger(paise)) {
    throw new RangeError('Paise amount must be a safe integer.');
  }
  return paise / 100;
}

const inrFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

export function formatPaiseINR(paise: number): string {
  return inrFormatter.format(paiseToRupees(paise));
}
