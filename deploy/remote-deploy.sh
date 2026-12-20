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

# What runs now: both parts are kept, because the previous version may come from another place (for example
# "local" / "manual" after a hand deploy, whose images exist only on this server).
PREVIOUS=""
PREVIOUS_PREFIX=""
if [ -f .deploy.env ]; then
  PREVIOUS="$(grep '^IMAGE_TAG=' .deploy.env | cut -d= -f2 || true)"
  PREVIOUS_PREFIX="$(grep '^IMAGE_PREFIX=' .deploy.env | cut -d= -f2 || true)"
fi

write_tag() { printf 'IMAGE_PREFIX=%s\nIMAGE_TAG=%s\n' "$1" "$2" > .deploy.env; }

# This script never writes .env; the checksum proves it (the server's settings, such as SHOW_DEMO_DOCTORS and
# MEDGEMMA_ENABLED, stay as they were).
ENV_SUM="$(sha256sum .env | cut -d' ' -f1)"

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
write_tag "$PREFIX" "$TAG"
if ! compose pull; then
  # Nothing was stopped yet: keep running the current version and say so.
  echo "Could not pull the new images; the running version is untouched."
  [ -n "$PREVIOUS" ] && write_tag "$PREVIOUS_PREFIX" "$PREVIOUS"
  exit 1
fi
compose up -d --remove-orphans
# A changed Caddyfile is a bind mount, so the container does not restart by itself: ask Caddy to re-read it.
compose exec -T caddy caddy reload --config /etc/caddy/Caddyfile >/dev/null 2>&1 || true

if [ "$(sha256sum .env | cut -d' ' -f1)" != "$ENV_SUM" ]; then echo "WARNING: .env changed during the deploy."; fi

if healthy; then
  echo "Healthy."
  docker image prune -f >/dev/null
  exit 0
fi

echo "Not healthy after the deploy. Recent API log:"
compose logs --tail=60 api || true
if [ -n "$PREVIOUS" ] && [ -n "$PREVIOUS_PREFIX" ] && { [ "$PREVIOUS" != "$TAG" ] || [ "$PREVIOUS_PREFIX" != "$PREFIX" ]; }; then
  echo "Rolling back to $PREVIOUS_PREFIX tag $PREVIOUS"
  write_tag "$PREVIOUS_PREFIX" "$PREVIOUS"
  compose up -d --remove-orphans
  healthy && echo "Rolled back to $PREVIOUS (it is healthy)." || echo "The previous version is not healthy either."
fi
exit 1
