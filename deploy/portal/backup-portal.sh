#!/usr/bin/env bash
# Backup of the migrated Fischer Portal (Coolify service + MariaDB container + files).
#
#   sudo bash deploy/portal/backup-portal.sh [keep]
#
# The service UUID is read from /srv/fischer-portal-stack/coolify-service.json.
# The database is dumped through the running container; the document/image/invoice
# directories and the runtime config are archived from the host bind mounts.
set -euo pipefail

STACK="${PORTAL_STACK:-/srv/fischer-portal-stack}"
BACKUP_DIR="${PORTAL_BACKUP_DIR:-/var/backups/portal}"
KEEP="${1:-${PORTAL_BACKUP_KEEP:-7}}"

[[ $EUID -eq 0 ]] || { echo "run with sudo" >&2; exit 1; }
command -v docker >/dev/null || { echo "docker missing" >&2; exit 1; }
command -v jq >/dev/null || { echo "jq missing" >&2; exit 1; }

# Prefer the Git-backed application state; fall back to the old compose service during migration.
STATE_FILE="$STACK/coolify-application.json"
[[ -f "$STATE_FILE" ]] || STATE_FILE="$STACK/coolify-service.json"
[[ -f "$STATE_FILE" ]] || { echo "service state missing: $STATE_FILE" >&2; exit 1; }

SERVICE="$(jq -r .uuid "$STATE_FILE")"
[[ -n "$SERVICE" && "$SERVICE" != "null" ]] || { echo "service UUID missing" >&2; exit 1; }

DB="$(docker ps -q \
  --filter "label=com.docker.compose.project=$SERVICE" \
  --filter "label=com.docker.compose.service=db")"
[[ -n "$DB" ]] || { echo "database container not running for service $SERVICE" >&2; exit 1; }

exec 9>/run/portal-backup.lock
flock -n 9 || { echo "another portal backup is running" >&2; exit 1; }

umask 077
DEST="$BACKUP_DIR/$(date +%Y%m%d-%H%M%S)"
mkdir -p "$DEST"

echo "== database =="
docker exec "$DB" sh -c \
  'mariadb-dump -uroot -p"$MARIADB_ROOT_PASSWORD" --single-transaction --routines --triggers --events --default-character-set=utf8mb4 bestellportal' \
  | gzip -9 >"$DEST/db.sql.gz"
gzip -t "$DEST/db.sql.gz"

echo "== files =="
tar -C / -czf "$DEST/files.tar.gz" \
  --warning=no-file-changed --warning=no-file-ignored \
  var/lib/bestellportal \
  srv/fischer-portal-stack/runtime

if [[ -f "/data/coolify/services/$SERVICE/docker-compose.yml" ]]; then
  echo "== service compose =="
  tar -C / -czf "$DEST/service.tar.gz" "data/coolify/services/$SERVICE"
elif [[ -d "/data/coolify/applications/$SERVICE" ]]; then
  echo "== application data =="
  tar -C / -czf "$DEST/service.tar.gz" "data/coolify/applications/$SERVICE"
fi

echo "== checksums =="
(cd "$DEST" && sha256sum -- * >SHA256SUMS)

echo "== retention ($KEEP) =="
if [[ "$KEEP" =~ ^[0-9]+$ ]] && (( KEEP > 0 )); then
  mapfile -t old < <(ls -1d "$BACKUP_DIR"/[0-9]*-[0-9]* 2>/dev/null | sort | head -n -"$KEEP")
  for entry in "${old[@]}"; do
    rm -rf -- "$entry"
    echo "removed $entry"
  done
fi

echo "backup: $DEST ($(du -sh "$DEST" | cut -f1))"
