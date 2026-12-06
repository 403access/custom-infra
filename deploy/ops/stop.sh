#!/usr/bin/env bash
# Stop the platform in dependency order. Traefik (coolify-proxy) and deployed applications keep
# running unless "proxy" is passed.
[ -n "${BASH_VERSION:-}" ] || exec bash "$0" "$@"
# shellcheck source=../lib.sh
source "$(dirname "${BASH_SOURCE[0]}")/../lib.sh"

ENV_NAME="${PLATFORM_ENV:-${1:-dev}}"
[[ "$ENV_NAME" == "proxy" ]] && ENV_NAME="${PLATFORM_ENV:-dev}"
load_environment "$ENV_NAME"
require_root
require_tools docker

SERVICES=(uptime-kuma gitea coolify coolify-realtime coolify-db coolify-redis)
if [[ "${1:-}" == "proxy" ]]; then SERVICES+=(coolify-proxy); fi

step "Stopping platform"
for service in "${SERVICES[@]}"; do
  if container_running "$service"; then
    docker stop -t 60 "$service" >/dev/null && echo "  stopped ${service}"
  fi
done

if [[ -f "${SENTRY_HOME:-/opt/sentry-self-hosted}/docker-compose.yml" ]]; then
  docker compose --project-name sentry \
    --env-file "${SENTRY_HOME:-/opt/sentry-self-hosted}/.env" \
    -f "${SENTRY_HOME:-/opt/sentry-self-hosted}/docker-compose.yml" stop >/dev/null || true
  echo "  stopped sentry"
fi
green "platform stopped"
