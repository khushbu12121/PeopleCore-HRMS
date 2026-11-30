import { describe, expect, it } from 'vitest';
import { calculatePayroll, workingDaysInMonth, ComponentInput } from '../src/services/payrollEngine';
import { applyBps, roundDiv } from '../src/lib/money';

const standard: ComponentInput[] = [
  { name: 'HRA', kind: 'ALLOWANCE', calcType: 'PERCENT_OF_BASIC', value: 4000 }, // 40%
  { name: 'Conveyance', kind: 'ALLOWANCE', calcType: 'FIXED', value: 160000 }, // ₹1,600
  { name: 'PF', kind: 'DEDUCTION', calcType: 'PERCENT_OF_BASIC', value: 1200 }, // 12%
  { name: 'PT', kind: 'DEDUCTION', calcType: 'FIXED', value: 20000 }, // ₹200
];

describe('money helpers', () => {
  it('rounds half-up with integer arithmetic', () => {
    expect(roundDiv(5, 2)).toBe(3);
    expect(roundDiv(4, 3)).toBe(1);
    expect(roundDiv(-5, 2)).toBe(-3);
    expect(applyBps(333, 5000)).toBe(167); // 166.5 → 167
  });
  it('avoids floating-point drift', () => {
    expect(applyBps(10, 1000) + applyBps(20, 1000)).toBe(3); // 0.1 + 0.2 problem does not occur
  });
});

describe('calculatePayroll', () => {
  it('computes gross, deductions and net for a standard month', () => {
    const r = calculatePayroll({ basic: 5000000, components: standard, workingDays: 22, overtimeMinutes: 0, unpaidDays: 0 });
    expect(r.allowances).toBe(2000000 + 160000);
    expect(r.gross).toBe(7160000);
    expect(r.deductions).toBe(600000 + 20000);
    expect(r.net).toBe(7160000 - 620000);
    expect(r.lines.filter((l) => l.kind === 'DEDUCTION')).toHaveLength(2);
  });

  it('pays overtime at 1.5x the hourly rate', () => {
    // hourly = 5,000,000 / (20 * 8) = 31,250 paise; 2h @1.5x = 93,750
    const r = calculatePayroll({ basic: 5000000, components: [], workingDays: 20, overtimeMinutes: 120, unpaidDays: 0 });
    expect(r.overtimePay).toBe(93750);
    expect(r.gross).toBe(5093750);
  });

  it('deducts unpaid leave pro-rata on basic + allowances', () => {
    const r = calculatePayroll({ basic: 3000000, components: standard, workingDays: 21, overtimeMinutes: 0, unpaidDays: 2 });
    const perDay = (3000000 + 1200000 + 160000) / 21;
    expect(r.unpaidDeduction).toBe(Math.round(perDay * 2));
    expect(r.net).toBe(r.gross - r.deductions);
  });

  it('rounds fractional paise half-up', () => {
    // 1,000,001 * 3 * 7 / (22 * 8 * 60 * 2) = 994.32 → 994
    const r = calculatePayroll({ basic: 1000001, components: [{ name: 'Odd', kind: 'ALLOWANCE', calcType: 'PERCENT_OF_BASIC', value: 333 }], workingDays: 22, overtimeMinutes: 7, unpaidDays: 0 });
    expect(r.overtimePay).toBe(994);
    expect(r.allowances).toBe(33300); // 33,300.03 → 33,300
    expect(Number.isInteger(r.net)).toBe(true);
  });

  it('applies percent-of-gross deductions after bonuses and overtime', () => {
    const r = calculatePayroll({
      basic: 1000000, workingDays: 20, overtimeMinutes: 0, unpaidDays: 0,
      components: [{ name: 'Bonus', kind: 'BONUS', calcType: 'FIXED', value: 500000 }, { name: 'TDS', kind: 'DEDUCTION', calcType: 'PERCENT_OF_GROSS', value: 1000 }],
    });
    expect(r.bonus).toBe(500000);
    expect(r.deductions).toBe(150000);
    expect(r.net).toBe(1350000);
  });

  it('caps unpaid days and never returns negative net', () => {
    const r = calculatePayroll({ basic: 100000, components: [{ name: 'Loan', kind: 'DEDUCTION', calcType: 'FIXED', value: 900000 }], workingDays: 20, overtimeMinutes: 0, unpaidDays: 40 });
    expect(r.unpaidDays).toBe(20);
    expect(r.net).toBe(0);
  });

  it('rejects invalid inputs', () => {
    expect(() => calculatePayroll({ basic: 100.5, components: [], workingDays: 20, overtimeMinutes: 0, unpaidDays: 0 })).toThrow();
    expect(() => calculatePayroll({ basic: 100, components: [], workingDays: 0, overtimeMinutes: 0, unpaidDays: 0 })).toThrow();
    expect(() => calculatePayroll({ basic: 100, components: [{ name: 'X', kind: 'ALLOWANCE', calcType: 'PERCENT_OF_GROSS', value: 1 }], workingDays: 20, overtimeMinutes: 0, unpaidDays: 0 })).toThrow();
  });

  it('counts weekdays in a month', () => {
    expect(workingDaysInMonth(2026, 11)).toBe(21);
    expect(workingDaysInMonth(2026, 2)).toBe(20);
  });
});
