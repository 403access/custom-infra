#!/usr/bin/env bash
# Step 10 – creates the shared Docker networks. Coolify also creates 'coolify'; creating it first
# makes the network attachable and keeps Gitea reachable during a Coolify update.
[ -n "${BASH_VERSION:-}" ] || exec bash "$0" "$@"
# shellcheck source=../lib.sh
source "$(dirname "${BASH_SOURCE[0]}")/../lib.sh"

ENV_NAME="${PLATFORM_ENV:-${1:-dev}}"
load_environment "$ENV_NAME"
require_root
require_tools docker
step "Docker networks (${ENVIRONMENT})"

ensure_network platform
ensure_network coolify
green "networks 'platform' and 'coolify' exist"
