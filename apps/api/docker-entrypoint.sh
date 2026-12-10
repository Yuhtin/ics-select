#!/bin/sh
set -e

echo "[entrypoint] Applying Prisma migrations..."
prisma migrate deploy --schema=/app/node_modules/@ics-select/prisma/prisma/schema.prisma
echo "[entrypoint] Migrations complete. Starting API..."

# The coding problems ship with the image, like the migrations: the content
# CI validated is upserted while the API starts. It runs beside the API so a
# large battery never delays the start, and a failure is logged without
# stopping the container: the API keeps serving the content already stored.
# Set SKIP_PROBLEMS_SEED=1 to start without it.
if [ "${SKIP_PROBLEMS_SEED:-0}" != "1" ] && [ -f dist/scripts/seed-problems.js ]; then
  echo "[entrypoint] Seeding the coding problems beside the API..."
  # Waits for the API to finish starting, so the two do not peak together.
  (sleep "${PROBLEMS_SEED_DELAY_SECONDS:-20}"; exec node dist/scripts/seed-problems.js) &
else
  echo "[entrypoint] Coding problems seed skipped."
fi

exec "$@"
