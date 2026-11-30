/**
 * PeopleCore payroll calculation engine (pure, deterministic, integer-only).
 *
 * Inputs are integer paise / minutes / days. Steps:
 *  1. basic                      = employee monthly basic
 *  2. allowances                 = Σ ALLOWANCE components (FIXED or % of basic)
 *  3. bonus                      = Σ BONUS components (FIXED or % of basic)
 *  4. overtimePay                = basic / (workingDays × 8h) × overtimeHours × OVERTIME_MULTIPLIER (1.5)
 *  5. unpaidDeduction            = (basic + allowances) / workingDays × unpaidDays
 *  6. gross                      = basic + allowances + bonus + overtimePay
 *  7. deductions                 = Σ DEDUCTION components (FIXED, % of basic, or % of gross)
 *  8. net                        = max(0, gross − unpaidDeduction − deductions)
 * Every division is rounded half-up to the nearest paisa via integer arithmetic.
 */
import { applyBps, roundDiv } from '../lib/money';

export type ComponentKind = 'ALLOWANCE' | 'BONUS' | 'DEDUCTION';
export type CalcType = 'FIXED' | 'PERCENT_OF_BASIC' | 'PERCENT_OF_GROSS';

export interface ComponentInput {
  name: string;
  kind: ComponentKind;
  calcType: CalcType;
  value: number; // paise for FIXED, basis points for percentages
}

export interface PayrollInput {
  basic: number;
  components: ComponentInput[];
  workingDays: number;
  overtimeMinutes: number;
  unpaidDays: number;
}

export interface LineItem {
  name: string;
  kind: 'EARNING' | 'DEDUCTION';
  amount: number;
}

export interface PayrollResult {
  basic: number;
  allowances: number;
  bonus: number;
  overtimePay: number;
  overtimeMinutes: number;
  unpaidDays: number;
  unpaidDeduction: number;
  gross: number;
  deductions: number;
  net: number;
  lines: LineItem[];
}

export const STANDARD_HOURS_PER_DAY = 8;
/** Overtime multiplier as a fraction 3/2 = 1.5× to stay integer-safe. */
export const OVERTIME_NUM = 3;
export const OVERTIME_DEN = 2;

function componentAmount(c: ComponentInput, basic: number, gross: number): number {
  if (c.value < 0) throw new Error(`Component ${c.name} has a negative value`);
  switch (c.calcType) {
    case 'FIXED':
      return c.value;
    case 'PERCENT_OF_BASIC':
      return applyBps(basic, c.value);
    case 'PERCENT_OF_GROSS':
      return applyBps(gross, c.value);
  }
}

export function calculatePayroll(input: PayrollInput): PayrollResult {
  const { basic, components, workingDays, overtimeMinutes, unpaidDays } = input;
  if (!Number.isInteger(basic) || basic < 0) throw new Error('basic must be a non-negative integer (paise)');
  if (!Number.isInteger(workingDays) || workingDays <= 0) throw new Error('workingDays must be a positive integer');
  if (overtimeMinutes < 0 || unpaidDays < 0) throw new Error('overtime and unpaid days cannot be negative');
  const cappedUnpaid = Math.min(unpaidDays, workingDays);

  const lines: LineItem[] = [{ name: 'Basic Salary', kind: 'EARNING', amount: basic }];

  let allowances = 0;
  let bonus = 0;
  for (const c of components.filter((x) => x.kind !== 'DEDUCTION')) {
    if (c.calcType === 'PERCENT_OF_GROSS') throw new Error('Earnings cannot be a percent of gross');
    const amt = componentAmount(c, basic, 0);
    if (c.kind === 'ALLOWANCE') allowances += amt;
    else bonus += amt;
    lines.push({ name: c.name, kind: 'EARNING', amount: amt });
  }

  // overtime: basic × minutes × 3 / (workingDays × 8 × 60 × 2)
  const overtimePay = overtimeMinutes > 0
    ? roundDiv(basic * overtimeMinutes * OVERTIME_NUM, workingDays * STANDARD_HOURS_PER_DAY * 60 * OVERTIME_DEN)
    : 0;
  if (overtimePay > 0) lines.push({ name: `Overtime (${(overtimeMinutes / 60).toFixed(1)} h @1.5x)`, kind: 'EARNING', amount: overtimePay });

  const gross = basic + allowances + bonus + overtimePay;

  const unpaidDeduction = cappedUnpaid > 0 ? roundDiv((basic + allowances) * cappedUnpaid, workingDays) : 0;
  if (unpaidDeduction > 0) lines.push({ name: `Unpaid leave / absence (${cappedUnpaid} day${cappedUnpaid > 1 ? 's' : ''})`, kind: 'DEDUCTION', amount: unpaidDeduction });

  let deductions = 0;
  for (const c of components.filter((x) => x.kind === 'DEDUCTION')) {
    const amt = componentAmount(c, basic, gross);
    deductions += amt;
    lines.push({ name: c.name, kind: 'DEDUCTION', amount: amt });
  }

  const net = Math.max(0, gross - unpaidDeduction - deductions);
  return {
    basic, allowances, bonus, overtimePay, overtimeMinutes, unpaidDays: cappedUnpaid,
    unpaidDeduction, gross, deductions: deductions + unpaidDeduction, net, lines,
  };
}

/** Mon–Fri count for a calendar month. */
export function workingDaysInMonth(year: number, month: number): number {
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  let count = 0;
  for (let d = 1; d <= days; d++) {
    const wd = new Date(Date.UTC(year, month - 1, d)).getUTCDay();
    if (wd !== 0 && wd !== 6) count++;
  }
  return count;
}
