'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  LayoutDashboard, Users, Building2, ClipboardCheck, CalendarClock, Clock, Plane, Wallet, FileText, Star, FolderOpen,
  BarChart3, ScrollText, ShieldCheck, LogOut, Menu, X, UserCircle2, BookOpen,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useAuth, Role, ROLE_LABEL } from '@/lib/auth';
import { API_URL } from '@/lib/api';
import { Avatar, Loading, cn } from './ui';

type NavItem = { href: string; label: string; icon: LucideIcon; roles?: Role[] };
const NAV: { section: string; items: NavItem[] }[] = [
  { section: 'Overview', items: [{ href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard }] },
  { section: 'People', items: [
    { href: '/employees', label: 'Employees', icon: Users, roles: ['HR', 'PAYROLL', 'MANAGER'] },
    { href: '/departments', label: 'Organization', icon: Building2 },
    { href: '/onboarding', label: 'Onboarding', icon: ClipboardCheck, roles: ['HR', 'MANAGER'] },
    { href: '/performance', label: 'Performance', icon: Star },
    { href: '/documents', label: 'Documents', icon: FolderOpen },
  ] },
  { section: 'Time', items: [
    { href: '/attendance', label: 'Attendance', icon: Clock },
    { href: '/shifts', label: 'Shifts', icon: CalendarClock, roles: ['HR', 'MANAGER'] },
    { href: '/leaves', label: 'Leave', icon: Plane },
  ] },
  { section: 'Pay', items: [
    { href: '/payroll', label: 'Payroll', icon: Wallet, roles: ['PAYROLL'] },
    { href: '/payslips', label: 'Payslips', icon: FileText },
  ] },
  { section: 'Insights & Admin', items: [
    { href: '/analytics', label: 'Workforce Analytics', icon: BarChart3, roles: ['HR', 'MANAGER', 'PAYROLL'] },
    { href: '/audit-logs', label: 'Audit Logs', icon: ScrollText, roles: ['ADMIN'] },
    { href: '/users', label: 'Users & Roles', icon: ShieldCheck, roles: ['ADMIN'] },
  ] },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, loading, logout, can } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  useEffect(() => { if (!loading && !user) router.replace('/login'); }, [loading, user, router]);
  useEffect(() => setOpen(false), [pathname]);
  if (loading || !user) return <div className="min-h-screen"><Loading label="Loading PeopleCore…" /></div>;

  const name = user.employee ? `${user.employee.firstName} ${user.employee.lastName}` : user.email;
  const nav = NAV.map((s) => ({ ...s, items: s.items.filter((i) => !i.roles || can(...i.roles)) })).filter((s) => s.items.length);

  const sidebar = (
    <nav className="flex h-full flex-col">
      <div className="flex items-center gap-2.5 px-5 py-5">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br from-brand-500 to-violet-600 font-bold text-white shadow">P</div>
        <div><p className="font-semibold leading-tight text-white">PeopleCore</p><p className="text-[11px] text-slate-400">HRMS Platform</p></div>
      </div>
      <div className="flex-1 space-y-5 overflow-y-auto px-3 pb-4">
        {nav.map((s) => (
          <div key={s.section}>
            <p className="px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">{s.section}</p>
            {s.items.map((i) => {
              const active = pathname === i.href || pathname.startsWith(i.href + '/');
              return (
                <Link key={i.href} href={i.href} className={cn('mb-0.5 flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition', active ? 'bg-white/10 font-medium text-white' : 'text-slate-400 hover:bg-white/5 hover:text-slate-200')}>
                  <i.icon className="h-4 w-4" />{i.label}
                </Link>
              );
            })}
          </div>
        ))}
        {user.employeeId && (
          <div>
            <p className="px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">Me</p>
            <Link href={`/employees/${user.employeeId}`} className={cn('flex items-center gap-3 rounded-lg px-3 py-2 text-sm', pathname === `/employees/${user.employeeId}` ? 'bg-white/10 text-white' : 'text-slate-400 hover:bg-white/5 hover:text-slate-200')}>
              <UserCircle2 className="h-4 w-4" />My Profile
            </Link>
            <a href={`${API_URL}/api/docs`} target="_blank" rel="noreferrer" className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-slate-400 hover:bg-white/5 hover:text-slate-200">
              <BookOpen className="h-4 w-4" />API Docs
            </a>
          </div>
        )}
      </div>
    </nav>
  );

  return (
    <div className="min-h-screen">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 bg-slate-900 lg:block print:hidden">{sidebar}</aside>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden print:hidden">
          <div className="absolute inset-0 bg-slate-900/50" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-64 bg-slate-900">
            <button className="absolute right-3 top-5 text-slate-400" onClick={() => setOpen(false)}><X className="h-5 w-5" /></button>
            {sidebar}
          </aside>
        </div>
      )}
      <div className="lg:pl-64 print:pl-0">
        <header className="sticky top-0 z-20 flex h-16 items-center gap-4 border-b border-slate-200 bg-white/85 px-4 backdrop-blur sm:px-6 print:hidden">
          <button className="text-slate-500 lg:hidden" onClick={() => setOpen(true)}><Menu className="h-5 w-5" /></button>
          <div className="hidden text-sm text-slate-500 sm:block">{new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</div>
          <div className="ml-auto flex items-center gap-3">
            <div className="text-right">
              <p className="text-sm font-medium text-slate-800">{name}</p>
              <p className="text-xs text-slate-500">{ROLE_LABEL[user.role]}{user.employee?.designation ? ` · ${user.employee.designation.title}` : ''}</p>
            </div>
            <Avatar name={name} />
            <button onClick={logout} title="Sign out" className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-600"><LogOut className="h-4 w-4" /></button>
          </div>
        </header>
        <main className="mx-auto max-w-7xl p-4 sm:p-6 lg:p-8 print:max-w-none print:p-0">{children}</main>
      </div>
    </div>
  );
}

/** Page-level guard: renders an access-denied state for roles that shouldn't see the page. */
export function RequireRole({ roles, children }: { roles: Role[]; children: React.ReactNode }) {
  const { can } = useAuth();
  if (!can(...roles)) return (
    <div className="flex flex-col items-center py-24 text-center">
      <ShieldCheck className="h-10 w-10 text-slate-300" />
      <p className="mt-3 font-medium text-slate-700">Access restricted</p>
      <p className="mt-1 text-sm text-slate-500">Your role does not have permission to view this page.</p>
    </div>
  );
  return <>{children}</>;
}
