# Fischer Portal in Coolify

The portal is now a **Git-backed Coolify application**, not a standalone compose service.

| Item | Value |
|---|---|
| Gitea repo | `Richard-Fischer/fischer-portal` (private, branch `main`) |
| Coolify app | `Fischer Portal (Git)` / `unybh02lltjm3wfy6eig3bh0` |
| Build pack | `dockercompose` (`docker-compose.yml` in the repo) |
| Image | `fischer-portal-app:latest` |
| Data | `/var/lib/bestellportal`, `/srv/fischer-portal-stack/db` |
| Edge | nginx → `127.0.0.1:8088` → app container |

The detailed run is in
[`../../docs/setup-report-2026-12-06.md`](../../docs/setup-report-2026-12-06.md).

## Files

- `Dockerfile`, `nginx.conf`, `php-fpm.conf`, `supervisord.conf`, `portal-entrypoint.sh`
  – all-in-one app image (nginx, PHP 8.4‑FPM, Node invoice service, Java validators)
- `docker-compose.git.yml` – the Git/Coolify compose. It is published to the Gitea repo as
  `docker-compose.yml`. `build: .`, app health check, MariaDB sidecar, persistent host paths.
- `docker-compose.yml` – the older host-specific compose used by the first migration and kept for
  rollback/manual testing; it mounts `runtime/config.php` and uses an absolute build context.
- `config.php.example` – legacy reference; the Git/Coolify app renders its config at startup.
- `backup-portal.sh` – DB + files + Coolify application state backup.

The real config and database password are **not** in Git. The app entrypoint renders
`/srv/bestellportal/config.php` from `DB_HOST`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` and `TESTSYSTEM`.
Coolify provides `MARIADB_PASSWORD` and `MARIADB_ROOT_PASSWORD`; the compose file references them.

## Flow

1. Commit and push to `main` in `Richard-Fischer/fischer-portal`.
2. Gitea sends the `push` webhook to Coolify.
3. Coolify clones the repo, builds `fischer-portal-app:latest`, starts app + MariaDB and waits for the
   container health check.
4. The nginx edge keeps proxying `servicetest.richard-fischer.de` to `127.0.0.1:8088`.

The flow was verified with three pushes (a marker file in the new container, a health-check change
and a bash-shebang change); Coolify reported `running:healthy` and the public site returned `200`.

## Gitea source requirements

- The provisioner stores a Gitea **personal access token**. Coolify's `isConnected()` requires a
  non-empty `refresh_token` and a future `expires_at`; `buildSourcePhp()` sets both as markers so the
  OAuth refresh endpoint is not called.
- Coolify's post-clone host validation needs the Docker-only name `gitea` resolvable on the host.
  `deploy/steps/00-preflight.sh` adds `127.0.0.1 gitea` to `/etc/hosts`.

All host-level changes are consolidated in
[`docs-site/docs/operations/host-changes.md`](../../docs-site/docs/operations/host-changes.md).

## Pull requests

Gitea sends `pull_request` events, but preview deployments are **disabled** for this stateful app
(fixed host port, shared database volume and shared document directories). PR previews require a
separate stateless preview application with its own port/domain, seeded database and routing.

## Backups

`backup-portal.sh` is installed as `/usr/local/sbin/fischer-portal-backup` and runs daily via
`portal-backup.timer`. It reads the application UUID from
`/srv/fischer-portal-stack/coolify-application.json`, finds the MariaDB container by compose labels,
and writes `db.sql.gz`, `files.tar.gz`, `service.tar.gz` and `SHA256SUMS` to
`/var/backups/portal/<timestamp>/`.

## Update

Push to Gitea. Coolify rebuilds automatically. For a manual run, use the Coolify UI or the
application deployment API; do not run `docker compose` against the Coolify-managed containers.
