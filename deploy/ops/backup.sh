#!/usr/bin/env bash
# Consistent backup of the whole platform.
#
#   sudo bash deploy/ops/backup.sh [target-dir]
#
# Creates <target>/<host>-<timestamp>/ with:
#   data.tar.gz          /data (Gitea, Kuma, .platform) + /data/coolify
#   coolify-db.sql.gz    pg_dumpall taken while Coolify is still running
#   sentry-*.tar.gz      one archive per Sentry Docker volume
#   info.txt             host, date, image versions
#   SHA256SUMS           integrity check
#
# The command stops Gitea, Kuma, Coolify and the Sentry stack during the archive, then starts them
# again. Traefik and deployed applications keep running.
[ -n "${BASH_VERSION:-}" ] || exec bash "$0" "$@"
# shellcheck source=../lib.sh
source "$(dirname "${BASH_SOURCE[0]}")/../lib.sh"

ENV_NAME="${PLATFORM_ENV:-dev}"
load_environment "$ENV_NAME"
require_root
require_tools docker tar gzip sha256sum flock curl

BACKUP_DIR="${1:-${BACKUP_DIR:-/var/backups/platform}}"
BACKUP_DIR="${BACKUP_DIR%/}"
BACKUP_KEEP="${BACKUP_KEEP:-7}"
case "${BACKUP_DIR}/" in
  "${DATA_DIR}"/*|/data/coolify/*) die "BACKUP_DIR must not be inside the data being backed up" ;;
esac
[[ "$BACKUP_KEEP" =~ ^[0-9]+$ ]] || die "BACKUP_KEEP must be a number"

exec 9>/run/platform-backup.lock
flock -n 9 || die "another backup or restore is running"

host="$(hostname -s)"
dest="${BACKUP_DIR}/${host}-$(date +%Y%m%d-%H%M%S)"
umask 077
mkdir -p "$dest"

stopped=()
restart() {
  local index service
  for ((index = ${#stopped[@]} - 1; index >= 0; index--)); do
    service="${stopped[index]}"
    docker start "$service" >/dev/null 2>&1 && echo "  started ${service}" || yellow "start ${service} manually"
  done
  stopped=()
  if [[ -f "${SENTRY_HOME:-/opt/sentry-self-hosted}/docker-compose.yml" ]]; then
    docker compose --project-name sentry \
      --env-file "${SENTRY_HOME:-/opt/sentry-self-hosted}/.env" \
      -f "${SENTRY_HOME:-/opt/sentry-self-hosted}/docker-compose.yml" start >/dev/null 2>&1 || true
  fi
}
finished=0
on_exit() {
  restart
  if [[ $finished != 1 ]]; then
    rm -rf -- "$dest"
    red "backup incomplete – removed ${dest}"
  fi
}
trap on_exit EXIT

step "Coolify database dump (while running)"
if container_running coolify-db; then
  dbuser="$(sed -n 's/^DB_USERNAME=//p' /data/coolify/source/.env 2>/dev/null | tr -d "\"'")"
  docker exec coolify-db pg_dumpall -U "${dbuser:-coolify}" | gzip >"${dest}/coolify-db.sql.gz"
  green "coolify-db.sql.gz"
else
  yellow "coolify-db not running – no SQL dump"
fi

step "Stopping services"
for service in uptime-kuma gitea coolify coolify-realtime coolify-db coolify-redis; do
  if container_running "$service"; then
    stopped+=("$service")
    docker stop -t 60 "$service" >/dev/null
    echo "  stopped ${service}"
  fi
done
if [[ -f "${SENTRY_HOME:-/opt/sentry-self-hosted}/docker-compose.yml" ]]; then
  docker compose --project-name sentry \
    --env-file "${SENTRY_HOME:-/opt/sentry-self-hosted}/.env" \
    -f "${SENTRY_HOME:-/opt/sentry-self-hosted}/docker-compose.yml" stop >/dev/null 2>&1 || true
  echo "  stopped sentry"
fi

step "Archiving data"
tar -C / -czf "${dest}/data.tar.gz" \
  --warning=no-file-changed --warning=no-file-ignored \
  "${DATA_DIR#/}" "data/coolify" || {
  rc=$?
  (( rc <= 1 )) || die "tar failed (exit ${rc})"
}

step "Exporting Sentry volumes"
for volume in $(docker volume ls -q --filter name='^sentry_' 2>/dev/null); do
  docker run --rm \
    -v "${volume}:/volume:ro" \
    -v "${dest}:/backup" \
    alpine:3 sh -c "tar -czf /backup/${volume}.tar.gz -C /volume ."
  echo "  ${volume}"
done

step "Starting services"
restart
green "services were down for a short, bounded time"

{
  echo "host:      $(hostname -f 2>/dev/null || hostname)"
  echo "date:      $(date -Is)"
  echo "environment: ${ENVIRONMENT}"
  echo "server_ip: ${SERVER_IP}"
  echo "data:      ${DATA_DIR}"
  echo "images:"
  for container in coolify coolify-db coolify-redis gitea uptime-kuma; do
    docker inspect -f "  ${container}: {{.Config.Image}}" "$container" 2>/dev/null || true
  done
} >"${dest}/info.txt"

(cd "$dest" && sha256sum -- * >SHA256SUMS)
finished=1
green "backup: ${dest} ($(du -sh "$dest" | cut -f1))"

if (( BACKUP_KEEP > 0 )); then
  mapfile -t old < <(ls -1d "${BACKUP_DIR}/${host}"-[0-9]*-[0-9]* 2>/dev/null | sort | head -n -"$BACKUP_KEEP")
  for entry in "${old[@]}"; do
    rm -rf -- "$entry"
    echo "  removed old backup ${entry}"
  done
fi

if [[ -n "${BACKUP_REMOTE:-}" ]]; then
  require_tools rsync
  step "Copying to ${BACKUP_REMOTE}"
  rsync -a "$dest" "${BACKUP_REMOTE%/}/" || die "offsite copy failed – local backup is fine"
  green "copied to ${BACKUP_REMOTE}"
else
  yellow "BACKUP_REMOTE not set – the backup is only on this server"
fi
