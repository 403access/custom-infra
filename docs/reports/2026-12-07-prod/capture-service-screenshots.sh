#!/usr/bin/env bash
# Reproduce the service screenshots in this report directory.
#
# 1. Put the platform credentials in an env file (mode 0600), for example the
#    variables from /opt/platform/config/environments/dev.env on TEST.
# 2. Enable local TCP forwarding for fadmin on TEST (see README.md).
# 3. Run: FISCHER_CREDS=/path/to/creds.env ./capture-service-screenshots.sh
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$HERE/../../.." && pwd)"
OUT="${OUT:-$HERE/screenshots}"

: "${FISCHER_CREDS:?set FISCHER_CREDS to the env file with platform credentials}"

TEST_SSH_KEY="${TEST_SSH_KEY:-$ROOT/credentials/fischer-entwickler_ed25519}"
TEST_KNOWN_HOSTS="${TEST_KNOWN_HOSTS:-$ROOT/credentials/known_hosts.txt}"
TEST_SSH_HOST="${TEST_SSH_HOST:-fadmin@62.83.133.82}"

# shellcheck disable=SC1090
set -a
. "$FISCHER_CREDS"
set +a

export GITEA_URL="${GITEA_URL:-http://127.0.0.1:13000}"
export COOLIFY_URL="${COOLIFY_URL:-http://127.0.0.1:18000}"
export KUMA_URL="${KUMA_URL:-http://127.0.0.1:13001}"

export GITEA_USER="${GITEA_USER:-${GITEA_ADMIN_USER:-}}"
export GITEA_PASSWORD="${GITEA_PASSWORD:-${GITEA_ADMIN_PASSWORD:-}}"
export COOLIFY_EMAIL="${COOLIFY_EMAIL:-${COOLIFY_ROOT_EMAIL:-}}"
export COOLIFY_PASSWORD="${COOLIFY_PASSWORD:-${COOLIFY_ROOT_PASSWORD:-}}"
export KUMA_USER="${KUMA_USER:-${KUMA_ADMIN_USER:-}}"
export KUMA_PASSWORD="${KUMA_PASSWORD:-${KUMA_ADMIN_PASSWORD:-}}"

mkdir -p "$OUT"

port_open() {
  curl -sS -o /dev/null --max-time 2 "http://127.0.0.1:$1/" >/dev/null 2>&1
}

TUNNEL_PID=""
cleanup() {
  if [[ -n "$TUNNEL_PID" ]]; then
    kill "$TUNNEL_PID" 2>/dev/null || true
  fi
}
trap cleanup EXIT

if ! port_open 13000 || ! port_open 18000 || ! port_open 13001; then
  echo "starting SSH tunnel to $TEST_SSH_HOST"
  ssh -N \
    -i "$TEST_SSH_KEY" \
    -o IdentitiesOnly=yes -o BatchMode=yes -o StrictHostKeyChecking=yes \
    -o UserKnownHostsFile="$TEST_KNOWN_HOSTS" -o UpdateHostKeys=no \
    -o ServerAliveInterval=15 -o ServerAliveCountMax=3 -o ExitOnForwardFailure=yes \
    -L 13000:127.0.0.1:3000 \
    -L 18000:127.0.0.1:8000 \
    -L 13001:127.0.0.1:3001 \
    "$TEST_SSH_HOST" &
  TUNNEL_PID=$!
  for _ in $(seq 1 20); do
    port_open 13000 && port_open 18000 && port_open 13001 && break
    sleep 0.5
  done
  port_open 13000 && port_open 18000 && port_open 13001 || {
    echo "tunnel did not come up; check AllowTcpForwarding on TEST" >&2
    exit 1
  }
fi

if [[ ! -d "$HERE/node_modules/playwright" ]]; then
  echo "installing the local Playwright dependency"
  bun install --cwd "$HERE"
fi

bun "$HERE/capture-service-screenshots.mjs" gitea "$OUT/06-service-gitea.png"
bun "$HERE/capture-service-screenshots.mjs" coolify "$OUT/07-service-coolify.png"
bun "$HERE/capture-service-screenshots.mjs" kuma "$OUT/08-service-uptime-kuma.png"

echo "screenshots written to $OUT"
