'use client';
import { use } from 'react';
import Link from 'next/link';
import { ArrowLeft, Printer } from 'lucide-react';
import { useApi } from '@/lib/useApi';
import { fmtDate, fullName, inr, monthName } from '@/lib/format';
import { Button, ErrorState, Loading, StatusBadge } from '@/components/ui';

interface Line { name: string; kind: 'EARNING' | 'DEDUCTION'; amount: number }
interface Slip { id: string; number: string; issuedAt: string; entry: { gross: number; deductions: number; net: number; unpaidDays: number; overtimeMinutes: number; breakdown: Line[]; run: { periodYear: number; periodMonth: number; status: string; workingDays: number }; employee: { employeeCode: string; firstName: string; lastName: string; email: string; joiningDate: string; department: { name: string } | null; designation: { title: string } | null } } }

/** Indian-style amount in words (rupees only) */
function inWords(paise: number) {
  const a = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  const two = (n: number) => (n < 20 ? a[n] : `${b[Math.floor(n / 10)]}${n % 10 ? ' ' + a[n % 10] : ''}`);
  const three = (n: number) => `${n >= 100 ? a[Math.floor(n / 100)] + ' Hundred' + (n % 100 ? ' ' : '') : ''}${two(n % 100)}`;
  let n = Math.floor(paise / 100);
  if (n === 0) return 'Zero Rupees Only';
  const parts: string[] = [];
  const cr = Math.floor(n / 1e7); n %= 1e7; const lk = Math.floor(n / 1e5); n %= 1e5; const th = Math.floor(n / 1e3); n %= 1e3;
  if (cr) parts.push(`${three(cr)} Crore`); if (lk) parts.push(`${two(lk)} Lakh`); if (th) parts.push(`${two(th)} Thousand`); if (n) parts.push(three(n));
  return `${parts.join(' ')} Rupees Only`;
}

export default function PayslipPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data: p, loading, error } = useApi<Slip>(`/api/payslips/${id}`);
  if (loading) return <Loading />;
  if (error || !p) return <ErrorState message={error?.message ?? 'Not found'} />;
  const e = p.entry;
  const earnings = e.breakdown.filter((l) => l.kind === 'EARNING');
  const deductions = e.breakdown.filter((l) => l.kind === 'DEDUCTION');
  const rows = Math.max(earnings.length, deductions.length);

  return (
    <>
      <div className="mb-4 flex items-center justify-between print:hidden">
        <Link href="/payslips" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-700"><ArrowLeft className="h-4 w-4" />Payslips</Link>
        <Button icon={Printer} onClick={() => window.print()}>Print / Save as PDF</Button>
      </div>
      <div className="mx-auto max-w-3xl rounded-xl border border-slate-200 bg-white p-8 shadow-sm print:max-w-none print:rounded-none print:border-0 print:p-0 print:shadow-none">
        <div className="flex items-start justify-between border-b-2 border-slate-900 pb-5">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-gradient-to-br from-brand-500 to-violet-600 text-lg font-bold text-white print:bg-slate-900">P</div>
            <div><p className="text-lg font-semibold text-slate-900">PeopleCore Demo Pvt. Ltd.</p><p className="text-xs text-slate-500">Synthetic company · for demonstration only</p></div>
          </div>
          <div className="text-right"><p className="text-xl font-semibold tracking-tight text-slate-900">PAYSLIP</p><p className="text-sm text-slate-500">{monthName(e.run.periodYear, e.run.periodMonth)}</p><p className="mt-1 font-mono text-xs text-slate-400">{p.number}</p></div>
        </div>
        <div className="grid grid-cols-2 gap-x-8 gap-y-2 py-5 text-sm">
          {[['Employee', fullName(e.employee)], ['Employee ID', e.employee.employeeCode], ['Department', e.employee.department?.name ?? '—'], ['Designation', e.employee.designation?.title ?? '—'],
            ['Date of joining', fmtDate(e.employee.joiningDate)], ['Working days', e.run.workingDays], ['Unpaid days', e.unpaidDays], ['Overtime hours', (e.overtimeMinutes / 60).toFixed(1)]].map(([k, v]) => (
            <div key={k as string} className="flex justify-between border-b border-dashed border-slate-200 pb-1"><span className="text-slate-500">{k}</span><span className="font-medium text-slate-800">{v}</span></div>
          ))}
        </div>
        <table className="w-full border border-slate-200 text-sm">
          <thead><tr className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500"><th className="px-3 py-2">Earnings</th><th className="px-3 py-2 text-right">Amount</th><th className="border-l border-slate-200 px-3 py-2">Deductions</th><th className="px-3 py-2 text-right">Amount</th></tr></thead>
          <tbody>
            {Array.from({ length: rows }).map((_, i) => (
              <tr key={i} className="border-t border-slate-100">
                <td className="px-3 py-2">{earnings[i]?.name}</td><td className="px-3 py-2 text-right tabular-nums">{earnings[i] && inr(earnings[i].amount)}</td>
                <td className="border-l border-slate-200 px-3 py-2">{deductions[i]?.name}</td><td className="px-3 py-2 text-right tabular-nums">{deductions[i] && inr(deductions[i].amount)}</td>
              </tr>
            ))}
            <tr className="border-t-2 border-slate-300 font-semibold"><td className="px-3 py-2">Gross earnings</td><td className="px-3 py-2 text-right tabular-nums">{inr(e.gross)}</td><td className="border-l border-slate-200 px-3 py-2">Total deductions</td><td className="px-3 py-2 text-right tabular-nums">{inr(e.deductions)}</td></tr>
          </tbody>
        </table>
        <div className="mt-5 flex items-center justify-between rounded-lg bg-slate-900 px-5 py-4 text-white print:border print:border-slate-900 print:bg-white print:text-slate-900">
          <div><p className="text-xs uppercase tracking-wide opacity-70">Net pay</p><p className="text-xs opacity-70">{inWords(e.net)}</p></div>
          <p className="text-2xl font-semibold tabular-nums">{inr(e.net)}</p>
        </div>
        <div className="mt-6 flex items-center justify-between text-xs text-slate-400">
          <span>Issued {fmtDate(p.issuedAt)} · Run status <span className="print:hidden"><StatusBadge status={e.run.status} /></span><span className="hidden print:inline">{e.run.status}</span></span>
          <span>Computer-generated payslip — no signature required. Synthetic data.</span>
        </div>
      </div>
    </>
  );
}
