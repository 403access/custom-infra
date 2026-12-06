#!/usr/bin/env bash
# Step 40 – Uptime Kuma container and admin account. Runs outside Coolify on purpose.
# Monitors and notifications are added by the TypeScript integration step.
[ -n "${BASH_VERSION:-}" ] || exec bash "$0" "$@"
# shellcheck source=../lib.sh
source "$(dirname "${BASH_SOURCE[0]}")/../lib.sh"

ENV_NAME="${PLATFORM_ENV:-${1:-dev}}"
load_environment "$ENV_NAME"
require_root
require_tools docker jq curl
step "Uptime Kuma (${ENVIRONMENT})"

mkdir -p "$KUMA_DIR"
install -m 644 "${ROOT_DIR}/deploy/compose/uptime-kuma/docker-compose.yml" "${KUMA_DIR}/docker-compose.yml"
install -m 644 "${ROOT_DIR}/deploy/compose/uptime-kuma/kuma-setup.js" "${KUMA_DIR}/kuma-setup.js"
write_env "${KUMA_DIR}/.env" \
  "KUMA_IMAGE='${KUMA_IMAGE}'" \
  "KUMA_PORT='${KUMA_PORT}'" \
  "TIMEZONE='${TIMEZONE}'"

if container_exists uptime-kuma; then
  current_dir="$(docker inspect -f '{{index .Config.Labels "com.docker.compose.project.working_dir"}}' uptime-kuma)"
  [[ "$current_dir" == "$KUMA_DIR" ]] || die "an 'uptime-kuma' container from another project exists – stop/rename it first"
fi

compose "$KUMA_DIR" uptime-kuma up -d
wait_http "http://127.0.0.1:${KUMA_PORT}/" "Uptime Kuma" 60

need="$(kuma_setup '{"url":"http://127.0.0.1:3001","probe":true}')" || die "cannot query Uptime Kuma setup state"
if [[ "$need" == "false" ]]; then
  green "Uptime Kuma admin exists"
else
  # Create the admin immediately: until then, the first visitor could claim the instance.
  kuma_setup "$(jq -nc --arg u "$KUMA_ADMIN_USER" --arg p "$KUMA_ADMIN_PASSWORD" \
    '{url:"http://127.0.0.1:3001", username:$u, password:$p, monitors:[]}')" ||
    die "Uptime Kuma admin setup failed"
  green "Uptime Kuma admin '${KUMA_ADMIN_USER}' created and setup page closed"
fi

green "Uptime Kuma: ${PUBLIC_SCHEME}://uptime.${PUBLIC_DOMAIN} (internal http://127.0.0.1:${KUMA_PORT})"
