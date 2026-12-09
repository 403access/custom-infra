#!/usr/bin/env bash
# PROD-side preview removal.
set -euo pipefail
[ "$(id -u)" -eq 0 ] || { echo "ERROR: root required" >&2; exit 1; }
PR="${1:?pr}"
[[ "$PR" =~ ^[0-9]+$ ]] || { echo "invalid pr" >&2; exit 2; }

exec > >(tee -a /var/log/fischer-preview.log) 2>&1
echo "== $(date -Is) preview remove pr=$PR =="
exec 9>/run/fischer-preview.lock
flock 9

BASE=/srv/fischer-portal-preview
ENV="$BASE/pr-$PR/preview.env"
COMPOSE="$BASE/preview-compose.yml"
if [ -f "$ENV" ] && [ -f "$COMPOSE" ]; then
  docker compose -p "fischer-portal-preview-$PR" -f "$COMPOSE" --env-file "$ENV" down 2>/dev/null || true
fi
rm -rf "$BASE/pr-$PR" "/var/lib/bestellportal-pr-$PR"

HOST="pr-$PR.servicetest.richard-fischer.de"
rm -f "/etc/nginx/sites-enabled/preview-$PR" "/etc/nginx/sites-available/preview-$PR"
sed -i "/^$HOST /d" /etc/nginx/conf.d/portal-preview-ports.map 2>/dev/null || true
certbot delete --cert-name "$HOST" --non-interactive 2>/dev/null || true
nginx -t
systemctl reload nginx

echo "== removed preview pr-$PR =="
