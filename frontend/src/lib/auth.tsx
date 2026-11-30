'use client';
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, getToken, setToken } from './api';

export type Role = 'EMPLOYEE' | 'MANAGER' | 'HR' | 'PAYROLL' | 'ADMIN';
export interface Me {
  id: string; email: string; role: Role; employeeId: string | null;
  employee: { id: string; employeeCode: string; firstName: string; lastName: string; department?: { name: string } | null; designation?: { title: string } | null } | null;
}
interface AuthCtx { user: Me | null; loading: boolean; login: (email: string, password: string) => Promise<void>; logout: () => void; can: (...roles: Role[]) => boolean }
const Ctx = createContext<AuthCtx>(null as unknown as AuthCtx);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!getToken()) { setLoading(false); return; }
    api<Me>('/api/auth/me').then(setUser).catch(() => setToken(null)).finally(() => setLoading(false));
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const r = await api<{ token: string }>('/api/auth/login', { method: 'POST', json: { email, password } });
    setToken(r.token);
    setUser(await api<Me>('/api/auth/me'));
  }, []);
  const logout = useCallback(() => { setToken(null); setUser(null); window.location.href = '/login'; }, []);
  /** ADMIN implicitly has every role */
  const can = useCallback((...roles: Role[]) => !!user && (user.role === 'ADMIN' || roles.includes(user.role)), [user]);

  return <Ctx.Provider value={{ user, loading, login, logout, can }}>{children}</Ctx.Provider>;
}
export const useAuth = () => useContext(Ctx);

export const ROLE_LABEL: Record<Role, string> = { EMPLOYEE: 'Employee', MANAGER: 'Manager', HR: 'HR Officer', PAYROLL: 'Payroll Specialist', ADMIN: 'Administrator' };
