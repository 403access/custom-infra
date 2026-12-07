#!/usr/bin/env bash
# Route pr-<id>.servicetest.richard-fischer.de to the host port published by the
# matching Coolify preview container. Runs from a systemd timer; only reloads
# nginx when the generated map changes.
set -euo pipefail

APP_UUID="${APP_UUID:-unybh02lltjm3wfy6eig3bh0}"
DOMAIN="${PREVIEW_DOMAIN:-servicetest.richard-fischer.de}"
MAP="/etc/nginx/conf.d/portal-preview-ports.map"
LOCK="/run/portal-preview-router.lock"

exec 9>"$LOCK"
flock -n 9 || exit 0

mkdir -p "$(dirname "$MAP")"
touch "$MAP"

TMP="$(mktemp)"
trap 'rm -f "$TMP"' EXIT

# docker ps is newest-first; keep the first live container per PR.
{
  while read -r id; do
    [[ -n "$id" ]] || continue
    pr="$(docker inspect -f '{{ index .Config.Labels "coolify.pullRequestId" }}' "$id" 2>/dev/null || true)"
    svc="$(docker inspect -f '{{ index .Config.Labels "com.docker.compose.service" }}' "$id" 2>/dev/null || true)"
    [[ "$pr" =~ ^[0-9]+$ && "$pr" -gt 0 ]] || continue
    [[ "$svc" == app-pr-* ]] || continue
    port="$(docker port "$id" 80/tcp 2>/dev/null | head -1 | sed -E 's/.*:([0-9]+)$/\1/')"
    [[ "$port" =~ ^[0-9]+$ ]] || continue
    printf 'pr-%s.%s %s;\n' "$pr" "$DOMAIN" "$port"
  done < <(docker ps --filter "label=coolify.applicationUuid=$APP_UUID" --format '{{.ID}}')
} | awk '!seen[$1]++' >"$TMP"

if ! cmp -s "$TMP" "$MAP"; then
  install -m 644 "$TMP" "$MAP"
  if nginx -t >/dev/null 2>&1; then
    systemctl reload nginx
  else
    echo "portal-preview-router: nginx test failed, keeping old map" >&2
    exit 1
  fi
fi

# Coolify removes preview containers but not host bind-mount directories.
# Remove stale preview data only after a grace period and only when no container
# with that pull-request label exists any more.
CLEANUP_AFTER_MIN="${PREVIEW_CLEANUP_AFTER_MIN:-60}"
for base in /srv/fischer-portal-stack/db-pr-* /var/lib/bestellportal-pr-*; do
  [[ -e "$base" ]] || continue
  pr="${base##*-pr-}"
  [[ "$pr" =~ ^[0-9]+$ ]] || continue
  docker ps -a --filter "label=coolify.pullRequestId=$pr" --format '{{.ID}}' | grep -q . && continue
  if [[ -n "$(find "$base" -maxdepth 0 -mmin "+$CLEANUP_AFTER_MIN" -print -quit 2>/dev/null)" ]]; then
    echo "portal-preview-router: removing stale preview data $base" >&2
    rm -rf -- "$base"
  fi
done
