#!/usr/bin/env bash
# Runs ON THE SERVER (copied and called over SSH by .github/workflows/deploy.yml).
#   remote-deploy.sh <image-prefix> <tag>        e.g. ghcr.io/erharafiq  3f2c9ab
# Pulls the two images, restarts the stack, waits for the API and the website to be healthy, and
# puts the previous version back if they are not. Needs GHCR_USER and GHCR_TOKEN in the environment to pull.
set -euo pipefail

PREFIX="${1:?image prefix}"
TAG="${2:?image tag}"
cd /opt/nora

[ -f .env ] || { echo "Missing /opt/nora/.env (see docs/deployment.md)."; exit 1; }

# The model container (docs/medgemma.md) is part of the stack only when MEDGEMMA_ENABLED=1 is set in .env.
PROFILES=""
grep -q '^MEDGEMMA_ENABLED=1' .env && PROFILES="--profile medgemma"
compose() { docker compose $PROFILES --env-file .env --env-file .deploy.env -f docker-compose.yml "$@"; }

if [ -n "${GHCR_TOKEN:-}" ]; then
  echo "$GHCR_TOKEN" | docker login ghcr.io -u "${GHCR_USER:-github}" --password-stdin >/dev/null
fi

PREVIOUS=""
[ -f .deploy.env ] && PREVIOUS="$(grep '^IMAGE_TAG=' .deploy.env | cut -d= -f2 || true)"

write_tag() { printf 'IMAGE_PREFIX=%s\nIMAGE_TAG=%s\n' "$PREFIX" "$1" > .deploy.env; }

healthy() {
  # api and web have health checks; wait up to ~3 minutes (the API runs migrations and loads the OCR models).
  for _ in $(seq 1 36); do
    api="$(docker inspect -f '{{.State.Health.Status}}' "$(compose ps -q api)" 2>/dev/null || echo none)"
    web="$(docker inspect -f '{{.State.Health.Status}}' "$(compose ps -q web)" 2>/dev/null || echo none)"
    [ "$api" = healthy ] && [ "$web" = healthy ] && return 0
    sleep 5
  done
  return 1
}

echo "Deploying $PREFIX tag $TAG (previous: ${PREVIOUS:-none})"
write_tag "$TAG"
compose pull
compose up -d --remove-orphans

if healthy; then
  echo "Healthy."
  docker image prune -f >/dev/null
  exit 0
fi

echo "Not healthy after the deploy. Recent API log:"
compose logs --tail=60 api || true
if [ -n "$PREVIOUS" ] && [ "$PREVIOUS" != "$TAG" ]; then
  echo "Rolling back to $PREVIOUS"
  write_tag "$PREVIOUS"
  compose up -d --remove-orphans
  healthy && echo "Rolled back to $PREVIOUS (it is healthy)." || echo "The previous version is not healthy either."
fi
exit 1
