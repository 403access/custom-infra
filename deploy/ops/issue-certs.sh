#!/usr/bin/env bash
# Issue TLS certificates for the nginx edge proxy once the DNS A records point at this server.
#
#   sudo bash deploy/ops/issue-certs.sh [env]
#
# Prerequisites:
#   * nginx is running and deploy/edge/nginx-platform.conf is installed as a site.
#   * coolify.<domain>, gitea.<domain> and uptime.<domain> resolve to SERVER_IP.
#
# The script refuses to run while a name resolves elsewhere, so a pending wildcard record cannot
# silently send traffic to the wrong host.
[ -n "${BASH_VERSION:-}" ] || exec bash "$0" "$@"
# shellcheck source=../lib.sh
source "$(dirname "${BASH_SOURCE[0]}")/../lib.sh"

ENV_NAME="${PLATFORM_ENV:-${1:-dev}}"
load_environment "$ENV_NAME"
require_root
require_tools certbot nginx getent

DOMAINS=(
  "coolify.${PUBLIC_DOMAIN}"
  "gitea.${PUBLIC_DOMAIN}"
  "uptime.${PUBLIC_DOMAIN}"
)

step "Checking DNS for ${DOMAINS[*]}"
for domain in "${DOMAINS[@]}"; do
  resolved="$(getent ahostsv4 "$domain" | awk 'NR == 1 { print $1 }')"
  [[ -n "$resolved" ]] || die "${domain} does not resolve – add an A record to ${SERVER_IP} first"
  [[ "$resolved" == "$SERVER_IP" ]] ||
    die "${domain} resolves to ${resolved}, expected ${SERVER_IP} – fix DNS first"
  green "  ${domain} -> ${resolved}"
done

args=()
for domain in "${DOMAINS[@]}"; do args+=(-d "$domain"); done

step "Requesting certificates"
certbot --nginx "${args[@]}" \
  --non-interactive --agree-tos --redirect --keep-until-expiring
systemctl reload nginx
green "TLS certificates installed; HTTP redirects to HTTPS"
