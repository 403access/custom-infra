#!/usr/bin/env bash
# Minimal, explicit hardening. File permissions are applied by default; SSH and firewall changes
# are opt-in so this script can never lock you out of a server by surprise.
#
#   sudo bash deploy/ops/harden.sh              # file permissions + report
#   sudo bash deploy/ops/harden.sh --ssh        # additionally disable SSH password login
#   sudo bash deploy/ops/harden.sh --firewall   # print firewall commands (no changes)
[ -n "${BASH_VERSION:-}" ] || exec bash "$0" "$@"
# shellcheck source=../lib.sh
source "$(dirname "${BASH_SOURCE[0]}")/../lib.sh"

ENV_NAME="${PLATFORM_ENV:-dev}"
load_environment "$ENV_NAME"
require_root
step "Hardening (${ENVIRONMENT})"

DO_SSH=0
DO_FIREWALL=0
for arg in "$@"; do
  case "$arg" in
    --ssh) DO_SSH=1 ;;
    --firewall) DO_FIREWALL=1 ;;
    *) die "unknown argument '$arg'" ;;
  esac
done

chmod 700 "$DATA_DIR" 2>/dev/null || true
chmod 700 "$PLATFORM_STATE_DIR" 2>/dev/null || true
find "$PLATFORM_STATE_DIR" -type f -exec chmod 600 {} + 2>/dev/null || true
chmod 700 "${ROOT_DIR}/config/environments" 2>/dev/null || true
find "${ROOT_DIR}/config/environments" -name '*.env' -exec chmod 600 {} + 2>/dev/null || true
green "environment and state files are owner-only"

if (( DO_SSH )); then
  step "SSH hardening"
  target=/etc/ssh/sshd_config.d/99-platform.conf
  cat >"$target" <<'EOF'
# Managed by the platform setup. Password logins are disabled; keys only.
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitRootLogin prohibit-password
EOF
  if command -v sshd >/dev/null 2>&1 && sshd -t; then
    systemctl reload ssh 2>/dev/null || systemctl reload sshd 2>/dev/null || true
    green "SSH reloaded – password login disabled"
  else
    yellow "sshd config test failed – inspect ${target} before reloading"
  fi
else
  yellow "SSH hardening skipped (use --ssh after verifying key-based login)"
fi

if (( DO_FIREWALL )); then
  cat <<EOF
Recommended firewall rules (apply with your provider/UFW):
  allow 22/tcp     from admin networks only
  allow 80/tcp,443/tcp
  deny  3000,3001,8000,9000,2222 from the internet
  deny  everything else inbound
EOF
fi

exec "$(ensure_bun)" run "${ROOT_DIR}/src/cli/security-check.ts" --env "$ENV_NAME" || true
