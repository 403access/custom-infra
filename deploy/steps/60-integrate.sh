#!/usr/bin/env bash
# Integration hook – kept as a thin wrapper so every phase can be run on its own.
[ -n "${BASH_VERSION:-}" ] || exec bash "$0" "$@"
source "$(dirname "${BASH_SOURCE[0]}")/../lib.sh"
ENV_NAME="${PLATFORM_ENV:-${1:-dev}}"
load_environment "$ENV_NAME"
BUN="$(ensure_bun)"
exec "$BUN" run "${ROOT_DIR}/src/cli/apply.ts" --env "$ENV_NAME" --yes
