#!/usr/bin/env bash
# Shared bootstrap helpers. Sourced by every step, never executed directly.
# shellcheck shell=bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
export ROOT_DIR

red()   { printf '\033[31m%s\033[0m\n' "$*"; }
green() { printf '\033[32m%s\033[0m\n' "$*"; }
yellow(){ printf '\033[33m%s\033[0m\n' "$*"; }
step()  { printf '\n\033[1m== %s\033[0m\n' "$*"; }
die()   { red "ERROR: $*"; exit 1; }

require_root() { [[ ${EUID:-$(id -u)} -eq 0 ]] || die "run this step with sudo"; }

require_tools() {
  local tool
  for tool in "$@"; do
    command -v "$tool" >/dev/null 2>&1 || die "'$tool' is missing – run deploy/steps/00-preflight.sh"
  done
}

load_environment() {
  local name="${1:?environment name required}"
  ENV_NAME="$name"
  ENV_FILE="${ROOT_DIR}/config/environments/${name}.env"
  [[ -f "$ENV_FILE" ]] || die "missing ${ENV_FILE} – copy config/environments/${name}.example.env and edit it"
  # shellcheck disable=SC1090
  set -a
  source "$ENV_FILE"
  set +a

  [[ "${ENVIRONMENT:-}" == "$name" ]] || die "${ENV_FILE} declares ENVIRONMENT=${ENVIRONMENT:-<empty>}, expected ${name}"
  [[ "${DEPLOY_ORIGIN:-}" == "dev" ]] || die "DEPLOY_ORIGIN must be 'dev' – PROD accepts deployments only from DEV"

  DATA_DIR="${DATA_DIR:-/data}"
  SERVER_IP="${SERVER_IP:?SERVER_IP is required}"
  PUBLIC_DOMAIN="${PUBLIC_DOMAIN:?PUBLIC_DOMAIN is required}"
  PUBLIC_SCHEME="${PUBLIC_SCHEME:-https}"
  TIMEZONE="${TIMEZONE:-UTC}"
  DOCKER_ADDRESS_POOL_BASE="${DOCKER_ADDRESS_POOL_BASE:-172.20.0.0/14}"
  DOCKER_ADDRESS_POOL_SIZE="${DOCKER_ADDRESS_POOL_SIZE:-24}"

  # Defaults mirror src/config/schema.ts so the shell bootstrap works with a minimal file.
  GITEA_IMAGE="${GITEA_IMAGE:-gitea/gitea:1.24}"
  GITEA_HTTP_PORT="${GITEA_HTTP_PORT:-3000}"
  GITEA_SSH_PORT="${GITEA_SSH_PORT:-2222}"
  GITEA_ADMIN_USER="${GITEA_ADMIN_USER:-platform-admin}"
  GITEA_APP_NAME="${GITEA_APP_NAME:-Gitea}"
  GITEA_REQUIRE_SIGNIN="${GITEA_REQUIRE_SIGNIN:-true}"
  GITEA_DISABLE_REGISTRATION="${GITEA_DISABLE_REGISTRATION:-true}"
  GITEA_DEFAULT_BRANCH="${GITEA_DEFAULT_BRANCH:-main}"
  GITEA_TEST_REPO="${GITEA_TEST_REPO-platform-smoke}"
  GITEA_WEBHOOK_ORGS="${GITEA_WEBHOOK_ORGS-all}"
  COOLIFY_IMAGE="${COOLIFY_IMAGE:-ghcr.io/coollabsio/coolify:4.5.2}"
  COOLIFY_PORT="${COOLIFY_PORT:-8000}"
  COOLIFY_AUTOUPDATE="${COOLIFY_AUTOUPDATE:-false}"
  COOLIFY_ROOT_USERNAME="${COOLIFY_ROOT_USERNAME:-admin}"
  KUMA_IMAGE="${KUMA_IMAGE:-louislam/uptime-kuma:2}"
  KUMA_PORT="${KUMA_PORT:-3001}"
  KUMA_ADMIN_USER="${KUMA_ADMIN_USER:-admin}"
  KUMA_INTERVAL="${KUMA_INTERVAL:-60}"
  SENTRY_IMAGE="${SENTRY_IMAGE:-getsentry/sentry:24.12.0}"
  SENTRY_ENABLED="${SENTRY_ENABLED:-true}"
  SENTRY_PORT="${SENTRY_PORT:-9000}"
  SENTRY_HOME="${SENTRY_HOME:-/opt/sentry-self-hosted}"
  SENTRY_ORGANIZATION="${SENTRY_ORGANIZATION:-platform}"
  SENTRY_PROJECT="${SENTRY_PROJECT:-applications}"
  SENTRY_TEAM="${SENTRY_TEAM:-platform}"
  SENTRY_API_TOKEN="${SENTRY_API_TOKEN:-}"
  SMTP_PORT="${SMTP_PORT:-25}"
  SMTP_TLS="${SMTP_TLS:-none}"
  SMTP_TLS_VERIFY="${SMTP_TLS_VERIFY:-true}"
  SMTP_USER="${SMTP_USER:-}"
  SMTP_PASSWORD="${SMTP_PASSWORD:-}"
  SMTP_FROM_NAME="${SMTP_FROM_NAME:-Platform}"
  BACKUP_DIR="${BACKUP_DIR:-/var/backups/platform}"
  BACKUP_KEEP="${BACKUP_KEEP:-7}"
  BACKUP_REMOTE="${BACKUP_REMOTE:-}"

  GITEA_DOMAIN="gitea.${PUBLIC_DOMAIN}"
  GITEA_ROOT_URL="${PUBLIC_SCHEME}://${GITEA_DOMAIN}/"
  GITEA_DIR="${DATA_DIR}/gitea"
  KUMA_DIR="${DATA_DIR}/uptime-kuma"
  SENTRY_DIR="${DATA_DIR}/sentry"
  COOLIFY_DIR="/data/coolify"
  PLATFORM_STATE_DIR="${DATA_DIR}/.platform"
  mkdir -p "$PLATFORM_STATE_DIR"
  chmod 700 "$PLATFORM_STATE_DIR"

  MAIL_ON=false
  GITEA_MAILER_ENABLED=false
  GITEA_MAIL_PROTOCOL=smtp
  GITEA_MAIL_USER=""
  GITEA_MAIL_PASSWD=""
  GITEA_MAIL_FROM=""
  GITEA_MAIL_TRUST_CERT=false
  if [[ -n "${SMTP_HOST:-}" && -n "${SMTP_FROM:-}" ]]; then
    MAIL_ON=true
    GITEA_MAILER_ENABLED=true
    GITEA_MAIL_USER="${SMTP_USER:-}"
    GITEA_MAIL_PASSWD="${SMTP_PASSWORD:-}"
    [[ -z "$GITEA_MAIL_USER" || -n "$GITEA_MAIL_PASSWD" ]] ||
      die "SMTP_PASSWORD is required when SMTP_USER is set – run deploy/ops/configure-smtp.sh"
    case "${SMTP_TLS:-none}" in
      none) GITEA_MAIL_PROTOCOL=smtp ;;
      starttls) GITEA_MAIL_PROTOCOL=smtp+starttls ;;
      tls) GITEA_MAIL_PROTOCOL=smtps ;;
      *) die "SMTP_TLS must be none, starttls or tls" ;;
    esac
    GITEA_MAIL_FROM="${SMTP_FROM_NAME:-Platform} <${SMTP_FROM}>"
    [[ "${SMTP_TLS_VERIFY:-true}" == "true" ]] || GITEA_MAIL_TRUST_CERT=true
  fi
}

bun_bin() {
  if command -v bun >/dev/null 2>&1; then command -v bun; return; fi
  if [[ -x "${HOME}/.bun/bin/bun" ]]; then echo "${HOME}/.bun/bin/bun"; return; fi
  echo ""
}

ensure_bun() {
  local bun
  bun="$(bun_bin)"
  if [[ -z "$bun" ]]; then
    # Progress must go to stderr: callers capture this function's stdout as the bun path.
    step "Installing Bun" >&2
    curl -fsSL https://bun.sh/install | bash >&2
    export PATH="${HOME}/.bun/bin:${PATH}"
    bun="$(bun_bin)"
  fi
  [[ -n "$bun" ]] || die "Bun installation failed – install it manually from https://bun.sh"
  echo "$bun"
}

container_exists() {
  command -v docker >/dev/null 2>&1 && docker ps -a --format '{{.Names}}' | grep -x "$1" >/dev/null
}

container_running() {
  command -v docker >/dev/null 2>&1 && docker ps --format '{{.Names}}' | grep -x "$1" >/dev/null
}

wait_http() { # url label [attempts]
  local url="$1" label="$2" attempts="${3:-60}" index
  for ((index = 0; index < attempts; index++)); do
    if curl -fsS -o /dev/null --max-time 5 "$url" 2>/dev/null; then
      green "  ${label} is up"
      return 0
    fi
    sleep 2
  done
  die "${label} not reachable at ${url}"
}

wait_http_soft() { # url label [attempts] – returns 1 instead of exiting
  local url="$1" label="$2" attempts="${3:-60}" index
  for ((index = 0; index < attempts; index++)); do
    if curl -fsS -o /dev/null --max-time 5 "$url" 2>/dev/null; then
      green "  ${label} is up"
      return 0
    fi
    sleep 2
  done
  yellow "  ${label} is not reachable at ${url} yet"
  return 1
}

compose() { # dir project args...
  local dir="$1" project="$2"
  shift 2
  docker compose --project-name "$project" --env-file "${dir}/.env" -f "${dir}/docker-compose.yml" "$@"
}

ensure_network() {
  docker network inspect "$1" >/dev/null 2>&1 || docker network create "$1" >/dev/null
}

write_env() { # file key=value...
  local file="$1"
  shift
  umask 077
  : >"$file"
  local entry
  for entry in "$@"; do
    printf "%s\n" "$entry" >>"$file"
  done
}

# Quote a value for a Docker Compose --env-file. Compose expands `$` in double-quoted
# values, so escape it together with `"` and `\`. Single quotes are not usable here because
# Compose does not support the shell's '\'' escape and SMTP passwords may contain one.
dotenv_quote() { # value
  local value="$1"
  case "$value" in
    *$'\n'*|*$'\r'*) die "SMTP values must not contain newlines" ;;
  esac
  value="${value//\\/\\\\}"
  value="${value//\"/\\\"}"
  value="${value//\$/\\\$}"
  printf '"%s"' "$value"
}

gitea_admin_exists() {
  docker exec -u git gitea gitea admin user list --admin 2>/dev/null |
    awk 'NR>1 {print $2}' | grep -x "${GITEA_ADMIN_USER}" >/dev/null
}

kuma_setup() { # json
  docker cp "${ROOT_DIR}/deploy/compose/uptime-kuma/kuma-setup.js" uptime-kuma:/tmp/kuma-setup.js >/dev/null
  docker exec -i uptime-kuma node /tmp/kuma-setup.js <<<"$1"
}

# Host folder behind a container mount (bind source or bind-type volume device).
data_dir() { # container destination
  local type name src dest
  while IFS='|' read -r type name src dest; do
    [[ "$dest" == $2 ]] || continue
    if [[ "$type" == volume ]]; then
      src="$(docker volume inspect -f '{{index .Options "device"}}' "$name" 2>/dev/null || true)"
    fi
    echo "$src"
    return
  done < <(docker inspect -f '{{range .Mounts}}{{.Type}}|{{.Name}}|{{.Source}}|{{.Destination}}{{"\n"}}{{end}}' "$1" 2>/dev/null)
}

print_summary() {
  cat <<EOF

Platform (${ENVIRONMENT})
  Gitea     ${PUBLIC_SCHEME}://gitea.${PUBLIC_DOMAIN}   internal http://127.0.0.1:${GITEA_HTTP_PORT:-3000}
  Coolify   ${PUBLIC_SCHEME}://coolify.${PUBLIC_DOMAIN} internal http://127.0.0.1:${COOLIFY_PORT:-8000}
  Kuma      ${PUBLIC_SCHEME}://uptime.${PUBLIC_DOMAIN}  internal http://127.0.0.1:${KUMA_PORT:-3001}
  Sentry    ${PUBLIC_SCHEME}://sentry.${PUBLIC_DOMAIN}  internal http://127.0.0.1:${SENTRY_PORT:-9000}

Data: ${DATA_DIR}   State: ${PLATFORM_STATE_DIR}
EOF
}
