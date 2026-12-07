#!/usr/bin/env bash
# Verify one running PR preview on the TEST host.
#
# Usage (on the TEST server):
#   sudo bash deploy/ops/check-preview.sh <PR-ID>
#
# Checks HTTPS, the per-preview certificate, both containers, the nginx port
# map entry and the login page. Exit code 0 means the preview is usable.
set -euo pipefail

PR="${1:-}"
if [[ ! "$PR" =~ ^[0-9]+$ ]]; then
  echo "usage: check-preview.sh <PR-ID>" >&2
  exit 2
fi

DOMAIN="${PREVIEW_DOMAIN:-servicetest.richard-fischer.de}"
HOST="pr-${PR}.${DOMAIN}"
URL="https://${HOST}/"
MAP="${PREVIEW_MAP:-/etc/nginx/conf.d/portal-preview-ports.map}"
failed=0

pass() { printf 'OK   %s\n' "$*"; }
fail() { printf 'FAIL %s\n' "$*" >&2; failed=1; }

code="$(curl -sS -o /dev/null -m 20 -w '%{http_code}' "$URL" || true)"
if [[ "$code" == "200" ]]; then
  pass "HTTPS $code $URL"
else
  fail "HTTPS $code $URL"
fi

cert="$(timeout 20 openssl s_client -4 -servername "$HOST" -connect "${HOST}:443" </dev/null 2>/dev/null \
  | openssl x509 -noout -subject -ext subjectAltName 2>/dev/null || true)"
if grep -q "DNS:${HOST}" <<<"$cert"; then
  pass "certificate covers $HOST"
else
  fail "certificate does not cover $HOST"
fi

containers="$(docker ps --filter "label=coolify.pullRequestId=${PR}" --format '{{.Names}}\t{{.Status}}' || true)"
if [[ "$(grep -c . <<<"$containers" || true)" -ge 2 ]] && grep -q '(healthy)' <<<"$containers"; then
  pass "containers healthy"
  sed 's/^/     /' <<<"$containers"
else
  fail "expected healthy app and db containers"
  sed 's/^/     /' <<<"$containers" >&2
fi

port="$(awk -v host="$HOST" '$1 == host { print $2 }' "$MAP" 2>/dev/null || true)"
if [[ -n "$port" ]]; then
  pass "nginx map $HOST -> $port"
else
  fail "no nginx map entry for $HOST"
fi

title="$(curl -sS -m 20 "$URL" | sed -n 's:.*<title>\(.*\)</title>.*:\1:p' | head -1 || true)"
if [[ -n "$title" ]]; then
  pass "login page: $title"
else
  fail "login page has no title"
fi

exit "$failed"
