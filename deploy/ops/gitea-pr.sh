#!/usr/bin/env bash
# Minimal Gitea API helper for the intern platform.
# Opens an SSH tunnel to intern:22 and talks to Gitea's local API.
#
#   ./gitea-pr.sh version
#   ./gitea-pr.sh whoami
#   ./gitea-pr.sh repos
#   ./gitea-pr.sh pr-list   Richard-Fischer/fischer-portal
#   ./gitea-pr.sh pr-create Richard-Fischer/fischer-portal feature/x develop "Title" "Body"
#   ./gitea-pr.sh tunnel-stop
#
# Environment:
#   INTERN_HOST        default devuser@intern.richard-fischer.de
#   INTERN_KEY         default ~/.ssh/intern_ed25519
#   INTERN_KNOWN_HOSTS default ~/.ssh/intern_known_hosts
#   GITEA_API          default http://127.0.0.1:13000/api/v1
#   GITEA_LOCAL_PORT   default 13000
#   GITEA_TOKEN_FILE   default ~/.config/gitea/intern-token
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
INTERN_HOST="${INTERN_HOST:-devuser@intern.richard-fischer.de}"
INTERN_KEY="${INTERN_KEY:-$HOME/.ssh/intern_ed25519}"
LOCAL_PORT="${GITEA_LOCAL_PORT:-13000}"
API="${GITEA_API:-http://127.0.0.1:$LOCAL_PORT/api/v1}"
TOKEN_FILE="${GITEA_TOKEN_FILE:-$HOME/.config/gitea/intern-token}"
KNOWN_HOSTS="${INTERN_KNOWN_HOSTS:-$HOME/.ssh/intern_known_hosts}"

ensure_tunnel() {
  if nc -z 127.0.0.1 "$LOCAL_PORT" 2>/dev/null; then return 0; fi
  ssh -f -N -i "$INTERN_KEY" -o IdentitiesOnly=yes -o BatchMode=yes \
      -o StrictHostKeyChecking=accept-new -o UserKnownHostsFile="$KNOWN_HOSTS" \
      -L "127.0.0.1:$LOCAL_PORT:127.0.0.1:3000" "$INTERN_HOST"
  for _ in $(seq 1 30); do
    nc -z 127.0.0.1 "$LOCAL_PORT" 2>/dev/null && return 0
    sleep 0.5
  done
  echo "ERROR: SSH tunnel to $INTERN_HOST did not come up on local port $LOCAL_PORT" >&2
  return 1
}

token_header() {
  [ -f "$TOKEN_FILE" ] || { echo "ERROR: missing token file $TOKEN_FILE" >&2; exit 1; }
  printf 'Authorization: token %s' "$(tr -d '\n' < "$TOKEN_FILE")"
}

cmd="${1:-}"
[ $# -gt 0 ] && shift || true

case "$cmd" in
  version)
    ensure_tunnel
    curl -fsS -H "$(token_header)" "$API/version"; echo ;;
  whoami)
    ensure_tunnel
    curl -fsS -H "$(token_header)" "$API/user" | jq '{login, full_name, email, is_admin}';;
  repos)
    ensure_tunnel
    curl -fsS -H "$(token_header)" "$API/user/repos?limit=50" \
      | jq -r '.[] | "\(.full_name)\tpush=\(.permissions.push)"';;
  pr-list)
    repo="${1:?usage: $0 pr-list <owner/repo>}"
    ensure_tunnel
    curl -fsS -H "$(token_header)" "$API/repos/$repo/pulls?state=open" \
      | jq -r '.[] | "#\(.number)  \(.head.ref) -> \(.base.ref)  \(.title)"';;
  pr-create)
    repo="${1:?usage: $0 pr-create <owner/repo> <head> <base> <title> [body]}"
    head="${2:?head branch required}"
    base="${3:?base branch required}"
    title="${4:?title required}"
    body="${5:-}"
    ensure_tunnel
    jq -n --arg t "$title" --arg h "$head" --arg b "$base" --arg d "$body" \
      '{title:$t, head:$h, base:$b, body:$d}' \
      | curl -sS -X POST -H "$(token_header)" -H 'Content-Type: application/json' -d @- \
          "$API/repos/$repo/pulls" \
      | jq 'if .number then {number, title, state, html_url, head: .head.ref, base: .base.ref} else . end';;
  tunnel-stop)
    pid="$(lsof -ti tcp:"$LOCAL_PORT" 2>/dev/null || true)"
    if [ -n "$pid" ]; then kill $pid 2>/dev/null || true; fi
    echo "tunnel on $LOCAL_PORT stopped";;
  *)
    cat >&2 <<EOF
usage: $0 <command>

  version
  whoami
  repos
  pr-list   <owner/repo>
  pr-create <owner/repo> <head> <base> <title> [body]
  tunnel-stop
EOF
    exit 2;;
esac
