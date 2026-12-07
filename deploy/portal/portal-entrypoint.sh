#!/usr/bin/env bash
# Render the portal config from environment variables, then start supervisord.
# This keeps the database password out of the Git repository and makes the same image usable
# for dev/prod (TESTSYSTEM=true/false).
set -eu

DB_HOST="${DB_HOST:-db}"
DB_PORT="${DB_PORT:-3306}"
DB_NAME="${DB_NAME:-bestellportal}"
DB_USER="${DB_USER:-bestellportal}"
DB_PASSWORD="${DB_PASSWORD:-}"
TESTSYSTEM="${TESTSYSTEM:-true}"
COOKIE_SECURE="${COOKIE_SECURE:-true}"

if [ -z "$DB_PASSWORD" ]; then
  echo "portal-entrypoint: DB_PASSWORD is required" >&2
  exit 1
fi

if [ "$TESTSYSTEM" = "true" ]; then
  TESTSYSTEM_PHP=true
else
  TESTSYSTEM_PHP=false
fi

if [ "$COOKIE_SECURE" = "true" ]; then
  COOKIE_SECURE_PHP=true
else
  COOKIE_SECURE_PHP=false
fi

mkdir -p /var/lib/bestellportal/dokumente /var/lib/bestellportal/bilder \
  /var/lib/bestellportal/rechnungen /var/lib/bestellportal/sessions \
  /var/lib/bestellportal/status
chown 999:990 /var/lib/bestellportal/dokumente /var/lib/bestellportal/bilder \
  /var/lib/bestellportal/rechnungen /var/lib/bestellportal/sessions \
  /var/lib/bestellportal/status 2>/dev/null || true

cat > /srv/bestellportal/config.php <<PHP
<?php
return [
    'db_dsn'  => 'mysql:host=${DB_HOST};port=${DB_PORT};dbname=${DB_NAME};charset=utf8mb4',
    'db_user' => '${DB_USER}',
    'db_pass' => '${DB_PASSWORD}',
    'sender'  => 'Fischer-Gruppe',
    'session_idle' => 28800,
    'max_fail_ip'   => 20,
    'max_fail_user' => 8,
    'dok_dir'       => '/var/lib/bestellportal/dokumente',
    'bild_dir'      => '/var/lib/bestellportal/bilder',
    'rechnung_dir'  => '/var/lib/bestellportal/rechnungen',
    'status_dir'    => '/var/lib/bestellportal/status',
    'rechnung_dienst' => 'http://127.0.0.1:8090',
    'cookie_secure' => ${COOKIE_SECURE_PHP},
    'testsystem' => ${TESTSYSTEM_PHP},
];
PHP

chown 999:990 /srv/bestellportal/config.php
chmod 600 /srv/bestellportal/config.php

exec /usr/bin/supervisord -c /etc/supervisor/portal.conf
