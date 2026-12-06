#!/usr/bin/env bash
# Read-only security check for the current environment.
#
#   sudo bash deploy/ops/security-check.sh dev
#   sudo bash deploy/ops/security-check.sh prod --json
[ -n "${BASH_VERSION:-}" ] || exec bash "$0" "$@"
# shellcheck source=../lib.sh
source "$(dirname "${BASH_SOURCE[0]}")/../lib.sh"

ENV_NAME="${PLATFORM_ENV:-${1:-dev}}"
load_environment "$ENV_NAME"
BUN="$(ensure_bun)"
exec "$BUN" run "${ROOT_DIR}/src/cli/security-check.ts" --env "$ENV_NAME" "${@:2}"
