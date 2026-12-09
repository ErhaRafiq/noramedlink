#!/usr/bin/env bash
# Nightly backup, run on the server by cron (set up by server-setup.sh): the database and the uploaded reports.
# Keeps 14 days in /opt/nora/backups. Copy them off the server too (a backup on the same disk is not enough).
# Restore the database:  gunzip -c db-<date>.sql.gz | docker compose exec -T db psql -U nora -d noramedlink
set -euo pipefail
cd /opt/nora
STAMP="$(date +%F)"
OUT=/opt/nora/backups
compose() { docker compose --env-file .env --env-file .deploy.env -f docker-compose.yml "$@"; }

compose exec -T db pg_dump -U nora -d noramedlink | gzip > "$OUT/db-$STAMP.sql.gz"
# Uploads: read through the running api container so the volume name does not matter.
compose exec -T api tar -C /app/backend -cz uploads > "$OUT/uploads-$STAMP.tar.gz"

find "$OUT" -name 'db-*.sql.gz' -mtime +14 -delete
find "$OUT" -name 'uploads-*.tar.gz' -mtime +14 -delete
echo "$(date -Is) backup $STAMP ok"
