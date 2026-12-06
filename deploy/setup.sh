#!/usr/bin/env bash
# One command to converge one or both environments.
#
#   bash deploy/setup.sh --env dev       # local DEV stack + integrations + verification
#   bash deploy/setup.sh --env prod      # from DEV: deploy PROD over SSH
#   bash deploy/setup.sh --env all       # DEV locally, then PROD over SSH (the normal path)
#   bash deploy/setup.sh --env prod --remote   # internal: executed on PROD by the SSH caller
#
# Safety:
#   * PROD is never provisioned from PROD itself. Without --remote, a PROD-only host aborts.
#   * --env all requires the DEV configuration and a PROD SSH target.
#   * The command is idempotent; re-running converges instead of duplicating.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
MODE=""
REMOTE=0
DRY_RUN=0
SKIP_INTEGRATIONS=0
SKIP_VERIFY=0

red()   { printf '\033[31m%s\033[0m\n' "$*"; }
green() { printf '\033[32m%s\033[0m\n' "$*"; }
yellow(){ printf '\033[33m%s\033[0m\n' "$*"; }
step()  { printf '\n\033[1m== %s\033[0m\n' "$*"; }
die()   { red "ERROR: $*"; exit 1; }

usage() {
  sed -n '2,16p' "$0" | sed 's/^# \{0,1\}//'
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --env) MODE="${2:-}"; shift 2 ;;
    --env=*) MODE="${1#*=}"; shift ;;
    --remote) REMOTE=1; shift ;;
    --dry-run) DRY_RUN=1; shift ;;
    --skip-integrations) SKIP_INTEGRATIONS=1; shift ;;
    --skip-verify) SKIP_VERIFY=1; shift ;;
    -h|--help) usage; exit 0 ;;
    *) die "unknown argument '$1' (see --help)" ;;
  esac
done
[[ "$MODE" =~ ^(dev|prod|all)$ ]] || die "--env is required: dev, prod or all"
[[ $EUID -eq 0 ]] || die "run with sudo: sudo bash deploy/setup.sh --env ${MODE}"

# The TypeScript guard is the authoritative, unit-tested safety rule. If Bun is not installed yet,
# the equivalent bash checks below still protect the host.
guard_bun="$(command -v bun 2>/dev/null || true)"
[[ -n "$guard_bun" ]] || { [[ -x "${HOME}/.bun/bin/bun" ]] && guard_bun="${HOME}/.bun/bin/bun"; }
if [[ -n "$guard_bun" ]]; then
  guard_args=(--mode "$MODE" --root "$ROOT_DIR")
  (( REMOTE )) && guard_args+=(--remote)
  "$guard_bun" run "${ROOT_DIR}/src/cli/setup-guard.ts" "${guard_args[@]}" || exit 1
fi

has_dev_config() { [[ -f "${ROOT_DIR}/config/environments/dev.env" ]]; }
has_prod_config() { [[ -f "${ROOT_DIR}/config/environments/prod.env" ]]; }

run_cmd() {
  if (( DRY_RUN )); then
    printf '  [dry-run] %s\n' "$*"
  else
    "$@"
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
    # Progress must go to stderr: this function's stdout is captured as the bun path.
    step "Installing Bun" >&2
    run_cmd bash -c 'curl -fsSL https://bun.sh/install | bash' >&2
    export PATH="${HOME}/.bun/bin:${PATH}"
    bun="$(bun_bin)"
  fi
  [[ -n "$bun" ]] || die "Bun could not be installed"
  echo "$bun"
}

run_infra() { # env
  local env="$1"
  run_cmd bash "${ROOT_DIR}/deploy/steps/00-preflight.sh" "$env"
  run_cmd bash "${ROOT_DIR}/deploy/steps/10-networks.sh" "$env"
  run_cmd bash "${ROOT_DIR}/deploy/steps/20-coolify.sh" "$env"
  run_cmd bash "${ROOT_DIR}/deploy/steps/30-gitea.sh" "$env"
  run_cmd bash "${ROOT_DIR}/deploy/steps/40-uptime-kuma.sh" "$env"
  run_cmd bash "${ROOT_DIR}/deploy/steps/50-sentry.sh" "$env"
}

run_integrations() { # env bun
  local env="$1" bun="$2"
  if (( SKIP_INTEGRATIONS )); then
    yellow "integrations skipped (--skip-integrations)"
    return
  fi
  [[ -f "${ROOT_DIR}/src/cli/apply.ts" ]] || die "src/cli/apply.ts missing – repository incomplete"
  step "Integrations (${env})"
  run_cmd "$bun" run "${ROOT_DIR}/src/cli/apply.ts" --env "$env" --yes
}

run_verify() { # env bun
  local env="$1" bun="$2"
  if (( SKIP_VERIFY )); then
    yellow "verification skipped (--skip-verify)"
    return
  fi
  [[ -f "${ROOT_DIR}/src/cli/verify.ts" ]] || die "src/cli/verify.ts missing – repository incomplete"
  step "Verification (${env})"
  run_cmd "$bun" run "${ROOT_DIR}/src/cli/verify.ts" --env "$env"
}

run_local() { # env
  local env="$1" bun
  bun="$(ensure_bun)"
  step "Configuration (${env})"
  run_cmd "$bun" run "${ROOT_DIR}/src/cli/validate.ts" --env "$env"
  run_infra "$env"
  run_integrations "$env" "$bun"
  run_verify "$env" "$bun"
}

deploy_remote_prod() {
  [[ -f "${ROOT_DIR}/config/environments/dev.env" ]] ||
    die "PROD must be deployed from DEV, but config/environments/dev.env is missing"
  [[ -f "${ROOT_DIR}/config/environments/prod.env" ]] ||
    die "config/environments/prod.env is missing on DEV – copy the example and edit it"

  local bun ssh_host ssh_user ssh_port deploy_path
  bun="$(ensure_bun)"
  # Validate both files locally before touching PROD.
  run_cmd "$bun" run "${ROOT_DIR}/src/cli/validate.ts" --env all

  # shellcheck disable=SC1090
  set -a; source "${ROOT_DIR}/config/environments/dev.env"; set +a
  ssh_host="${PROD_SSH_HOST:?PROD_SSH_HOST is required on DEV}"
  ssh_user="${PROD_SSH_USER:-deploy}"
  ssh_port="${PROD_SSH_PORT:-22}"
  deploy_path="${PROD_DEPLOY_PATH:-/opt/platform}"

  step "Deploying PROD from DEV (${ssh_user}@${ssh_host}:${deploy_path})"
  local ssh_cmd=(ssh -p "$ssh_port" -o BatchMode=yes -o StrictHostKeyChecking=accept-new "${ssh_user}@${ssh_host}")
  local remote_cmd="mkdir -p '${deploy_path}' && tar -xzf - -C '${deploy_path}' && cd '${deploy_path}' && sudo PLATFORM_ENV=prod PLATFORM_REMOTE_ORIGIN=dev bash deploy/setup.sh --env prod --remote"
  local tar_cmd=(tar -C "$ROOT_DIR" -czf - --exclude=.git --exclude=node_modules --exclude=docs-site/node_modules --exclude=docs-site/build --exclude=docs-site/.docusaurus --exclude=.tmp --exclude=test-results --exclude=coverage --exclude=config/environments/dev.env .)

  if (( DRY_RUN )); then
    printf '  [dry-run] %s | %s\n' "${tar_cmd[*]}" "${ssh_cmd[*]}"
    printf '  [dry-run] remote: %s\n' "$remote_cmd"
    return
  fi
  "${tar_cmd[@]}" | "${ssh_cmd[@]}" "$remote_cmd"
  green "PROD deployment finished"
}

case "$MODE" in
  dev)
    run_local dev
    ;;
  prod)
    if (( REMOTE )); then
      [[ "${PLATFORM_REMOTE_ORIGIN:-}" == "dev" ]] ||
        die "remote PROD setup must be triggered by the DEV server (missing PLATFORM_REMOTE_ORIGIN=dev)"
      run_local prod
    elif has_dev_config; then
      deploy_remote_prod
    else
      die "PROD cannot provision itself. Run this command on the DEV server (config/environments/dev.env)."
    fi
    ;;
  all)
    has_dev_config || die "config/environments/dev.env is missing – --env all must run on DEV"
    run_local dev
    deploy_remote_prod
    ;;
esac

step "Done"
green "Environment(s): ${MODE}"
