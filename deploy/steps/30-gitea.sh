#!/usr/bin/env bash
# Step 30 – Gitea container + admin user. Repositories, SQLite and LFS live in ${DATA_DIR}/gitea.
[ -n "${BASH_VERSION:-}" ] || exec bash "$0" "$@"
# shellcheck source=../lib.sh
source "$(dirname "${BASH_SOURCE[0]}")/../lib.sh"

ENV_NAME="${PLATFORM_ENV:-${1:-dev}}"
load_environment "$ENV_NAME"
require_root
require_tools docker openssl curl
step "Gitea (${ENVIRONMENT})"

mkdir -p "$GITEA_DIR"
install -m 644 "${ROOT_DIR}/deploy/compose/gitea/docker-compose.yml" "${GITEA_DIR}/docker-compose.yml"

old_env() {
  [[ -f "${GITEA_DIR}/.env" ]] || return 0
  sed -n "s/^$1=//p" "${GITEA_DIR}/.env" | tail -1 | sed -E "s/^'(.*)'$/\1/"
}
GITEA_SECRET_KEY="$(old_env GITEA_SECRET_KEY)"
[[ -n "$GITEA_SECRET_KEY" ]] || GITEA_SECRET_KEY="$(openssl rand -hex 32)"

GITEA_REG_DISABLED="${GITEA_DISABLE_REGISTRATION:-true}"
if [[ "$GITEA_REG_DISABLED" == "true" ]]; then GITEA_REG_BUTTON=false; else GITEA_REG_BUTTON=true; fi

write_env "${GITEA_DIR}/.env" \
  "SERVER_IP='${SERVER_IP}'" \
  "TIMEZONE='${TIMEZONE}'" \
  "GITEA_IMAGE='${GITEA_IMAGE}'" \
  "GITEA_HTTP_PORT='${GITEA_HTTP_PORT}'" \
  "GITEA_SSH_PORT='${GITEA_SSH_PORT}'" \
  "GITEA_SECRET_KEY='${GITEA_SECRET_KEY}'" \
  "GITEA_UID='1000'" \
  "GITEA_GID='1000'" \
  "GITEA_APP_NAME='${GITEA_APP_NAME}'" \
  "GITEA_ROOT_URL='${GITEA_ROOT_URL}'" \
  "GITEA_DOMAIN='${GITEA_DOMAIN}'" \
  "GITEA_REG_DISABLED='${GITEA_REG_DISABLED}'" \
  "GITEA_REG_BUTTON='${GITEA_REG_BUTTON}'" \
  "GITEA_REQUIRE_SIGNIN='${GITEA_REQUIRE_SIGNIN:-true}'" \
  "GITEA_DEFAULT_PRIVATE='private'" \
  "GITEA_DEFAULT_BRANCH='${GITEA_DEFAULT_BRANCH:-main}'" \
  "GITEA_LFS='true'" \
  "GITEA_MAILER_ENABLED='${GITEA_MAILER_ENABLED}'" \
  "GITEA_MAIL_PROTOCOL='${GITEA_MAIL_PROTOCOL}'" \
  "SMTP_HOST='${SMTP_HOST:-}'" \
  "SMTP_PORT='${SMTP_PORT:-25}'" \
  "GITEA_MAIL_USER=$(dotenv_quote "${GITEA_MAIL_USER}")" \
  "GITEA_MAIL_PASSWD=$(dotenv_quote "${GITEA_MAIL_PASSWD}")" \
  "GITEA_MAIL_FROM='${GITEA_MAIL_FROM}'" \
  "GITEA_MAIL_TRUST_CERT='${GITEA_MAIL_TRUST_CERT}'"

if container_exists gitea; then
  current_dir="$(docker inspect -f '{{index .Config.Labels "com.docker.compose.project.working_dir"}}' gitea)"
  [[ "$current_dir" == "$GITEA_DIR" ]] || die "a 'gitea' container from another project exists – stop/rename it first"
fi

# Ensure the data dir is owned by Gitea's UID before the first start.
mkdir -p "${GITEA_DIR}/data"
if [[ -z "$(ls -A "${GITEA_DIR}/data" 2>/dev/null)" ]]; then
  chown -R 1000:1000 "${GITEA_DIR}/data"
fi

compose "$GITEA_DIR" gitea up -d
wait_http "http://127.0.0.1:${GITEA_HTTP_PORT}/api/healthz" "Gitea" 60

if gitea_admin_exists; then
  green "Gitea admin '${GITEA_ADMIN_USER}' exists"
else
  docker exec -u git gitea gitea admin user create --admin \
    --username "$GITEA_ADMIN_USER" \
    --email "$GITEA_ADMIN_EMAIL" \
    --password "$GITEA_ADMIN_PASSWORD" \
    --must-change-password=false >/dev/null
  green "Gitea admin '${GITEA_ADMIN_USER}' created"
fi

green "Gitea: ${GITEA_ROOT_URL} (internal http://127.0.0.1:${GITEA_HTTP_PORT}, Coolify uses http://gitea:3000)"
