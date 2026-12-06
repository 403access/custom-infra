#!/usr/bin/env bash
# Start the platform in dependency order and wait for health.
[ -n "${BASH_VERSION:-}" ] || exec bash "$0" "$@"
# shellcheck source=../lib.sh
source "$(dirname "${BASH_SOURCE[0]}")/../lib.sh"

ENV_NAME="${PLATFORM_ENV:-${1:-dev}}"
[[ "$ENV_NAME" == "proxy" ]] && ENV_NAME="${PLATFORM_ENV:-dev}"
load_environment "$ENV_NAME"
require_root
require_tools docker curl

SERVICES=(coolify-db coolify-redis coolify-realtime coolify gitea uptime-kuma)
if [[ "${1:-}" == "proxy" ]]; then SERVICES+=(coolify-proxy); fi

step "Starting platform"
for service in "${SERVICES[@]}"; do
  if container_exists "$service"; then
    docker start "$service" >/dev/null && echo "  started ${service}"
  fi
done

if [[ -f "${SENTRY_HOME:-/opt/sentry-self-hosted}/docker-compose.yml" ]]; then
  docker compose --project-name sentry \
    --env-file "${SENTRY_HOME:-/opt/sentry-self-hosted}/.env" \
    -f "${SENTRY_HOME:-/opt/sentry-self-hosted}/docker-compose.yml" start >/dev/null || true
  echo "  started sentry"
fi

wait_http_soft "http://127.0.0.1:${COOLIFY_PORT:-8000}/api/health" "Coolify" 90 || true
wait_http_soft "http://127.0.0.1:${GITEA_HTTP_PORT:-3000}/api/healthz" "Gitea" 60 || true
wait_http_soft "http://127.0.0.1:${KUMA_PORT:-3001}/" "Uptime Kuma" 60 || true
wait_http_soft "http://127.0.0.1:${SENTRY_PORT:-9000}/_health/" "Sentry" 120 || true
green "platform started"
