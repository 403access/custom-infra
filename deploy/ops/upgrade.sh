#!/usr/bin/env bash
# Upgrade a pinned image with apply and recorded rollback data.
#
#   sudo bash deploy/ops/upgrade.sh gitea gitea/gitea:1.24.4
#   sudo bash deploy/ops/upgrade.sh sentry getsentry/sentry:24.12.1 --env prod
#
# On DEV this updates dev.env and runs setup locally. With --env prod (run on DEV) it updates
# prod.env and triggers the normal DEV->PROD deployment. Netcup server backups are managed by the
# administrator; request a fresh backup before a risky upgrade.
[ -n "${BASH_VERSION:-}" ] || exec bash "$0" "$@"
# shellcheck source=../lib.sh
source "$(dirname "${BASH_SOURCE[0]}")/../lib.sh"

SERVICE="${1:-}"
IMAGE="${2:-}"
ENV_NAME="dev"
if (( $# >= 2 )); then shift 2; else shift $#; fi
while [[ $# -gt 0 ]]; do
  case "$1" in
    --env) ENV_NAME="${2:-}"; shift 2 ;;
    *) die "unknown argument '$1'" ;;
  esac
done

[[ -n "$SERVICE" && -n "$IMAGE" ]] || die "usage: upgrade.sh <gitea|coolify|kuma|sentry> <image> [--env dev|prod]"
[[ "$ENV_NAME" =~ ^(dev|prod)$ ]] || die "--env must be dev or prod"
VARIABLE=""
case "$SERVICE" in
  gitea) VARIABLE=GITEA_IMAGE ;;
  coolify) VARIABLE=COOLIFY_IMAGE ;;
  kuma|uptime-kuma) VARIABLE=KUMA_IMAGE ;;
  sentry) VARIABLE=SENTRY_IMAGE ;;
  *) die "unknown service '${SERVICE}' – use gitea, coolify, kuma or sentry" ;;
esac

CONFIG_FILE="${ROOT_DIR}/config/environments/${ENV_NAME}.env"
[[ -f "$CONFIG_FILE" ]] || die "missing ${CONFIG_FILE}"
CURRENT="$(sed -n "s/^${VARIABLE}=//p" "$CONFIG_FILE" | tail -1)"
[[ -n "$CURRENT" ]] || die "${VARIABLE} not found in ${CONFIG_FILE}"
OWNER="$(stat -c '%u:%g' "$CONFIG_FILE")"

require_root
require_tools docker

step "Updating ${VARIABLE}"
yellow "previous: ${CURRENT}"
yellow "new:      ${IMAGE}"
sed -i "s|^${VARIABLE}=.*|${VARIABLE}=${IMAGE}|" "$CONFIG_FILE"
chown "$OWNER" "$CONFIG_FILE"
chmod 600 "$CONFIG_FILE"

mkdir -p "${ROOT_DIR}/.tmp"
STATE_FILE="${ROOT_DIR}/.tmp/${ENV_NAME}-${SERVICE}-previous-image"
printf '%s\n' "$CURRENT" >"$STATE_FILE"
chmod 600 "$STATE_FILE"

step "Applying ${ENV_NAME}"
bash "${ROOT_DIR}/deploy/setup.sh" --env "$ENV_NAME"

green "upgrade finished – rollback value stored in ${STATE_FILE}"
