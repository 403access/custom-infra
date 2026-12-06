#!/usr/bin/env bash
# Verification hook – read-only; safe at any time.
[ -n "${BASH_VERSION:-}" ] || exec bash "$0" "$@"
source "$(dirname "${BASH_SOURCE[0]}")/../lib.sh"
ENV_NAME="${PLATFORM_ENV:-${1:-dev}}"
load_environment "$ENV_NAME"
BUN="$(ensure_bun)"
exec "$BUN" run "${ROOT_DIR}/src/cli/verify.ts" --env "$ENV_NAME"
