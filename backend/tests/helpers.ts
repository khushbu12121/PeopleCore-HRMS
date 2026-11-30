import request from 'supertest';
import { createApp } from '../src/app';

export const app = createApp();
export const PASSWORD = 'Password@123';

const cache: Record<string, string> = {};
export async function token(who: 'admin' | 'hr' | 'payroll' | 'manager' | 'employee') {
  if (!cache[who]) {
    const res = await request(app).post('/api/auth/login').send({ email: `${who}@peoplecore.dev`, password: PASSWORD });
    cache[who] = res.body.token;
  }
  return cache[who];
}
export const as = async (who: Parameters<typeof token>[0]) => ({ Authorization: `Bearer ${await token(who)}` });
