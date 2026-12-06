#!/usr/bin/env bash
# Restore a backup created by deploy/ops/backup.sh.
#
#   sudo bash deploy/ops/restore.sh /var/backups/platform/<host>-<timestamp> --yes
#
# This overwrites /data and the Sentry volumes. It stops the platform first and starts it again
# afterwards. Always test a restore on a disposable host before relying on it in an incident.
[ -n "${BASH_VERSION:-}" ] || exec bash "$0" "$@"
# shellcheck source=../lib.sh
source "$(dirname "${BASH_SOURCE[0]}")/../lib.sh"

ENV_NAME="${PLATFORM_ENV:-dev}"
load_environment "$ENV_NAME"
require_root
require_tools docker tar gzip sha256sum flock

BACKUP_PATH=""
CONFIRM=0
WITH_DB_DUMP=0
for arg in "$@"; do
  case "$arg" in
    --yes|-y) CONFIRM=1 ;;
    --with-db-dump) WITH_DB_DUMP=1 ;;
    --*) die "unknown argument '$arg'" ;;
    *) BACKUP_PATH="$arg" ;;
  esac
done
[[ -n "$BACKUP_PATH" ]] || die "usage: restore.sh <backup-dir> [--yes] [--with-db-dump]"
[[ -d "$BACKUP_PATH" ]] || die "backup directory not found: ${BACKUP_PATH}"
[[ -f "${BACKUP_PATH}/SHA256SUMS" ]] || die "${BACKUP_PATH}/SHA256SUMS missing – incomplete backup"
[[ -f "${BACKUP_PATH}/data.tar.gz" ]] || die "${BACKUP_PATH}/data.tar.gz missing"

step "Verifying checksums"
(cd "$BACKUP_PATH" && sha256sum -c SHA256SUMS) || die "checksum verification failed"

if (( CONFIRM == 0 )); then
  yellow "This will overwrite ${DATA_DIR}, /data/coolify and the Sentry volumes."
  read -r -p "Type 'restore' to continue: " answer
  [[ "$answer" == "restore" ]] || die "aborted"
fi

exec 9>/run/platform-restore.lock
flock -n 9 || die "another backup or restore is running"

step "Stopping platform"
bash "$(dirname "${BASH_SOURCE[0]}")/stop.sh" "$ENV_NAME"

step "Restoring data"
tar -xzf "${BACKUP_PATH}/data.tar.gz" -C /
chmod 700 "${DATA_DIR}/.platform" 2>/dev/null || true
green "data restored to ${DATA_DIR}"

step "Restoring Sentry volumes"
for archive in "${BACKUP_PATH}"/sentry-*.tar.gz; do
  [[ -e "$archive" ]] || continue
  volume="$(basename "$archive" .tar.gz)"
  docker volume create "$volume" >/dev/null
  docker run --rm -v "${volume}:/volume" -v "${BACKUP_PATH}:/backup:ro" alpine:3 \
    sh -c "cd /volume && tar -xzf /backup/$(basename "$archive")"
  echo "  ${volume}"
done

step "Starting platform"
bash "$(dirname "${BASH_SOURCE[0]}")/start.sh" "$ENV_NAME"

if (( WITH_DB_DUMP )) && [[ -f "${BACKUP_PATH}/coolify-db.sql.gz" ]]; then
  step "Restoring Coolify database dump"
  dbuser="$(sed -n 's/^DB_USERNAME=//p' /data/coolify/source/.env 2>/dev/null | tr -d "\"'")"
  gunzip -c "${BACKUP_PATH}/coolify-db.sql.gz" | docker exec -i coolify-db psql -U "${dbuser:-coolify}" -d postgres
  docker restart coolify >/dev/null
fi

if command -v bun >/dev/null 2>&1; then
  step "Verification"
  bun run "${ROOT_DIR}/src/cli/verify.ts" --env "$ENV_NAME" || yellow "verification reported problems"
fi
green "restore finished"
