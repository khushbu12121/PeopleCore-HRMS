/* Resets the test database: drops the schema, applies the SQL migrations and seeds synthetic data. */
import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { Client } from 'pg';

export default async function setup() {
  const url = process.env.TEST_DATABASE_URL || 'postgresql://postgres:postgres@localhost:5432/peoplecore_test';
  const client = new Client({ connectionString: url });
  await client.connect();
  await client.query('DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;');
  const dir = path.join(__dirname, '..', 'prisma', 'migrations');
  for (const m of fs.readdirSync(dir).filter((d) => fs.statSync(path.join(dir, d)).isDirectory()).sort()) {
    await client.query(fs.readFileSync(path.join(dir, m, 'migration.sql'), 'utf8'));
  }
  await client.end();
  execSync('npx tsx prisma/seed.ts', { env: { ...process.env, DATABASE_URL: url, TZ: 'Asia/Kolkata' }, stdio: 'ignore' });
}
