# Setup report – Fischer platform (TEST)

> **Update 2026-12-07:** The canonical Gitea repository is now
> `Richard-Fischer/fischer-portal`; the former `platform-admin/fischer-portal` is archived.
>
> **Update 2026-12-08:** Backups were handed over to the Netcup administrator. The project no longer
> ships backup/restore scripts, timers or `BACKUP_*` settings; the backup sections below describe the
> state before that handover. Current process:
> [`docs-site/docs/operations/backup.md`](../docs-site/docs/operations/backup.md).

Date: 2026-12-06, ~22:45–23:55 CET
Scope: deploy the `custom-infra` stack to the **test** server only, then migrate the existing Fischer
Portal into Coolify on that server.
Production (`service.richard-fischer.de`) was **not** modified; it was only inspected read-only during
reconnaissance.

The private key in `credentials/` was never read or printed. It was only passed to `ssh -i` by path.

## 1. Decisions taken

| Topic | Decision |
|---|---|
| Target | Test server `servicetest` / 62.83.133.82 / Debian 13 |
| Production | Untouched. A later, explicitly approved run will follow the same procedure. |
| Sentry | **Disabled.** Self-hosted Sentry needs ~8–16 GiB RAM; the test host has 3.8 GiB. |
| Portal | Stopped, backed up, then **migrated into Coolify** as a compose service (see section 9). |
| Edge proxy | Nginx (already installed) fronts the services. Coolify 4.5.2 no longer ships a proxy container. |
| DNS | Real hostnames are configured; the wildcard `*.servicetest` record still has to be added by the domain owner. |

## 2. Read-only reconnaissance (before any change)

| | TEST `servicetest` | PROD `service` |
|---|---|---|
| OS / CPU / RAM / free disk | Debian 13 / 2 vCPU / 3.8 GiB / 55 GiB | Debian 13 / 4 vCPU / 7.8 GiB / 116 GiB |
| Docker | not installed | not installed |
| 80/443 | nginx serving the Fischer portal | nginx serving the Fischer portal |
| Other services | php8.4-fpm, mariadb, fischer-* | same, plus `/etc/fischer-produktiv` |
| Firewall | ufw active + fail2ban | ufw active + fail2ban |
| `*.richard-fischer.de` | wildcard resolves to 202.61.233.63, **not** to this host | same |

This is why the original `setup.sh --env all` could not be run literally: Coolify’s installer expects
to own 80/443, both hosts lack Docker, and Sentry does not fit in RAM.

## 3. Backups taken before any change

Location on the test server:

```text
/root/fischer-pre-infra-20261206-224925/   (mode 0700, root:root)
  bestellportal.sql.gz   26K   MariaDB dump (single transaction, routines, triggers, events)
  host-config.tar.gz     88M   /srv/bestellportal, /var/lib/bestellportal, /etc/nginx,
                               /etc/php/8.4, /etc/mysql, /etc/systemd/system, /etc/cron.d,
                               /etc/letsencrypt
  inventory.txt         1.9K   running units and listening sockets at backup time
  SHA256SUMS                   verified with `sha256sum -c`
```

The backup was verified (`gzip -t`, `tar -tzf`, checksums) before the portal was stopped.

Post-setup platform backups (the project’s own format) are in
`/var/backups/platform/servicetest-*` (about 8.9 MB each, retention `BACKUP_KEEP=7`).
A daily timer was installed (see section 7).

## 4. Repository changes

The following changes make the stack work on a fresh, small host and allow Sentry to be omitted:

| Area | Change |
|---|---|
| `SENTRY_ENABLED` | New flag (default `true`). Validation, desired state, plan, apply, verify, shell bootstrap, docs and examples respect it. |
| `deploy/steps/00-preflight.sh` | Installs Docker Engine + Compose plugin when missing. Previously step 10 failed on a host without Docker. |
| `deploy/setup.sh`, `deploy/lib.sh` | `ensure_bun` no longer mixes progress output into the captured Bun path (broke first installs). |
| `deploy/compose/uptime-kuma/kuma-setup.js` | Header comments changed from `#` to `//` (the file is JavaScript). |
| `src/clients/coolify.ts` | API token is created with the root user’s `team_id` (Coolify 4.5.2 requires a non-null value). |
| `src/config/urls.ts` | Gitea→Coolify webhook uses `http://coolify:8080/...` (container network) instead of `SERVER_IP:8000` (firewalled). |
| `src/clients/gitea.ts` | Existing webhooks are matched by name as well as URL, so a changed URL updates instead of duplicating. |
| `deploy/edge/nginx-platform.conf` | Exact nginx edge configuration installed on the test server (Coolify/Gitea/Kuma). |
| `deploy/ops/issue-certs.sh` | Issues TLS certificates once the wildcard DNS record points to the server. Refuses to run on wrong DNS. |
| `deploy/systemd/platform-backup.*` | Daily backup timer/service (02:30, persistent, randomised delay). |
| tests/docs | Unit tests for disabled Sentry, updated webhook expectations, configuration docs. |

Quality gate before deployment: `bun run typecheck` clean, `bun test` **114 passed / 0 failed**.

## 5. Deployment steps performed

1. Read-only recon of both servers (one connection each).
2. Created `config/environments/dev.env` and `prod.env` on the local machine, mode `0600`,
   with freshly generated passwords. Both are git-ignored; `prod.env` was **not** copied to the test server.
3. Backed up the test server (section 3).
4. Transferred the repository to `/opt/platform` (no `prod.env`, no node_modules).
5. Ran preflight, which installed Docker 29.10.1 and missing base tools.
6. Stopped the live portal: `php8.4-fpm`, `fischer-rechnung`, `fischer-pruefer-zugferd`,
   `fischer-pruefer-xrechnung`. MariaDB was left running (127.0.0.1 only) for later data migration.
7. Ran `bash deploy/setup.sh --env dev` as root. After fixing the four bugs listed in section 4,
   the run converged:
   - Coolify 4.5.2 (Postgres 15, Redis 7)
   - Gitea 1.24
   - Uptime Kuma 2
   - Sentry intentionally skipped
8. Applied integrations: Coolify project, Gitea OAuth app, Gitea source, webhooks, smoke repo,
   Kuma monitors.
9. Ran verification: **6/6 checks passed**.
10. Installed the nginx edge proxy on 80/443 and removed a stale Gitea webhook.
11. Took a post-setup backup and installed the daily backup timer.

Successful setup log on the server:
`/root/platform-setup-20261206-225441.log`

## 6. Current state

### Containers

```text
coolify          coollabsio/coolify:4.5.2
coolify-db       postgres:15-alpine
coolify-redis    redis:7-alpine
gitea            gitea/gitea:1.24
uptime-kuma      louislam/uptime-kuma:2
app-uny...       fischer-portal-app:latest     (Coolify Git app: Fischer Portal (Git))
db-uny...        mariadb:11.4                  (Coolify Git app: Fischer Portal (Git))
```

The earlier Coolify **compose service** (`app-khn9...` / `db-khn9...`) is stopped and kept as a
rollback path; the running portal is the Git-backed application described in section 9.

### Verification (idempotent re-run)

```text
OK gitea-health        Gitea answers /api/healthz
OK coolify-health      Coolify answers /api/health
OK kuma-health         Uptime Kuma answers /
OK gitea-oauth-app     OAuth app 'coolify' exists
OK gitea-webhook       Webhook to http://coolify:8080/webhooks/source/gitea/events exists
OK coolify-source-state
6/6 passed, 0 failed, 0 warning(s)
```

A second `apply` produced **0 changes**; Kuma already contained the monitors `Gitea`, `Coolify` and
`Coolify realtime`. No Sentry monitors were created.

### Resource usage

- RAM: ~2.0 GiB used, ~1.8 GiB available (includes the portal + its MariaDB).
- Disk: ~10 GiB used of 62 GiB.
- `nginx` active as edge proxy; the old host MariaDB, PHP and worker units are disabled.

### Access

| Service | URL | Local port |
|---|---|---|
| Fischer Portal | **`https://servicetest.richard-fischer.de`** | 127.0.0.1:8088 (Coolify app) |
| Coolify | `https://coolify.servicetest.richard-fischer.de` (after DNS/TLS) | 127.0.0.1:8000 |
| Gitea | `https://gitea.servicetest.richard-fischer.de` (after DNS/TLS) | 127.0.0.1:3000 |
| Uptime Kuma | `https://uptime.servicetest.richard-fischer.de` (after DNS/TLS) | 127.0.0.1:3001 |
| Gitea SSH | `ssh://git@servicetest.richard-fischer.de:2222` | 0.0.0.0:2222 |

The portal domain already has a valid certificate and now serves the login page through the
Coolify-managed container (`200`, HTTP→HTTPS redirect, assets working).

Admin accounts: Gitea `platform-admin`, Coolify `admin`, Kuma `admin`.
Passwords are not in this report. They live in:

```text
/opt/platform/config/environments/dev.env        (mode 0600, root)
/data/coolify/source/.env                        (mode 0600; contains APP_KEY)
/data/.platform/                                 (mode 0700; OAuth/webhook/API secrets)
```

Back up the Coolify `.env` and `/data/.platform` outside the server.

## 7. DNS and TLS (action required)

The portal domain (`servicetest.richard-fischer.de`) is unchanged, already has a certificate and now
serves the Coolify-managed app. The **platform subdomains** are covered by one wildcard record:

```text
*.servicetest.richard-fischer.de   A   62.83.133.82
```

Individual A records for `coolify`, `gitea` and `uptime` are not used.

Then issue the certificates:

```bash
ssh fadmin@62.83.133.82
sudo bash /opt/platform/deploy/ops/issue-certs.sh dev
```

The script checks that each name resolves to `62.83.133.82` before calling certbot, installs the
certificates into the existing nginx server blocks and enables the HTTP→HTTPS redirect.

### What happens when the DNS records are added

- **HTTP works immediately.** The nginx vhosts are already installed; no `setup.sh`, `apply` or
  container restart is needed.
- **HTTPS needs `issue-certs.sh`.** The 443 default rejects unknown SNI until the certificates
  exist. The script checks all three names first; the wildcard `*.servicetest` record covers them,
  so no individual A records are needed.
- **No configuration change is required for the exact names above.** `GITEA_ROOT_URL`, the Gitea
  OAuth redirect, the nginx `server_name` values and Coolify’s request-host handling already use
  these names.
- **Different names** require changing `PUBLIC_DOMAIN`, the nginx `server_name` entries and
  re-applying/restarting the integrations.
- Internal paths (Gitea→Coolify webhook on `http://coolify:8080`, monitoring on `127.0.0.1`) remain
  independent of public DNS. The portal on the root domain is independent of these subdomains.
- Full operator notes:
  [`docs-site/docs/operations/dns-tls.md`](../docs-site/docs/operations/dns-tls.md).

## 8. Security posture

External port scan after the change (from the developer machine):

| Port | Result | Purpose |
|---|---|---|
| 22 | open, rate-limited | host SSH; `fadmin` from anywhere, root key-only from Docker bridges |
| 80/443 | open | nginx edge proxy |
| 2222 | open | Gitea SSH (key only) |
| 3000/3001/8000 | filtered | Gitea HTTP / Kuma / Coolify UI (nginx-only) |
| 6001/6002/3306 | filtered | Coolify realtime / databases |

`ufw` and `fail2ban` are active. The project’s `security-check.sh` reports no errors; the remaining
warnings are the intentionally open 2222 and the loopback-published admin ports.
The internal Coolify webhook was moved to the Docker network, so Coolify’s admin port does not need
to be reachable from Gitea.

Coolify-specific access changes made during the portal migration:

- The Coolify API is enabled (`instance_settings.is_api_enabled = true`) so the service could be
  created through `/api/v1/services`. The token lives under `/data/.platform/`.
- Coolify deploys through SSH to the host. The localhost server row uses `root@172.19.0.1`.
  Root SSH is enabled **only for the Docker bridge ranges** (172.18/19/20.0.0/16) via a `Match`
  block and remains `prohibit-password`; public root login is still disabled.
- `fail2ban` ignores those Docker ranges (`/etc/fail2ban/jail.d/00-docker-ignore.local`), and UFW
  allows port 22 from them, to avoid locking Coolify out during retries.
- The old host MariaDB, PHP‑FPM and `fischer-*` units are disabled. The portal now uses its own
  MariaDB container.
- During migration diagnostics the old host `config.php` database password was briefly visible in
  the session output. The migrated stack uses a **newly generated** database password, and the old
  host MariaDB is stopped. Rotate the old credential before ever re-enabling that database.

Deviations to be aware of:

- Gitea and Uptime Kuma are now reachable through nginx subdomains, whereas the original security
  doc suggested VPN/tunnel only. Gitea has registration disabled and requires sign-in. Uptime Kuma
  has a single admin login; restrict it at the firewall if it should not be public.
- The human login user is `fadmin` with passwordless sudo. Coolify itself uses key-only root SSH
  restricted to the Docker bridges.
- Coolify 4.5.2 does not install `coolify-proxy`; nginx owns 80/443. If Coolify’s proxy is installed
  later, stop/disable nginx first to avoid a port conflict.

## 9. Fischer Portal migration into Coolify

Before this step the old site was **not** reachable: `https://servicetest.richard-fischer.de/`
returned **502** and Coolify had **0 applications**. The portal has now been migrated.

### What runs now

- **Gitea repository `platform-admin/fischer-portal`** – private, branch `main`, contains the
  migrated release snapshot (v1.31.0), the Node invoice service, the Java validators and the
  Dockerfile/compose files. The Git repository is ~64 MB (includes the 73 MB validator library).
- **Coolify application `Fischer Portal (Git)`** – UUID `unybh02lltjm3wfy6eig3bh0`, project
  `Platform`, environment `production`, source `Gitea (platform)`, repository ID `2`, branch `main`,
  build pack `dockercompose`, auto-deploy enabled. Coolify reports `running:healthy`.
- `app-uny...` – image `fischer-portal-app:latest`: nginx, PHP 8.4‑FPM, the Node invoice service and
  both Java validators (Mustang 2.26.0, KoSIT 1.6.3) in one container, with a container health
  check on `/`.
- `db-uny...` – MariaDB 11.4. The pre-change dump was imported by the entrypoint: **78 tables**,
  including users, documents, invoices and the personal-area tables.
- Bind mounts: `/var/lib/bestellportal` (documents/images/invoices/sessions/status) and the MariaDB
  data at `/srv/fischer-portal-stack/db`. The app config is rendered at startup from environment
  variables; no database password is stored in Git.
- Edge vhost: `/etc/nginx/sites-available/portal` proxies `servicetest.richard-fischer.de` to
  `127.0.0.1:8088`. The old `testportal` symlink is disabled.
- Public verification: `https://servicetest.richard-fischer.de/` → **200**, login page and assets
  load, HTTP → HTTPS redirect works, the test banner is shown.
- The host MariaDB, PHP‑FPM and `fischer-*` units are stopped/disabled. Their data under
  `/var/lib/mysql` and `/srv/bestellportal` is still present.

### Verified Git flow

1. A commit is pushed to `main` in `platform-admin/fischer-portal`.
2. Coolify’s Gitea webhook queues a deployment for the matching application (source/repository/branch).
3. Coolify clones the repo, builds the all-in-one image, starts app + MariaDB, and verifies the
   container health.
4. Verification runs performed:
   - commit `f8c7782` (“flow test: verify push-to-deploy”) → deployment `qdwvhoqjdgdq9dje3oflyg5z`
     finished; the new container contained `current/FLOW-TEST.md`; public site 200.
   - commit `8b5378c` (“portal: add container health check”) → deployment finished; app and DB
     containers both `healthy`; Coolify app status `running:healthy`; public site 200.
   - commit `0d8cd56` (“portal: use bash entrypoint”) → deployment finished; app and DB `healthy`;
     public site 200.

### Service configuration

| Item | Value |
|---|---|
| Source repository | `platform-admin/fischer-portal` (Gitea, private) |
| Coolify Gitea source | `Gitea (platform)` (id 1) |
| Coolify application | `Fischer Portal (Git)` / `unybh02lltjm3wfy6eig3bh0` |
| Build pack / compose | `dockercompose` / `docker-compose.yml` in the repo |
| Branch | `main` |
| Image | `fischer-portal-app:latest` |
| Data | `/var/lib/bestellportal`, `/srv/fischer-portal-stack/db` |
| App state | `/srv/fischer-portal-stack/coolify-application.json` (0600) |
| Old compose service state | `/srv/fischer-portal-stack/coolify-service.json` (0600, rollback) |

The app image renders `/srv/bestellportal/config.php` at startup from `DB_HOST`, `DB_NAME`,
`DB_USER`, `DB_PASSWORD` and `TESTSYSTEM`. The Coolify application has
`MARIADB_PASSWORD`/`MARIADB_ROOT_PASSWORD` environment variables; the compose file references them.
The database password is not in Git.

The Coolify API is enabled and the `production` environment exists. Because the API has no
private-Gitea application route, the application was created through Coolify’s model layer
(mirroring its Gitea UI component) and its environment variables were then added through the API.
This is why the app is linked by `source_id`, `source_type`, `repository_project_id` and
`git_branch` rather than only by a repository URL.

Two Coolify/Gitea integration details were required:

- The Gitea source is provisioned with a **personal access token**, so `refresh_token` is stored as a
  marker and `expires_at` is set far in the future. This satisfies Coolify’s `isConnected()` check
  without calling the OAuth refresh endpoint. The provisioner in `src/clients/coolify.ts` now does
  this, so future `apply` runs are correct.
- Coolify’s post-clone Git validation runs on the host, where the Docker-only name `gitea` did not
  resolve. The host now has `127.0.0.1 gitea` in `/etc/hosts`; `deploy/steps/00-preflight.sh` adds
  it automatically. Docker networks continue to use Docker DNS.
- All host-level changes (host alias, root SSH from Docker bridges, fail2ban/UFW rules, API
  enablement, disabled host services and backup state) are consolidated in
  [`docs-site/docs/operations/host-changes.md`](../docs-site/docs/operations/host-changes.md).

To deploy a new version, commit and push to `main`; Coolify builds/deploys automatically. A manual
redeploy is available from the Coolify UI or the service/application API.

### Pull requests / previews

The Gitea hook sends `pull_request` events and Coolify supports preview deployments, but previews are
**disabled** for `Fischer Portal (Git)`. This application is stateful: it has a fixed host port
(`127.0.0.1:8088`), a shared MariaDB volume and shared document directories. A preview deployment of
the same compose would collide with the running instance. PR previews need a separate stateless
preview app (its own port/domain, seeded DB and proxy/routing) — that is a separate design, not an
automatic consequence of this migration.

> **Update 2026-12-07:** previews are now implemented and working. The Compose app uses random
> loopback ports and per-PR data directories, `portal-preview-router` issues one HTTP-01 certificate
> per preview, and the Coolify preview job was unblocked by cleaning invalid `SERVICE_NAME_DB`
> environment rows. See [PR previews](docs-site/docs/operations/previews.md).

### Rollback to the old host deployment

The old code and data were not deleted. To go back temporarily:

```bash
sudo systemctl enable --now mariadb php8.4-fpm fischer-rechnung \
  fischer-pruefer-zugferd fischer-pruefer-xrechnung
sudo rm -f /etc/nginx/sites-enabled/portal
sudo ln -sfn /etc/nginx/sites-available/testportal /etc/nginx/sites-enabled/testportal
sudo nginx -t && sudo systemctl reload nginx
```

The previous Git-independent Coolify compose service (`khn9xjfzwbivbafi3itys3d9`) is stopped as a
second rollback path. Its containers are `app-khn9...`/`db-khn9...`; stop the Git app containers first
(`app-uny...`/`db-uny...`) and start the old ones. Both paths share the same database volume, so only
one may run at a time.

Caveat: data created after the migration lives in the container database. Export it first if it must
be preserved. The pre-change backup remains at `/root/fischer-pre-infra-20261206-224925`.

To restore the pre-infra backup (only if needed):

```bash
sudo zcat /root/fischer-pre-infra-20261206-224925/bestellportal.sql.gz | sudo mariadb bestellportal
sudo tar -xzf /root/fischer-pre-infra-20261206-224925/host-config.tar.gz -C /
```

### Portal backups

- `portal-backup.timer` runs daily at 02:45 and writes to `/var/backups/portal/<timestamp>/`:
  `db.sql.gz`, `files.tar.gz`, `service.tar.gz`, `SHA256SUMS`.
- The backup now reads the application state from `coolify-application.json` and finds the MariaDB
  container by the application’s compose labels. It also archives
  `/data/coolify/applications/<uuid>` when present.
- Latest verified run: database dump (25 KB), files (84 MB), service state (1.6 KB), all checksums OK.
- `platform-backup.timer` at 02:30 covers the Coolify/`/data` platform itself.
- `BACKUP_REMOTE` is still empty: both backups are **on the server only** until an offsite target is
  configured.

## 10. Next steps

1. Add the wildcard `*.servicetest.richard-fischer.de` A record, then run
   `deploy/ops/issue-certs.sh dev`.
2. Log into the portal with a real user, check documents/invoices and run an invoice-generation test.
3. Log into Coolify, confirm `Fischer Portal (Git)` shows `running:healthy`, enable 2FA and review the
   generated secrets. Push a small commit to `main` to confirm the webhook/build path again.
4. Configure an offsite backup target (`BACKUP_REMOTE`) and test a restore of both backups.
5. Decide whether PR previews are needed; if yes, build a separate stateless preview app with its own
   port/domain, seeded database and routing. The current stateful compose app intentionally has
   previews disabled.
6. Decide whether Uptime Kuma should be public; otherwise remove its nginx server block and DNS record.
7. For production: repeat the procedure only after explicit approval, with a fresh backup first and
   the same verification gate. Production was not touched in this run.
