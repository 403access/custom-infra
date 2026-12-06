#!/usr/bin/env bash
# Step 20 – Coolify via its official installer.
# The installer owns /data/coolify/source and the compose files; we only add the data override and
# the first admin account. Idempotent: an existing installation is reused.
[ -n "${BASH_VERSION:-}" ] || exec bash "$0" "$@"
# shellcheck source=../lib.sh
source "$(dirname "${BASH_SOURCE[0]}")/../lib.sh"

ENV_NAME="${PLATFORM_ENV:-${1:-dev}}"
load_environment "$ENV_NAME"
require_root
require_tools curl
step "Coolify (${ENVIRONMENT})"

COOLIFY_DIR=/data/coolify
COOLIFY_ENV="${COOLIFY_DIR}/source/.env"
CUSTOM_COMPOSE="${COOLIFY_DIR}/source/docker-compose.custom.yml"

coolify_env_get() { [[ -f "$COOLIFY_ENV" ]] && sed -n "s/^$1=//p" "$COOLIFY_ENV" | tail -1 | tr -d "\"'"; }
coolify_env_set() {
  [[ "$(coolify_env_get "$1" || true)" != "$2" ]] || return 1
  mkdir -p "$(dirname "$COOLIFY_ENV")"
  touch "$COOLIFY_ENV"
  sed -i "/^$1=/d" "$COOLIFY_ENV"
  echo "$1=$2" >>"$COOLIFY_ENV"
}

coolify_compose() {
  local file files=(-f "${COOLIFY_DIR}/source/docker-compose.yml" -f "${COOLIFY_DIR}/source/docker-compose.prod.yml")
  for file in docker-compose.custom.yml docker-compose.postgres-upgrade.yml; do
    [[ -f "${COOLIFY_DIR}/source/${file}" ]] && files+=(-f "${COOLIFY_DIR}/source/${file}")
  done
  docker compose --env-file "$COOLIFY_ENV" "${files[@]}" "$@"
}

coolify_sql() {
  local dbuser
  dbuser="$(sed -n 's/^DB_USERNAME=//p' "$COOLIFY_ENV" | tr -d '"')"
  docker exec coolify-db psql -qtA -U "${dbuser:-coolify}" -d coolify -c "$1"
}
coolify_has_root() { [[ "$(coolify_sql 'SELECT count(*) FROM users WHERE id=0;')" == 1 ]]; }

setup_data_dirs() {
  local volume device
  for volume in coolify-db coolify-redis; do
    command -v docker >/dev/null 2>&1 && docker volume inspect "$volume" >/dev/null 2>&1 || continue
    device="$(docker volume inspect -f '{{index .Options "device"}}' "$volume")"
    if [[ "$device" != "${COOLIFY_DIR}/"* ]]; then
      yellow "volume '${volume}' already exists as a plain Docker volume – its data stays in /var/lib/docker"
      return
    fi
  done
  mkdir -p "${COOLIFY_DIR}/postgres" "${COOLIFY_DIR}/redis" "${COOLIFY_DIR}/source"
  install -m 600 "${ROOT_DIR}/deploy/compose/coolify/docker-compose.custom.yml" "$CUSTOM_COMPOSE"
  green "Coolify database + Redis data stay in ${COOLIFY_DIR}"
}

setup_data_dirs

changed=0
coolify_env_set APP_PORT "$COOLIFY_PORT" && changed=1
coolify_env_set AUTOUPDATE "$COOLIFY_AUTOUPDATE" && changed=1

if container_exists coolify; then
  green "Coolify already installed – skipping installer"
  if (( changed )); then
    yellow "port/auto-update changed – recreating the coolify container"
    coolify_compose up -d --no-deps coolify
  fi
else
  mkdir -p "${COOLIFY_DIR}/source"
  install -m 600 "${ROOT_DIR}/deploy/compose/coolify/docker-compose.custom.yml" "$CUSTOM_COMPOSE"
  curl -fsSL https://cdn.coollabs.io/coolify/install.sh -o /tmp/coolify-install.sh
  coolify_version="${COOLIFY_IMAGE##*:}"
  echo "Installing Coolify ${coolify_version}"
  env \
    ROOT_USERNAME="$COOLIFY_ROOT_USERNAME" \
    ROOT_USER_EMAIL="$COOLIFY_ROOT_EMAIL" \
    ROOT_USER_PASSWORD="$COOLIFY_ROOT_PASSWORD" \
    DOCKER_ADDRESS_POOL_BASE="$DOCKER_ADDRESS_POOL_BASE" \
    DOCKER_ADDRESS_POOL_SIZE="$DOCKER_ADDRESS_POOL_SIZE" \
    AUTOUPDATE="$COOLIFY_AUTOUPDATE" \
    bash /tmp/coolify-install.sh ${coolify_version:+"${coolify_version#v}"}
fi

wait_http "http://127.0.0.1:${COOLIFY_PORT}/api/health" "Coolify" 90

if coolify_has_root; then
  green "Coolify admin account exists (${COOLIFY_ROOT_EMAIL})"
else
  die "Coolify admin was not created – check: docker logs coolify | grep -A4 'Invalid Root User'"
fi

# Coolify auto-detects the public office IP; redirects and webhooks must use the configured server IP.
coolify_sql "UPDATE instance_settings SET public_ipv4='${SERVER_IP}', public_ipv6=NULL WHERE id=0;" >/dev/null
green "Coolify public IPv4 set to ${SERVER_IP}"

if [[ "$(coolify_sql 'SELECT is_registration_enabled FROM instance_settings WHERE id=0;')" == "f" ]]; then
  green "Coolify self-registration is disabled"
else
  coolify_sql "UPDATE instance_settings SET is_registration_enabled=false WHERE id=0;" >/dev/null
  green "Coolify self-registration disabled"
fi

# Timezone is a column in recent versions; tolerate older schemas.
if [[ "$(coolify_sql "SELECT count(*) FROM information_schema.columns WHERE table_name='instance_settings' AND column_name='instance_timezone';")" == 1 ]]; then
  coolify_sql "UPDATE instance_settings SET instance_timezone='${TIMEZONE}' WHERE id=0;" >/dev/null
fi

green "Coolify: ${PUBLIC_SCHEME}://coolify.${PUBLIC_DOMAIN} (internal http://127.0.0.1:${COOLIFY_PORT})"
yellow "Back up ${COOLIFY_ENV} outside the server – it contains Coolify's APP_KEY"
