#!/usr/bin/env bash
# Step 50 – self-hosted Sentry via the official getsentry/self-hosted wrapper.
# Sentry needs Kafka/ClickHouse/Relay/Snuba; hiding that complexity behind one step is the only
# pragmatic way to keep Sentry real while the platform stays small.
[ -n "${BASH_VERSION:-}" ] || exec bash "$0" "$@"
# shellcheck source=../lib.sh
source "$(dirname "${BASH_SOURCE[0]}")/../lib.sh"

ENV_NAME="${PLATFORM_ENV:-${1:-dev}}"
load_environment "$ENV_NAME"
require_root
if [[ "${SENTRY_ENABLED:-true}" != "true" ]]; then
  green "Sentry disabled (SENTRY_ENABLED=false) – skipping"
  exit 0
fi
require_tools git curl openssl
step "Sentry (${ENVIRONMENT})"

SENTRY_HOME="${SENTRY_HOME:-/opt/sentry-self-hosted}"
SENTRY_TAG="${SENTRY_IMAGE##*:}"
[[ "$SENTRY_TAG" =~ ^[0-9]+\.[0-9]+ ]] || die "SENTRY_IMAGE must be pinned to a release tag like 24.12.0"
SENTRY_ENV="${SENTRY_HOME}/.env"

if [[ ! -d "${SENTRY_HOME}/.git" ]]; then
  mkdir -p "$(dirname "$SENTRY_HOME")"
  git clone --depth 1 --branch "$SENTRY_TAG" https://github.com/getsentry/self-hosted.git "$SENTRY_HOME"
  green "Sentry self-hosted ${SENTRY_TAG} cloned to ${SENTRY_HOME}"
else
  current="$(git -C "$SENTRY_HOME" describe --tags --exact-match 2>/dev/null || true)"
  if [[ "$current" != "$SENTRY_TAG" ]]; then
    yellow "Sentry checkout is '${current:-unknown}', expected ${SENTRY_TAG} – fetch the pinned tag"
    git -C "$SENTRY_HOME" fetch --depth 1 origin tag "$SENTRY_TAG"
    git -C "$SENTRY_HOME" checkout -q "$SENTRY_TAG"
  fi
  green "Sentry self-hosted ${SENTRY_TAG} present"
fi

touch "$SENTRY_ENV"
chmod 600 "$SENTRY_ENV"

env_put() { # key value
  local key="$1" value="$2"
  sed -i "/^${key}=/d" "$SENTRY_ENV"
  printf '%s=%s\n' "$key" "$value" >>"$SENTRY_ENV"
}
env_get() { sed -n "s/^$1=//p" "$SENTRY_ENV" | tail -1; }

env_put SENTRY_BIND "0.0.0.0:${SENTRY_PORT}"
env_put SENTRY_SYSTEM_URL "${PUBLIC_SCHEME}://sentry.${PUBLIC_DOMAIN}"
env_put COMPOSE_PROJECT_NAME "sentry"
env_put SENTRY_SINGLE_ORGANIZATION "false"
env_put SENTRY_IMAGE "$SENTRY_IMAGE"
[[ -n "$(env_get SENTRY_SECRET_KEY)" ]] || env_put SENTRY_SECRET_KEY "$(openssl rand -hex 32)"
[[ -n "$(env_get POSTGRES_PASSWORD)" ]] || env_put POSTGRES_PASSWORD "$(openssl rand -hex 24)"
# Keep generated secrets off the terminal.
green "Sentry configuration written to ${SENTRY_ENV} (mode 600)"

cd "$SENTRY_HOME"
# The installer is idempotent and does not overwrite existing secrets.
if [[ ! -f "${SENTRY_HOME}/.installed" ]]; then
  if ! ./install.sh --no-user-prompt; then
    yellow "install.sh --no-user-prompt failed – retrying with interactive-compatible defaults"
    ./install.sh </dev/null
  fi
  date -Is >"${SENTRY_HOME}/.installed"
  green "Sentry installer finished"
else
  green "Sentry already installed – skipping installer"
fi

docker compose --env-file "$SENTRY_ENV" up -d
wait_http "http://127.0.0.1:${SENTRY_PORT}/_health/" "Sentry" 120

# Create the initial superuser once. The implementation is idempotent: an existing user is kept.
if docker compose --env-file "$SENTRY_ENV" exec -T web sentry shell -c \
  "from sentry.models.user import User; import sys; sys.exit(0 if User.objects.filter(email='${SENTRY_ADMIN_EMAIL}').exists() else 1)" >/dev/null 2>&1; then
  green "Sentry superuser '${SENTRY_ADMIN_EMAIL}' exists"
else
  docker compose --env-file "$SENTRY_ENV" run --rm web createuser \
    --email "$SENTRY_ADMIN_EMAIL" --password "$SENTRY_ADMIN_PASSWORD" --superuser
  green "Sentry superuser '${SENTRY_ADMIN_EMAIL}' created"
fi

green "Sentry: ${PUBLIC_SCHEME}://sentry.${PUBLIC_DOMAIN} (internal http://127.0.0.1:${SENTRY_PORT})"
yellow "Sentry data lives in Docker volumes prefixed with 'sentry_' – included in the Netcup provider backup"
