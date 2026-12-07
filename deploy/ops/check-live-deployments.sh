#!/usr/bin/env bash
# Verify that both long-lived branches are deployed and publicly reachable.
# TEST tracks develop; PROD tracks main.
set -euo pipefail

CHECKS=(
  "TEST|develop|https://servicetest.richard-fischer.de/"
  "PROD|main|https://service.richard-fischer.de/"
)

failed=0
for check in "${CHECKS[@]}"; do
  IFS='|' read -r environment branch url <<<"$check"
  code="$(curl -sS -o /dev/null -m 20 -w '%{http_code}' "$url" || true)"
  if [[ "$code" == "200" ]]; then
    printf 'OK   %-4s %-7s %s\n' "$environment" "$branch" "$url"
  else
    printf 'FAIL %-4s %-7s %s -> %s\n' "$environment" "$branch" "$url" "${code:-error}" >&2
    failed=1
  fi
done

exit "$failed"
