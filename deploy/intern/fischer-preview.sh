#!/usr/bin/env bash
# intern-side preview coordinator.
#   fischer-preview <pr> <commit> deploy
#   fischer-preview <pr> - remove
# Streams the PR head source to PROD, which builds/pushes the preview image,
# starts the isolated stack, and maintains nginx/TLS.
#
# After a successful deploy it publishes the preview URL as one self-updating
# comment on the Gitea pull request. The comment id is cached under
# /var/lib/fischer-deploy so a force-push edits the existing comment instead of
# creating a new one; closing the PR rewrites it to "preview removed".
set -euo pipefail
source /etc/fischer-deploy.env
PR="${1:?pr}"; COMMIT="${2:-}"; ACTION="${3:?deploy|remove}"
[[ "$PR" =~ ^[0-9]+$ ]] || { echo "invalid pr" >&2; exit 2; }
[[ "$ACTION" =~ ^(deploy|remove)$ ]] || { echo "invalid action" >&2; exit 2; }
export GIT_TERMINAL_PROMPT=0
exec 9>/run/fischer-preview.lock
flock 9

PREVIEW_DOMAIN="${PREVIEW_DOMAIN:-servicetest.richard-fischer.de}"
PREVIEW_URL="https://pr-${PR}.${PREVIEW_DOMAIN}/"
GITEA_API="${GITEA_API:-http://127.0.0.1:3000/api/v1}"
MARKER='<!-- fischer-preview -->'
HISTORY_DIR=/var/lib/fischer-deploy

SSH_OPTS=(-i "$PROD_KEY" -o IdentitiesOnly=yes -o BatchMode=yes -o StrictHostKeyChecking=yes
          -o UserKnownHostsFile="$PROD_KNOWN_HOSTS" -o ConnectTimeout=20)

log_history() {
  mkdir -p "$HISTORY_DIR"
  printf '{"ts":"%s","target":"preview-%s","commit":"%s","build":"%s","coolify":"%s"}\n' \
    "$(date -Is)" "$PR" "$COMMIT" "$1" "$2" >> "$HISTORY_DIR/history.jsonl"
  tail -n 500 "$HISTORY_DIR/history.jsonl" > "$HISTORY_DIR/history.jsonl.tmp" 2>/dev/null \
    && mv "$HISTORY_DIR/history.jsonl.tmp" "$HISTORY_DIR/history.jsonl"
}

pr_comment_body() {
  if [ "$1" = "remove" ]; then
    printf '%s\n**Preview removed** - `pr-%s` is no longer available.\n' "$MARKER" "$PR"
  else
    printf '%s\n**Preview:** <%s>\n\nCommit `%s` - updated %s\n' \
      "$MARKER" "$PREVIEW_URL" "$COMMIT" "$(date -Is)"
  fi
}

# Post or update the single preview comment on the PR. Failures are non-fatal:
# the deploy itself already succeeded, so the caller only logs a warning.
publish_pr_comment() {
  local action="$1" body payload api id_file id resp
  if [ -z "${GITEA_TOKEN:-}" ] || [ -z "${GITEA_REPO:-}" ]; then
    echo "warn: GITEA_TOKEN/GITEA_REPO missing; skip PR comment" >&2
    return 1
  fi
  if ! command -v jq >/dev/null 2>&1; then
    echo "warn: jq missing; skip PR comment" >&2
    return 1
  fi

  body="$(pr_comment_body "$action")"
  payload="$(jq -n --arg b "$body" '{body:$b}')" || return 1
  api="${GITEA_API}/repos/${GITEA_REPO}/issues/${PR}/comments"
  id_file="${HISTORY_DIR}/preview-comment-pr-${PR}.id"

  if [ -s "$id_file" ]; then
    id="$(cat "$id_file")"
    if [ -n "$id" ] && curl -fsS -o /dev/null --max-time 15 -X PATCH \
        -H "Authorization: token ${GITEA_TOKEN}" \
        -H "Content-Type: application/json" \
        --data "$payload" "${api}/${id}"; then
      echo "== updated PR #$PR preview comment =="
      return 0
    fi
    rm -f "$id_file"
  fi

  resp="$(curl -fsS --max-time 15 -X POST \
      -H "Authorization: token ${GITEA_TOKEN}" \
      -H "Content-Type: application/json" \
      --data "$payload" "$api")" || return 1
  id="$(printf '%s\n' "$resp" | jq -r '.id // empty')" || return 1
  if [ -n "$id" ]; then
    printf '%s\n' "$id" > "$id_file"
    echo "== created PR #$PR preview comment =="
    return 0
  fi
  return 1
}

if [ "$ACTION" = "remove" ]; then
  echo "== remove preview pr-$PR =="
  if ssh "${SSH_OPTS[@]}" "${PROD_USER}@${PROD_HOST}" "sudo -n /usr/local/sbin/fischer-preview-remove $PR"; then
    log_history "remove" "ok"
    publish_pr_comment remove || echo "warn: could not update Gitea PR comment" >&2
  else
    log_history "remove" "fail"
    exit 1
  fi
  exit 0
fi

[[ "$COMMIT" =~ ^[0-9a-f]{7,40}$ ]] || { echo "invalid commit" >&2; exit 2; }
SRC="${SOURCE_DIR:-/srv/fischer-portal-src}"
TOKEN_URL="http://oauth2:${GITEA_TOKEN}@127.0.0.1:3000/${GITEA_REPO}.git"
if [ ! -d "$SRC/.git" ]; then
  mkdir -p "$(dirname "$SRC")"
  git clone --no-checkout "$TOKEN_URL" "$SRC"
fi
git -C "$SRC" remote set-url origin "$TOKEN_URL"
git -C "$SRC" fetch --depth 1 origin "$COMMIT" >/dev/null 2>&1 || git -C "$SRC" fetch origin >/dev/null 2>&1
git -C "$SRC" cat-file -e "$COMMIT^{commit}" || { echo "commit not found: $COMMIT" >&2; exit 1; }

echo "== deploy preview pr-$PR commit=$COMMIT =="
if git -C "$SRC" archive --format=tar.gz "$COMMIT" \
  | ssh "${SSH_OPTS[@]}" "${PROD_USER}@${PROD_HOST}" "sudo -n /usr/local/sbin/fischer-preview-deploy $PR $COMMIT"; then
  log_history "ok" "ok"
  publish_pr_comment deploy || echo "warn: could not update Gitea PR comment" >&2
else
  log_history "fail" "skipped"
  exit 1
fi
