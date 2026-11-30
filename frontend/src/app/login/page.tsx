'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Lock, Mail, ShieldCheck, Users, Wallet, Clock } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { Button, Input } from '@/components/ui';

const DEMO = [
  { role: 'Administrator', email: 'admin@peoplecore.dev' },
  { role: 'HR Officer', email: 'hr@peoplecore.dev' },
  { role: 'Payroll Specialist', email: 'payroll@peoplecore.dev' },
  { role: 'Manager', email: 'manager@peoplecore.dev' },
  { role: 'Employee', email: 'employee@peoplecore.dev' },
];

export default function LoginPage() {
  const { login, user } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState('admin@peoplecore.dev');
  const [password, setPassword] = useState('Password@123');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (user) router.replace('/dashboard'); }, [user, router]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError('');
    try { await login(email, password); router.replace('/dashboard'); }
    catch (err) { setError(err instanceof Error ? err.message : 'Login failed'); }
    finally { setBusy(false); }
  };

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="relative hidden overflow-hidden bg-slate-900 p-12 text-white lg:flex lg:flex-col">
        <div className="absolute -right-24 -top-24 h-96 w-96 rounded-full bg-brand-600/30 blur-3xl" />
        <div className="absolute -bottom-32 -left-16 h-96 w-96 rounded-full bg-violet-600/20 blur-3xl" />
        <div className="relative flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-gradient-to-br from-brand-500 to-violet-600 text-lg font-bold">P</div>
          <span className="text-xl font-semibold">PeopleCore</span>
        </div>
        <div className="relative mt-auto max-w-md">
          <h1 className="text-4xl font-semibold leading-tight">Your whole employee lifecycle, in one place.</h1>
          <p className="mt-4 text-slate-300">Onboarding, attendance, leave, payroll and performance — with role-based access and a full audit trail.</p>
          <div className="mt-10 grid grid-cols-2 gap-4 text-sm text-slate-300">
            {[[Users, 'Employee records'], [Clock, 'Attendance & shifts'], [Wallet, 'Idempotent payroll'], [ShieldCheck, 'RBAC & audit logs']].map(([Icon, t]) => {
              const I = Icon as typeof Users;
              return <div key={t as string} className="flex items-center gap-2"><I className="h-4 w-4 text-brand-200" />{t as string}</div>;
            })}
          </div>
        </div>
      </div>
      <div className="flex items-center justify-center p-6">
        <div className="w-full max-w-sm">
          <h2 className="text-2xl font-semibold text-slate-900">Sign in</h2>
          <p className="mt-1 text-sm text-slate-500">Use one of the demo accounts below.</p>
          <form onSubmit={submit} className="mt-8 space-y-4">
            <div className="relative"><Mail className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" /><Input className="pl-9" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" required /></div>
            <div className="relative"><Lock className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" /><Input className="pl-9" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password" required /></div>
            {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
            <Button type="submit" loading={busy} className="w-full">Sign in</Button>
          </form>
          <div className="mt-8 rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Demo accounts · password <code className="rounded bg-slate-100 px-1 text-slate-700">Password@123</code></p>
            <div className="mt-3 grid gap-1.5">
              {DEMO.map((d) => (
                <button key={d.email} type="button" onClick={() => { setEmail(d.email); setPassword('Password@123'); }}
                  className={`flex items-center justify-between rounded-lg px-3 py-2 text-left text-sm transition ${email === d.email ? 'bg-brand-50 text-brand-700' : 'hover:bg-slate-50'}`}>
                  <span className="font-medium">{d.role}</span><span className="text-xs text-slate-500">{d.email}</span>
                </button>
              ))}
            </div>
          </div>
          <p className="mt-6 text-center text-xs text-slate-400">All data in this demo is synthetic.</p>
        </div>
      </div>
    </div>
  );
}
