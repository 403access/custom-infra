#!/usr/bin/env bash
# TEST-side production deploy: fetch Gitea main, build the image, transfer it to PROD,
# and restart the production app container. Called by the Gitea webhook receiver.
#
#   sudo /usr/local/sbin/fischer-prod-deploy [commit]
#
# Environment: /etc/fischer-prod-deploy.env (mode 0600).
set -euo pipefail

ENV_FILE="${ENV_FILE:-/etc/fischer-prod-deploy.env}"
# shellcheck disable=SC1090
source "$ENV_FILE"

: "${PROD_HOST:?PROD_HOST required}"
: "${PROD_USER:=fadmin}"
: "${PROD_KEY:?PROD_KEY required}"
: "${PROD_KNOWN_HOSTS:?PROD_KNOWN_HOSTS required}"
: "${PROD_COMPOSE:?PROD_COMPOSE required}"
: "${PROD_ENV:?PROD_ENV required}"
: "${APP_IMAGE:=fischer-portal-app:prod}"
: "${GITEA_REPO:?GITEA_REPO required}"
: "${GITEA_TOKEN:?GITEA_TOKEN required}"
: "${SOURCE_DIR:=/srv/fischer-portal-src}"
APP_PORT="${APP_PORT:-8088}"
COMMIT="${1:-}"

exec 9>/run/fischer-prod-deploy.lock
flock 9

SSH_OPTS=(
  -i "$PROD_KEY"
  -o IdentitiesOnly=yes
  -o BatchMode=yes
  -o StrictHostKeyChecking=yes
  -o UserKnownHostsFile="$PROD_KNOWN_HOSTS"
  -o ConnectTimeout=20
)
ssh_prod() { ssh "${SSH_OPTS[@]}" "${PROD_USER}@${PROD_HOST}" "$@"; }

TOKEN_URL="http://oauth2:${GITEA_TOKEN}@127.0.0.1:3000/${GITEA_REPO}.git"

echo "== fetch ${GITEA_REPO} main =="
if [[ ! -d "${SOURCE_DIR}/.git" ]]; then
  mkdir -p "$SOURCE_DIR"
  git clone --depth 1 "$TOKEN_URL" "$SOURCE_DIR"
else
  git -C "$SOURCE_DIR" remote set-url origin "$TOKEN_URL"
  git -C "$SOURCE_DIR" fetch --depth 1 origin main
  git -C "$SOURCE_DIR" checkout -f FETCH_HEAD
fi
if [[ -n "$COMMIT" ]]; then
  ACTUAL="$(git -C "$SOURCE_DIR" rev-parse HEAD)"
  if [[ "$ACTUAL" != "$COMMIT" ]]; then
    git -C "$SOURCE_DIR" fetch --depth 1 origin "$COMMIT"
    git -C "$SOURCE_DIR" checkout -f "$COMMIT"
  fi
fi
ACTUAL="$(git -C "$SOURCE_DIR" rev-parse HEAD)"
echo "commit=${ACTUAL}"

TAG="fischer-portal-app:${ACTUAL:0:12}-$(date +%Y%m%d%H%M%S)"
echo "== build ${TAG} =="
docker build -t "$TAG" "$SOURCE_DIR"

PREV="$(ssh_prod "sudo -n docker inspect -f '{{.Config.Image}}' fischer-portal-prod-app-1 2>/dev/null || true" || true)"
PREV_TAG="${APP_IMAGE%:*}:previous"
if [[ -n "$PREV" ]]; then
  ssh_prod "sudo -n docker tag '$PREV' '$PREV_TAG'" || true
fi

echo "== transfer image =="
docker save "$TAG" | gzip -1 | ssh_prod "sudo -n docker load"

echo "== deploy =="
ssh_prod "sudo -n docker tag '$TAG' '$APP_IMAGE' && sudo -n docker compose -p fischer-portal-prod -f '$PROD_COMPOSE' --env-file '$PROD_ENV' up -d --no-deps app"

# Keep the health check inside one SSH session. Opening a new SSH connection
# every two seconds can trip MaxStartups/fail2ban on busy deploys.
HEALTH_CMD="for i in \$(seq 1 60); do curl -fsS --max-time 5 http://127.0.0.1:${APP_PORT}/ >/dev/null && exit 0; sleep 2; done; exit 1"
if ssh_prod "$HEALTH_CMD"; then
  echo "deploy ok: $TAG"
  exit 0
fi

echo "deploy failed; rolling back to previous image" >&2
if [[ -n "$PREV" ]]; then
  ssh_prod "sudo -n docker tag '$PREV_TAG' '$APP_IMAGE' && sudo -n docker compose -p fischer-portal-prod -f '$PROD_COMPOSE' --env-file '$PROD_ENV' up -d --no-deps app" || true
fi
exit 1
