#!/bin/sh
set -e
echo "Applying database migrations…"
npx prisma migrate deploy
if [ "$RUN_SEED" = "true" ]; then
  echo "Seeding synthetic demo data (only if the database is empty)…"
  SEED_ONLY_IF_EMPTY=true npx tsx prisma/seed.ts
fi
exec node dist/server.js
