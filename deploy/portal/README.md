# Fischer Portal in Coolify

This directory contains the artifacts for the Coolify-managed migration of the existing Fischer
Portal. The detailed run is in [`../../docs/setup-report-2026-12-06.md`](../../docs/setup-report-2026-12-06.md).

## Stack

One Coolify compose service (`Fischer Portal`) with two containers:

- `app`: `fischer-portal-app:latest`, built from this directory’s `Dockerfile`. It runs nginx,
  PHP 8.4‑FPM, the Node invoice service and both Java validators (`Mustang`, `KoSIT`) in one
  container, mirroring the old single-host layout and its `127.0.0.1` service assumptions.
- `db`: `mariadb:11.4`, seeded from the pre-migration `bestellportal` dump via
  `/docker-entrypoint-initdb.d`.

The host nginx terminates TLS and proxies the portal domain to `127.0.0.1:8088` using
`edge-portal.conf`. The old host PHP/worker/MariaDB units are disabled.

## Build context on the server

```text
/srv/fischer-portal-stack/
  app/
    current/     <- /srv/bestellportal/current (release snapshot)
    rechnung/    <- /opt/fischer-rechnung without node_modules
    pruefer/     <- /opt/fischer-pruefer (jars + app)
    Dockerfile, nginx.conf, php-fpm.conf, supervisord.conf
  runtime/config.php       (0600, DB password; never in git)
  db/                      (MariaDB data)
  db-init/                 (pre-migration dump, read by the MariaDB entrypoint)
  docker-compose.coolify.yml (generated with secrets)
  coolify-service.json     (service UUID, 0600)
```

The compose template (`docker-compose.yml`) keeps `${MARIADB_PASSWORD}` and
`${MARIADB_ROOT_PASSWORD}` placeholders. The real file on the server is generated with strong
passwords and is not committed.

## Update

Rebuild the app image and restart the Coolify service:

```bash
cd /srv/fischer-portal-stack
docker compose -f bundle/docker-compose.yml --env-file .env build app
# Coolify UI -> Fischer Portal -> Restart (or POST /api/v1/services/<uuid>/restart)
```

## Backups

`backup-portal.sh` is installed as `/usr/local/sbin/fischer-portal-backup` and runs daily via
`portal-backup.timer`. It dumps the MariaDB container and archives `/var/lib/bestellportal`, the
runtime config and the Coolify service directory under `/var/backups/portal/`.

## Notes

- The all-in-one app container is a pragmatic migration of the previous single-host deployment. It
  keeps the existing data directories and the invoice/validator services local to PHP.
- The Java heap limits are 384 MB (ZUGFeRD) and 192 MB (XRechnung), reduced from the original
  768/512 MB to fit the 3.8 GiB test host.
- Coolify deploys through key-only root SSH restricted to the Docker bridge networks; the public
  SSH user remains `fadmin`.
