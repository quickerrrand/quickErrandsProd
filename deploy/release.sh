#!/usr/bin/env bash
# Release step for one environment host: pull images, run migrations ONCE, then roll the services.
# Usage (on the host, from the directory holding docker-compose.prod.yml and deploy/api.env):
#   API_IMAGE=ghcr.io/<owner>/quickerrand-api:<sha> WEB_IMAGE=ghcr.io/<owner>/quickerrand-web:<sha> deploy/release.sh
set -euo pipefail

: "${API_IMAGE:?set API_IMAGE (immutable tag, e.g. the git sha)}"
: "${WEB_IMAGE:?set WEB_IMAGE}"
COMPOSE=(docker compose -f "${COMPOSE_FILE:-docker-compose.prod.yml}")
API_URL="${HEALTH_URL:-http://127.0.0.1:4000/api/v1/health/ready}"

[ -f deploy/api.env ] || { echo "deploy/api.env missing (copy apps/api/.env.production.example and fill from the secret store)" >&2; exit 1; }

export API_IMAGE WEB_IMAGE
"${COMPOSE[@]}" pull migrate api worker web

echo "==> Running migrations (single one-off container)"
"${COMPOSE[@]}" --profile release run --rm migrate

echo "==> Rolling api, worker, web"
"${COMPOSE[@]}" up -d --remove-orphans api worker web

echo "==> Waiting for readiness at $API_URL"
for _ in $(seq 1 30); do
  if curl -fsS "$API_URL" >/dev/null 2>&1; then echo "ready"; exit 0; fi
  sleep 2
done
echo "API did not become ready; inspect: ${COMPOSE[*]} logs --tail=200 api" >&2
exit 1
