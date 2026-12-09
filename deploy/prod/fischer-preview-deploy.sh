#!/usr/bin/env bash
# PROD-side preview deploy. Reads the PR source archive on stdin.
# Builds/pushes 127.0.0.1:5000/fischer-portal-app:pr-<pr>, starts the isolated
# stack, and maintains the per-preview nginx/TLS vhost.
set -euo pipefail
[ "$(id -u)" -eq 0 ] || { echo "ERROR: root required" >&2; exit 1; }
PR="${1:?pr}"; COMMIT="${2:?commit}"
[[ "$PR" =~ ^[0-9]+$ ]] || { echo "invalid pr" >&2; exit 2; }
[[ "$COMMIT" =~ ^[0-9a-f]{7,40}$ ]] || { echo "invalid commit" >&2; exit 2; }

exec > >(tee -a /var/log/fischer-preview.log) 2>&1
echo "== $(date -Is) preview deploy pr=$PR commit=$COMMIT =="
exec 9>/run/fischer-preview.lock
flock 9

BASE=/srv/fischer-portal-preview
BUILD_ROOT="/srv/fischer-build/preview/pr-$PR"
DIR="$BUILD_ROOT/$COMMIT"
mkdir -p "$BUILD_ROOT"
rm -rf "$DIR"; mkdir -p "$DIR"
tar -xzf - -C "$DIR"
[ -f "$DIR/Dockerfile" ] || { echo "no Dockerfile in archive" >&2; exit 1; }

# Limit concurrent previews (4). Updating an existing preview is always allowed.
COUNT=$(docker ps --filter "label=fischer.preview.pr" --format '{{.Names}}' | wc -l | tr -d ' ')
if [ "$COUNT" -ge 4 ] && ! docker ps --format '{{.Names}}' | grep -qx "fischer-portal-preview-$PR-app-1"; then
  echo "too many previews ($COUNT); close old PRs first" >&2
  exit 1
fi

TAG="fischer-portal-app:pr-$PR"
echo "== build $TAG =="
if command -v systemd-run >/dev/null 2>&1; then
  systemd-run --scope -p MemoryMax=3G -p CPUQuota=200% \
    --unit="fischer-preview-$PR-$(date +%s)" -- \
    docker build -t "$TAG" "$DIR" || docker build -t "$TAG" "$DIR"
else
  docker build -t "$TAG" "$DIR"
fi
docker image inspect "$TAG" >/dev/null

REGISTRY=127.0.0.1:5000
echo "== push $REGISTRY/fischer-portal-app:pr-$PR =="
docker tag "$TAG" "$REGISTRY/fischer-portal-app:pr-$PR"
docker push "$REGISTRY/fischer-portal-app:pr-$PR"

PORT=$((8200 + PR % 1000))
install -d -m 0755 "$BASE" "$BASE/pr-$PR" "$BASE/pr-$PR/db"
chown 999:999 "$BASE/pr-$PR/db"
install -d -m 0770 "/var/lib/bestellportal-pr-$PR"
ENV="$BASE/pr-$PR/preview.env"
if [ ! -f "$ENV" ]; then
  umask 077
  {
    echo "PR_ID=$PR"
    echo "PREVIEW_PORT=$PORT"
    echo "DB_PASSWORD=$(openssl rand -hex 24)"
    echo "DB_ROOT_PASSWORD=$(openssl rand -hex 24)"
    echo "PREVIEW_ADMIN_PASSWORD=$(openssl rand -hex 16)"
  } > "$ENV"
  chmod 600 "$ENV"
fi
sed -i "s/^PREVIEW_PORT=.*/PREVIEW_PORT=$PORT/" "$ENV"
COMPOSE="$BASE/preview-compose.yml"
[ -f "$COMPOSE" ] || { echo "missing $COMPOSE" >&2; exit 1; }

echo "== compose up pr-$PR on 127.0.0.1:$PORT =="
docker compose -p "fischer-portal-preview-$PR" -f "$COMPOSE" --env-file "$ENV" up -d --force-recreate app

APP_OK=0
for _ in $(seq 1 40); do
  code=$(curl -sS -o /dev/null -w "%{http_code}" --max-time 3 "http://127.0.0.1:$PORT/" 2>/dev/null || true)
  if [ "$code" = "200" ]; then APP_OK=1; break; fi
  sleep 3
done
[ "$APP_OK" -eq 1 ] || { echo "preview app failed on port $PORT" >&2; exit 1; }

HOST="pr-$PR.servicetest.richard-fischer.de"

# Ensure the shared HTTP preview entry point exists (ACME + redirect).
if [ ! -e /etc/nginx/sites-enabled/preview ]; then
  cat > /etc/nginx/sites-available/preview <<'CONF'
server {
    listen 80;
    listen [::]:80;
    server_name ~^pr-(?<prid>\d+)\.servicetest\.richard-fischer\.de$;
    location /.well-known/acme-challenge/ { root /var/www/hub; }
    location / { return 301 https://$host$request_uri; }
}
CONF
  ln -sf /etc/nginx/sites-available/preview /etc/nginx/sites-enabled/preview
fi

echo "== certificate $HOST =="
certbot certonly --webroot -w /var/www/hub \
  --cert-name "$HOST" -d "$HOST" \
  --non-interactive --agree-tos --keep-until-expiring

cat > "/etc/nginx/sites-available/preview-$PR" <<CONF
# Generated for pr-$PR preview.
server {
    listen 443 ssl;
    listen [::]:443 ssl;
    http2 on;
    server_name $HOST;
    ssl_certificate     /etc/letsencrypt/live/$HOST/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/$HOST/privkey.pem;
    include snippets/tls.conf;
    include snippets/sicherheit.conf;
    add_header X-Robots-Tag "noindex, nofollow" always;
    client_max_body_size 25m;
    location / {
        proxy_pass http://127.0.0.1:$PORT;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto https;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_read_timeout 120s;
    }
}
CONF
ln -sf "/etc/nginx/sites-available/preview-$PR" "/etc/nginx/sites-enabled/preview-$PR"
nginx -t
systemctl reload nginx

code=000
for _ in $(seq 1 10); do
  code=$(curl -sS -o /dev/null -w "%{http_code}" --max-time 5 \
    --resolve "$HOST:443:127.0.0.1" "https://$HOST/" 2>/dev/null || true)
  [ "$code" = "200" ] && break
  sleep 2
done
echo "preview https -> $code"
if [ "$code" != "200" ]; then
  echo "preview https failed for $HOST" >&2
  exit 1
fi

echo "== ok https://$HOST/ =="
