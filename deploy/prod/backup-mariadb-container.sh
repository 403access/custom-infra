#!/usr/bin/env bash
# Container-aware replacement for /usr/local/sbin/backup-mariadb.sh on PROD.
# Keeps the old backup directory and file-name patterns so the portal's System page keeps working.
set -euo pipefail

DIR=/var/backups/mariadb
TS=$(date +%F_%H%M)
PROJECT=fischer-portal-prod
DB=$(docker ps -q \
  --filter "label=com.docker.compose.project=$PROJECT" \
  --filter "label=com.docker.compose.service=db")
[[ -n "$DB" ]] || { echo "production database container not running" >&2; exit 1; }

mkdir -p "$DIR"

docker exec "$DB" sh -c \
  'mariadb-dump -uroot -p"$MARIADB_ROOT_PASSWORD" --single-transaction --routines --triggers --events --default-character-set=utf8mb4 bestellportal' \
  | gzip -9 >"$DIR/bestellportal_$TS.sql.gz"

for ORDNER in bilder dokumente rechnungen; do
  [ -d "/var/lib/bestellportal/$ORDNER" ] &&
    tar -czf "$DIR/${ORDNER}_$TS.tar.gz" -C /var/lib/bestellportal "$ORDNER"
done

chmod 600 "$DIR"/*.gz

ls -1 "$DIR" | sed -nE 's/^.*_([0-9]{4}-[0-9]{2}-[0-9]{2}_[0-9]{4})\.(sql|tar)\.gz$/\1/p' |
  sort -u | head -n -30 | while read -r ALT; do
    rm -f "$DIR"/*_"$ALT".sql.gz "$DIR"/*_"$ALT".tar.gz
  done

ls -1t "$DIR"/*_vor-deploy_*.sql.gz 2>/dev/null | tail -n +6 | xargs -r rm -f
