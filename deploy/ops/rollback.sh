#!/usr/bin/env bash
# Roll back the last image upgrade recorded by deploy/ops/upgrade.sh.
#
#   sudo bash deploy/ops/rollback.sh gitea
#   sudo bash deploy/ops/rollback.sh sentry --env prod
[ -n "${BASH_VERSION:-}" ] || exec bash "$0" "$@"
# shellcheck source=../lib.sh
source "$(dirname "${BASH_SOURCE[0]}")/../lib.sh"

SERVICE="${1:-}"
ENV_NAME="dev"
shift $(( $# > 0 ? 1 : 0 )) || true
while [[ $# -gt 0 ]]; do
  case "$1" in
    --env) ENV_NAME="${2:-}"; shift 2 ;;
    *) die "unknown argument '$1'" ;;
  esac
done
[[ -n "$SERVICE" ]] || die "usage: rollback.sh <gitea|coolify|kuma|sentry> [--env dev|prod]"
[[ "$ENV_NAME" =~ ^(dev|prod)$ ]] || die "--env must be dev or prod"

case "$SERVICE" in
  gitea) VARIABLE=GITEA_IMAGE ;;
  coolify) VARIABLE=COOLIFY_IMAGE ;;
  kuma|uptime-kuma) VARIABLE=KUMA_IMAGE ;;
  sentry) VARIABLE=SENTRY_IMAGE ;;
  *) die "unknown service '${SERVICE}'" ;;
esac

STATE_FILE="${ROOT_DIR}/.tmp/${ENV_NAME}-${SERVICE}-previous-image"
[[ -f "$STATE_FILE" ]] || die "no rollback value for ${SERVICE}/${ENV_NAME} – run upgrade.sh first"
PREVIOUS="$(cat "$STATE_FILE")"
CONFIG_FILE="${ROOT_DIR}/config/environments/${ENV_NAME}.env"
OWNER="$(stat -c '%u:%g' "$CONFIG_FILE")"

require_root
step "Rolling back ${SERVICE} to ${PREVIOUS}"
if [[ "$ENV_NAME" == "dev" ]]; then
  bash "${ROOT_DIR}/deploy/ops/backup.sh"
else
  # shellcheck disable=SC1090
  set -a; source "${ROOT_DIR}/config/environments/dev.env"; set +a
  ssh -p "${PROD_SSH_PORT:-22}" -o BatchMode=yes "${PROD_SSH_USER:-deploy}@${PROD_SSH_HOST:?PROD_SSH_HOST missing}" \
    "sudo PLATFORM_ENV=prod bash '${PROD_DEPLOY_PATH:-/opt/platform}/deploy/ops/backup.sh'"
fi

sed -i "s|^${VARIABLE}=.*|${VARIABLE}=${PREVIOUS}|" "$CONFIG_FILE"
chown "$OWNER" "$CONFIG_FILE"
chmod 600 "$CONFIG_FILE"
bash "${ROOT_DIR}/deploy/setup.sh" --env "$ENV_NAME"
green "rollback finished"
