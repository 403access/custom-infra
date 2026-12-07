#!/usr/bin/env bash
# Enable authenticated SMTP for the platform services only: Gitea, Uptime Kuma and Coolify.
#
#   sudo bash deploy/ops/configure-smtp.sh --env dev --user platform@example.com
#   sudo bash deploy/ops/configure-smtp.sh --env dev --user platform@example.com \
#        --host smtp.example.com --port 587 --tls starttls
#   sudo bash deploy/ops/configure-smtp.sh --env dev --user platform@example.com --password-stdin < secret
#
# The password is prompted for (hidden) by default. Never pass it as an argument: it would end up
# in the shell history and in the process list.
#
# This script deliberately installs no host-wide MTA and opens no SMTP port. It stores the
# credentials in config/environments/<env>.env (mode 0600) and hands them only to the three
# service configurations. Re-running it is idempotent.
[ -n "${BASH_VERSION:-}" ] || exec bash "$0" "$@"
# shellcheck source=../lib.sh
source "$(dirname "${BASH_SOURCE[0]}")/../lib.sh"

ENV_NAME="${PLATFORM_ENV:-dev}"
SERVICE="all"
USERNAME=""
PASSWORD=""
HOST=""
PORT=""
TLS=""
FROM=""
FROM_NAME=""
ALERT_TO=""
PASSWORD_STDIN=0
DRY_RUN=0
SEND_TEST=0
TLS_SET=0

usage() {
  sed -n '2,14p' "$0" | sed 's/^# \{0,1\}//'
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --env) ENV_NAME="${2:-}"; shift 2 ;;
    --env=*) ENV_NAME="${1#*=}"; shift ;;
    --service) SERVICE="${2:-}"; shift 2 ;;
    --service=*) SERVICE="${1#*=}"; shift ;;
    --user|--username) USERNAME="${2:-}"; shift 2 ;;
    --user=*|--username=*) USERNAME="${1#*=}"; shift ;;
    --host) HOST="${2:-}"; shift 2 ;;
    --host=*) HOST="${1#*=}"; shift ;;
    --port) PORT="${2:-}"; shift 2 ;;
    --port=*) PORT="${1#*=}"; shift ;;
    --tls) TLS="${2:-}"; TLS_SET=1; shift 2 ;;
    --tls=*) TLS="${1#*=}"; TLS_SET=1; shift ;;
    --from) FROM="${2:-}"; shift 2 ;;
    --from=*) FROM="${1#*=}"; shift ;;
    --from-name) FROM_NAME="${2:-}"; shift 2 ;;
    --from-name=*) FROM_NAME="${1#*=}"; shift ;;
    --alert-to) ALERT_TO="${2:-}"; shift 2 ;;
    --alert-to=*) ALERT_TO="${1#*=}"; shift ;;
    --password-stdin) PASSWORD_STDIN=1; shift ;;
    --test) SEND_TEST=1; shift ;;
    --dry-run) DRY_RUN=1; shift ;;
    -h|--help) usage; exit 0 ;;
    -*) die "unknown argument '$1' (see --help)" ;;
    *) [[ -z "$USERNAME" ]] || die "unexpected argument '$1'"; USERNAME="$1"; shift ;;
  esac
done

case "$ENV_NAME" in dev|prod) ;; *) die "--env must be dev or prod" ;; esac
case "$SERVICE" in all|gitea|kuma|coolify) ;; *) die "--service must be all, gitea, kuma or coolify" ;; esac

require_root
load_environment "$ENV_NAME"
require_tools docker curl jq

# Values from the file are reused when a flag is omitted. This makes a later password rotation
# a one-line change instead of re-entering host, port and recipients.
was_host="$SMTP_HOST"
was_port="$SMTP_PORT"
USERNAME="${USERNAME:-${SMTP_USER:-}}"

if [[ -z "$USERNAME" ]]; then
  if [[ -t 0 ]]; then
    read -r -p "SMTP username (mail address): " USERNAME
  else
    die "--user is required (e.g. --user platform@example.com)"
  fi
fi
[[ -n "$USERNAME" ]] || die "SMTP username must not be empty"

HOST="${HOST:-$was_host}"
if [[ -z "$HOST" ]]; then
  if [[ -t 0 ]]; then
    read -r -p "SMTP host (e.g. smtp.example.com): " HOST
  else
    die "--host is required when SMTP_HOST is not configured yet"
  fi
fi
[[ -n "$HOST" ]] || die "SMTP host must not be empty"

if [[ -z "$TLS" ]]; then
  if [[ -n "$was_host" ]]; then TLS="$SMTP_TLS"; else TLS="starttls"; fi
fi
case "$TLS" in none|starttls|tls) ;; *) die "--tls must be none, starttls or tls" ;; esac

if [[ -z "$PORT" ]]; then
  if [[ -n "$was_host" ]] && (( ! TLS_SET )); then
    PORT="$was_port"
  else
    case "$TLS" in
      tls) PORT=465 ;;
      none) PORT=25 ;;
      *) PORT=587 ;;
    esac
  fi
fi
if [[ ! "$PORT" =~ ^[0-9]+$ ]] || (( PORT < 1 || PORT > 65535 )); then
  die "--port must be a TCP port number"
fi

if [[ -z "$PASSWORD" ]]; then PASSWORD="${SMTP_PASSWORD:-}"; fi
if (( PASSWORD_STDIN )); then
  IFS= read -r PASSWORD || true
fi
if [[ -z "$PASSWORD" ]]; then
  if [[ -t 0 ]]; then
    read -r -s -p "SMTP password for ${USERNAME}: " PASSWORD
    printf '\n'
  else
    die "no password supplied – use --password-stdin or run interactively"
  fi
fi
[[ -n "$PASSWORD" ]] || die "SMTP password must not be empty"
case "$PASSWORD" in
  *$'\n'*|*$'\r'*) die "SMTP password must not contain newlines" ;;
esac

FROM="${FROM:-${SMTP_FROM:-$USERNAME}}"
FROM_NAME="${FROM_NAME:-${SMTP_FROM_NAME:-Platform}}"
ALERT_TO="${ALERT_TO:-${MAIL_ALERT_TO:-$USERNAME}}"
[[ -n "$FROM" ]] || FROM="$USERNAME"
[[ -n "$ALERT_TO" ]] || ALERT_TO="$USERNAME"

ignore_tls=false
if [[ "$TLS" == "none" || "${SMTP_TLS_VERIFY:-true}" != "true" ]]; then ignore_tls=true; fi

say_plan() {
  cat <<EOF
SMTP for ${ENVIRONMENT}
  service(s): ${SERVICE}
  host:       ${HOST}:${PORT} (${TLS})
  username:   ${USERNAME}
  from:       ${FROM_NAME} <${FROM}>
  alerts to:  ${ALERT_TO}
  password:   (set, not printed)
EOF
}

# Sends a single test message through the provider before any service is touched. The JSON
# payload (including the password) travels on stdin, never as a process argument.
send_test_mail() {
  local to payload
  to="${ALERT_TO%%,*}"
  to="${to// /}"
  require_tools python3
  payload="$(jq -nc \
    --arg host "$HOST" --argjson port "$PORT" --arg tls "$TLS" \
    --arg user "$USERNAME" --arg password "$PASSWORD" \
    --arg from "$FROM" --arg to "$to" \
    --argjson verify "$([[ "${SMTP_TLS_VERIFY:-true}" == "true" ]] && echo true || echo false)" \
    '{host:$host,port:$port,tls:$tls,user:$user,password:$password,from:$from,to:$to,verify:$verify}')"
  printf '%s' "$payload" | python3 -c '
import json, smtplib, ssl, sys
from email.message import EmailMessage

c = json.load(sys.stdin)
context = ssl.create_default_context()
if not c["verify"]:
    context.check_hostname = False
    context.verify_mode = ssl.CERT_NONE
try:
    if c["tls"] == "tls":
        server = smtplib.SMTP_SSL(c["host"], c["port"], timeout=20, context=context)
    else:
        server = smtplib.SMTP(c["host"], c["port"], timeout=20)
        server.ehlo()
        if c["tls"] == "starttls":
            server.starttls(context=context)
            server.ehlo()
    if c["user"]:
        server.login(c["user"], c["password"])
    message = EmailMessage()
    message["From"] = c["from"]
    message["To"] = c["to"]
    message["Subject"] = "SMTP test from the Fischer platform"
    message.set_content("If you can read this, the SMTP credentials and TLS settings work.")
    server.send_message(message)
    server.quit()
    print("test mail accepted by the SMTP server")
except Exception as error:
    print(f"SMTP test failed: {error}", file=sys.stderr)
    sys.exit(1)
'
}

shell_quote() {
  local value=${1//\'/\'\\\'\'}
  printf "'%s'" "$value"
}

set_env_value() { # file key value – keeps comments and other lines, forces mode 0600
  local file="$1" key="$2" value="$3" quoted tmp found=0 line
  quoted="$(shell_quote "$value")"
  tmp="$(mktemp "${file}.XXXXXX")"
  while IFS= read -r line || [[ -n "$line" ]]; do
    if [[ "$line" == "${key}="* ]]; then
      printf '%s=%s\n' "$key" "$quoted" >>"$tmp"
      found=1
    else
      printf '%s\n' "$line" >>"$tmp"
    fi
  done <"$file"
  (( found )) || printf '%s=%s\n' "$key" "$quoted" >>"$tmp"
  chmod 600 "$tmp"
  mv "$tmp" "$file"
}

apply_gitea() {
  if ! container_running gitea; then
    [[ "$SERVICE" == "gitea" ]] && die "the gitea container is not running"
    yellow "Gitea is not running – skipped"
    return 0
  fi
  step "Gitea mailer"
  PLATFORM_ENV="$ENV_NAME" bash "${ROOT_DIR}/deploy/steps/30-gitea.sh" "$ENV_NAME"
}

apply_kuma() {
  local payload
  if ! container_running uptime-kuma; then
    [[ "$SERVICE" == "kuma" ]] && die "the uptime-kuma container is not running"
    yellow "Uptime Kuma is not running – skipped"
    return 0
  fi
  step "Uptime Kuma SMTP notification"
  payload="$(jq -nc \
    --arg url "http://127.0.0.1:${KUMA_PORT}" \
    --arg user "$KUMA_ADMIN_USER" --arg password "$KUMA_ADMIN_PASSWORD" \
    --arg name "Mail (platform)" --arg host "$HOST" --argjson port "$PORT" \
    --arg tls "$TLS" --argjson ignoretls "$ignore_tls" \
    --arg smtpuser "$USERNAME" --arg smtppassword "$PASSWORD" \
    --arg from "$FROM" --arg fromname "$FROM_NAME" --arg to "$ALERT_TO" \
    '{
      url: $url, username: $user, password: $password, monitors: [],
      notification: {
        name: $name,
        type: "smtp",
        smtpHost: $host,
        smtpPort: $port,
        smtpSecure: ($tls == "tls"),
        smtpIgnoreTLSError: $ignoretls,
        smtpIgnoreSTARTTLS: ($tls == "none"),
        smtpUsername: $smtpuser,
        smtpPassword: $smtppassword,
        smtpFrom: ($fromname + " <" + $from + ">"),
        smtpTo: $to
      }
    }')"
  docker cp "${ROOT_DIR}/deploy/compose/uptime-kuma/kuma-setup.js" \
    "uptime-kuma:/tmp/kuma-setup.js" >/dev/null
  printf '%s' "$payload" | docker exec -i uptime-kuma node /tmp/kuma-setup.js
}

coolify_token() {
  local token="${COOLIFY_API_TOKEN:-}"
  if [[ -z "$token" && -f "${PLATFORM_STATE_DIR}/coolify-api-token.json" ]]; then
    token="$(jq -r '.token // empty' "${PLATFORM_STATE_DIR}/coolify-api-token.json")"
  fi
  printf '%s' "$token"
}

apply_coolify() {
  local token payload config http response
  if ! container_running coolify; then
    [[ "$SERVICE" == "coolify" ]] && die "the coolify container is not running"
    yellow "Coolify is not running – skipped"
    return 0
  fi
  token="$(coolify_token)"
  [[ -n "$token" ]] ||
    die "no Coolify API token found – run the platform apply once or set COOLIFY_API_TOKEN"

  step "Coolify instance e-mail settings"
  payload="$(jq -nc \
    --arg from "$FROM" --arg fromname "$FROM_NAME" --arg host "$HOST" \
    --argjson port "$PORT" --arg tls "$TLS" \
    --arg user "$USERNAME" --arg password "$PASSWORD" \
    '{
      smtp_enabled: true,
      resend_enabled: false,
      smtp_from_address: $from,
      smtp_from_name: $fromname,
      smtp_host: $host,
      smtp_port: $port,
      smtp_encryption: $tls,
      smtp_username: $user,
      smtp_password: $password
    }')"
  config="$(mktemp)"
  response="$(mktemp)"
  chmod 600 "$config" "$response"
  printf 'header = "Authorization: Bearer %s"\nheader = "Content-Type: application/json"\n' \
    "$token" >"$config"
  http="$(printf '%s' "$payload" | curl -sS --max-time 30 -K "$config" -o "$response" -w '%{http_code}' \
    -X PATCH --data-binary @- \
    "http://127.0.0.1:${COOLIFY_PORT}/api/v1/settings/email")" || {
    rm -f "$config" "$response"
    die "cannot reach the Coolify API at http://127.0.0.1:${COOLIFY_PORT}/api/v1"
  }
  if [[ "$http" != 2* ]]; then
    red "Coolify API returned HTTP ${http}"
    cat "$response" >&2
    rm -f "$config" "$response"
    die "Coolify e-mail settings were not updated"
  fi
  rm -f "$config" "$response"
  green "Coolify e-mail settings updated"
}

step "SMTP configuration (${ENVIRONMENT})"
say_plan

if (( SEND_TEST )); then
  step "Test SMTP connection"
  send_test_mail
  green "SMTP credentials work"
fi

if (( DRY_RUN )); then
  yellow "dry-run – nothing written, no service changed"
  exit 0
fi

# Fail before writing the environment if Coolify is running but cannot be configured. This keeps
# a partial run from looking successful.
if [[ "$SERVICE" == "all" || "$SERVICE" == "coolify" ]] && container_running coolify; then
  [[ -n "$(coolify_token)" ]] ||
    die "Coolify is running but no API token exists – run the platform apply once, then retry"
fi

backup="${ENV_FILE}.bak-$(date +%Y%m%d-%H%M%S)"
cp -p "$ENV_FILE" "$backup"
chmod 600 "$backup"
yellow "previous environment saved as ${backup}"

set_env_value "$ENV_FILE" SMTP_HOST "$HOST"
set_env_value "$ENV_FILE" SMTP_PORT "$PORT"
set_env_value "$ENV_FILE" SMTP_TLS "$TLS"
set_env_value "$ENV_FILE" SMTP_USER "$USERNAME"
set_env_value "$ENV_FILE" SMTP_PASSWORD "$PASSWORD"
set_env_value "$ENV_FILE" SMTP_FROM "$FROM"
set_env_value "$ENV_FILE" SMTP_FROM_NAME "$FROM_NAME"
set_env_value "$ENV_FILE" MAIL_ALERT_TO "$ALERT_TO"
chmod 600 "$ENV_FILE"
green "credentials written to ${ENV_FILE} (0600)"

if [[ "$SERVICE" == "all" || "$SERVICE" == "gitea" ]]; then apply_gitea; fi
if [[ "$SERVICE" == "all" || "$SERVICE" == "kuma" ]]; then apply_kuma; fi
if [[ "$SERVICE" == "all" || "$SERVICE" == "coolify" ]]; then apply_coolify; fi

step "Done"
green "SMTP is enabled for: ${SERVICE} (host ${HOST}:${PORT}, TLS ${TLS})"
cat <<EOF

Verify with one message per service:
  Gitea        Site Administration → Configuration → Mailer → Send test mail
  Uptime Kuma  Notifications → Mail (platform) → Test
  Coolify      Settings → Email → Send test

No system-wide MTA was installed and no SMTP port was opened.
EOF
