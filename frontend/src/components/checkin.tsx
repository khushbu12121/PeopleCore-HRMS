'use client';
import { useState } from 'react';
import { LogIn, LogOut, Timer } from 'lucide-react';
import { api } from '@/lib/api';
import { useApi } from '@/lib/useApi';
import { fmtTime, hours } from '@/lib/format';
import { Button, Card, StatusBadge } from './ui';
import { useToast } from './toast';

interface Rec { status: string; checkIn: string | null; checkOut: string | null; workMinutes: number; overtimeMinutes: number }

export function CheckInCard({ onChange }: { onChange?: () => void }) {
  const { data, reload, loading } = useApi<Rec | null>('/api/attendance/today');
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const act = async (kind: 'check-in' | 'check-out') => {
    setBusy(true);
    try {
      const r = await api<Rec>(`/api/attendance/${kind}`, { method: 'POST' });
      toast.success(kind === 'check-in' ? `Checked in at ${fmtTime(r.checkIn)} (${r.status.toLowerCase()})` : `Checked out — worked ${hours(r.workMinutes)}`);
      reload(); onChange?.();
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <Card className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center">
      <div className="rounded-lg bg-brand-50 p-3 text-brand-600"><Timer className="h-6 w-6" /></div>
      <div className="flex-1">
        <p className="font-medium text-slate-900">Today&apos;s attendance</p>
        <p className="mt-0.5 text-sm text-slate-500">
          {loading ? 'Loading…' : !data ? 'You have not checked in yet.' : (
            <>In {fmtTime(data.checkIn)}{data.checkOut && <> · Out {fmtTime(data.checkOut)} · {hours(data.workMinutes)}{data.overtimeMinutes > 0 && ` (+${hours(data.overtimeMinutes)} OT)`}</>} <span className="ml-1"><StatusBadge status={data.status} /></span></>
          )}
        </p>
      </div>
      <div className="flex gap-2">
        <Button icon={LogIn} loading={busy} disabled={!!data?.checkIn || !!data} onClick={() => act('check-in')}>Check in</Button>
        <Button icon={LogOut} variant="secondary" loading={busy} disabled={!data?.checkIn || !!data?.checkOut} onClick={() => act('check-out')}>Check out</Button>
      </div>
    </Card>
  );
}
