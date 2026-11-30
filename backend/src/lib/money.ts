/**
 * Integer money helpers. All amounts are integer paise (1 INR = 100 paise).
 * Percentages are expressed in basis points (1% = 100 bps) so every value stays an integer.
 */

/** Integer division rounded half-up (for non-negative numerators). Exact for safe integers. */
export function roundDiv(numerator: number, denominator: number): number {
  if (!Number.isInteger(numerator) || !Number.isInteger(denominator)) {
    throw new Error('roundDiv expects integers');
  }
  if (denominator <= 0) throw new Error('denominator must be positive');
  const sign = numerator < 0 ? -1 : 1;
  const n = Math.abs(numerator);
  return sign * Math.floor((2 * n + denominator) / (2 * denominator));
}

/** amount * bps / 10000, rounded half-up. */
export function applyBps(amount: number, bps: number): number {
  return roundDiv(amount * bps, 10_000);
}

export function rupeesToPaise(rupees: number): number {
  // Accept up to 2 decimal places from user input; round to nearest paisa via string parsing
  const [whole, frac = ''] = rupees.toFixed(2).split('.');
  const sign = whole.startsWith('-') ? -1 : 1;
  return sign * (Math.abs(parseInt(whole, 10)) * 100 + parseInt(frac.padEnd(2, '0'), 10));
}

export function formatPaise(paise: number): string {
  const sign = paise < 0 ? '-' : '';
  const abs = Math.abs(paise);
  return `${sign}₹${Math.floor(abs / 100).toLocaleString('en-IN')}.${String(abs % 100).padStart(2, '0')}`;
}
