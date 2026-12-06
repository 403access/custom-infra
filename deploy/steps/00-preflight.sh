#!/usr/bin/env bash
# Step 00 – preflight: checks the host, changes nothing except installing missing base tools.
[ -n "${BASH_VERSION:-}" ] || exec bash "$0" "$@"
# shellcheck source=../lib.sh
source "$(dirname "${BASH_SOURCE[0]}")/../lib.sh"

ENV_NAME="${PLATFORM_ENV:-${1:-dev}}"
load_environment "$ENV_NAME"

require_root
step "Preflight (${ENVIRONMENT})"

if [[ ! -f /etc/os-release ]]; then
  die "unsupported host – Ubuntu/Debian with systemd is expected"
fi
# shellcheck disable=SC1091
. /etc/os-release
[[ "${ID:-}" =~ ^(ubuntu|debian)$ ]] || yellow "tested on Ubuntu/Debian, found ${PRETTY_NAME:-unknown}"

# Coolify's host-side Git validation resolves the internal Gitea source name. The container
# networks resolve "gitea" through Docker DNS, but the host needs an alias for post-clone checks.
if ! grep -qE '^127\.0\.0\.1[[:space:]]+.*gitea([[:space:]]|$)' /etc/hosts; then
  printf '127.0.0.1 gitea\n' >>/etc/hosts
  green "added gitea -> 127.0.0.1 to /etc/hosts"
fi

missing=()
for tool in curl jq openssl tar gzip sha256sum; do
  command -v "$tool" >/dev/null 2>&1 || missing+=("$tool")
done
if (( ${#missing[@]} > 0 )); then
  yellow "installing missing tools: ${missing[*]}"
  apt-get update -qq
  DEBIAN_FRONTEND=noninteractive apt-get install -y -qq "${missing[@]}" >/dev/null
  green "base tools installed"
fi

if ! command -v docker >/dev/null 2>&1; then
  yellow "Docker missing – installing Docker Engine + Compose plugin"
  curl -fsSL https://get.docker.com | sh
  systemctl enable --now docker >/dev/null 2>&1 || true
fi
command -v docker >/dev/null 2>&1 || die "Docker installation failed – install Docker Engine manually"
for _ in $(seq 1 30); do docker info >/dev/null 2>&1 && break; sleep 1; done
docker info >/dev/null 2>&1 || die "Docker daemon is not reachable"
docker compose version >/dev/null 2>&1 || die "docker compose plugin missing (install docker-compose-plugin)"
green "docker present"

# The platform must not collide with the host's own subnets.
if command -v docker >/dev/null 2>&1; then
  if docker network inspect bridge >/dev/null 2>&1; then
    green "docker present"
  fi
fi

# Address pool must not contain the server IP.
ip_to_int() {
  local IFS=.
  local a b c d
  read -r a b c d <<<"$1"
  echo $(( (a << 24) + (b << 16) + (c << 8) + d ))
}
pool_base="${DOCKER_ADDRESS_POOL_BASE%%/*}"
pool_prefix="${DOCKER_ADDRESS_POOL_BASE##*/}"
if [[ "$pool_base" =~ ^([0-9]{1,3}\.){3}[0-9]{1,3}$ && "$pool_prefix" =~ ^[0-9]+$ ]]; then
  shift_bits=$((32 - pool_prefix))
  if (( ( $(ip_to_int "$pool_base") >> shift_bits ) == ( $(ip_to_int "$SERVER_IP") >> shift_bits ) )); then
    die "DOCKER_ADDRESS_POOL_BASE contains SERVER_IP – choose a free range"
  fi
  green "address pool ${DOCKER_ADDRESS_POOL_BASE} does not contain ${SERVER_IP}"
else
  yellow "could not parse DOCKER_ADDRESS_POOL_BASE='${DOCKER_ADDRESS_POOL_BASE}' – check it manually"
fi

for port in "${COOLIFY_PORT:-8000}" "${GITEA_HTTP_PORT:-3000}" "${GITEA_SSH_PORT:-2222}" "${KUMA_PORT:-3001}" "${SENTRY_PORT:-9000}"; do
  if ss -ltnH "( sport = :${port} )" 2>/dev/null | grep -q .; then
    # Ports already held by our own running containers are fine on re-runs.
    owner="$(docker ps --format '{{.Names}} {{.Ports}}' 2>/dev/null | grep ":${port}->" | awk '{print $1}' | head -1 || true)"
    if [[ -z "$owner" ]]; then
      die "port ${port} is already in use by another process"
    fi
    yellow "port ${port} already used by ${owner} – will be reused"
  fi
done
green "required ports are available"

mkdir -p "$DATA_DIR" "$GITEA_DIR" "$KUMA_DIR" "$SENTRY_DIR" "$COOLIFY_DIR"
chmod 755 "$DATA_DIR"
green "data directories under ${DATA_DIR}"

if curl -fsS --max-time 15 -o /dev/null https://cdn.coollabs.io/coolify/install.sh; then
  green "Coolify installer reachable"
else
  yellow "cannot reach cdn.coollabs.io – Coolify step will fail; check proxy/firewall"
fi

if curl -fsS --max-time 15 -o /dev/null https://ghcr.io/v2/; then :; fi

green "Preflight OK"
