/** Date helpers. Calendar dates are stored as UTC midnight (Postgres DATE). */
export function dateOnly(input: string | Date): Date {
  if (typeof input === 'string') {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input)) throw new Error(`Invalid date: ${input}`);
    const d = new Date(`${input}T00:00:00.000Z`);
    if (isNaN(d.getTime())) throw new Error(`Invalid date: ${input}`);
    return d;
  }
  return new Date(Date.UTC(input.getFullYear(), input.getMonth(), input.getDate()));
}
/** Today's local calendar date as a UTC-midnight Date. */
export const today = () => dateOnly(new Date());
export const isoDate = (d: Date) => d.toISOString().slice(0, 10);
export function addDays(d: Date, n: number) {
  const r = new Date(d);
  r.setUTCDate(r.getUTCDate() + n);
  return r;
}
/** Count Mon–Fri days between two UTC dates inclusive. */
export function businessDaysBetween(start: Date, end: Date): number {
  let count = 0;
  for (let d = new Date(start); d <= end; d = addDays(d, 1)) {
    const wd = d.getUTCDay();
    if (wd !== 0 && wd !== 6) count++;
  }
  return count;
}
export function monthRange(year: number, month: number) {
  return { start: new Date(Date.UTC(year, month - 1, 1)), end: new Date(Date.UTC(year, month, 0)) };
}
/** "HH:MM" → minutes since midnight */
export function hmToMinutes(hm: string): number {
  const [h, m] = hm.split(':').map(Number);
  return h * 60 + m;
}
/** Shift length in minutes; supports overnight shifts (end <= start). */
export function shiftDuration(start: string, end: string): number {
  const s = hmToMinutes(start);
  const e = hmToMinutes(end);
  return e > s ? e - s : e + 1440 - s;
}
