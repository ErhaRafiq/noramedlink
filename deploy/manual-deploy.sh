#!/usr/bin/env bash
# Runs ON THE SERVER as the user that owns /opt/nora (root is fine for the first deploy).
# The source is sent to /opt/nora/src first (git archive over ssh, see docs/deployment.md). Then:
#   bash /opt/nora/src/deploy/manual-deploy.sh
# Builds both images here, starts the stack, waits for health, and shows the migration result.
set -euo pipefail
cd /opt/nora
[ -f .env ] || { echo "Missing /opt/nora/.env (copy deploy/env.production.example and edit it)."; exit 1; }
cp src/deploy/docker-compose.yml src/deploy/docker-compose.build.yml src/deploy/Caddyfile src/deploy/backup.sh .
printf 'IMAGE_PREFIX=local\nIMAGE_TAG=manual\n' > .deploy.env
# The model container (docs/medgemma.md) is part of the stack only when MEDGEMMA_ENABLED=1 is set in .env.
PROFILES=""
grep -q '^MEDGEMMA_ENABLED=1' .env && PROFILES="--profile medgemma"
compose() { docker compose $PROFILES --env-file .env --env-file .deploy.env -f docker-compose.yml -f docker-compose.build.yml "$@"; }

compose build
compose up -d --remove-orphans

for _ in $(seq 1 60); do
  api="$(docker inspect -f '{{.State.Health.Status}}' "$(compose ps -q api)" 2>/dev/null || echo none)"
  web="$(docker inspect -f '{{.State.Health.Status}}' "$(compose ps -q web)" 2>/dev/null || echo none)"
  echo "api=$api web=$web"
  [ "$api" = healthy ] && [ "$web" = healthy ] && break
  sleep 5
done
echo "--- migration lines from the API log ---"
compose logs api 2>&1 | grep -i -E "alembic|upgrade|migrat" | tail -10 || true
echo "--- status ---"
compose ps
