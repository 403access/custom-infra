# Setup report – Fischer platform (TEST)

Date: 2026-12-06, ~22:45–23:10 CET
Scope: deploy the `custom-infra` stack to the **test** server only.
Production (`service.richard-fischer.de`) was **not** modified; it was only inspected read-only during
reconnaissance.

The private key in `credentials/` was never read or printed. It was only passed to `ssh -i` by path.

## 1. Decisions taken

| Topic | Decision |
|---|---|
| Target | Test server `servicetest` / 62.83.133.82 / Debian 13 |
| Production | Untouched. A later, explicitly approved run will follow the same procedure. |
| Sentry | **Disabled.** Self-hosted Sentry needs ~8–16 GiB RAM; the test host has 3.8 GiB. |
| Portal | Stopped, backed up and left in place. It can be restored, but is intended to move into Coolify. |
| Edge proxy | Nginx (already installed) fronts the services. Coolify 4.5.2 no longer ships a proxy container. |
| DNS | Real hostnames are configured; the A records still have to be added by the domain owner. |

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
| `deploy/ops/issue-certs.sh` | Issues TLS certificates once the DNS A records point to the server. Refuses to run on wrong DNS. |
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
```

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

- RAM: ~1.0 GiB used, ~2.8 GiB available.
- Disk: 9.7 GiB used of 62 GiB.
- `nginx` active as edge proxy; `mariadb` active on localhost; portal PHP/worker units disabled.

### Access

HTTP is already served by nginx; the services answer correctly for their `Host` headers.
HTTPS requires the DNS records below and one certbot run.

| Service | URL after DNS + TLS | Local port |
|---|---|---|
| Coolify | `https://coolify.servicetest.richard-fischer.de` | 127.0.0.1:8000 |
| Gitea | `https://gitea.servicetest.richard-fischer.de` | 127.0.0.1:3000 |
| Uptime Kuma | `https://uptime.servicetest.richard-fischer.de` | 127.0.0.1:3001 |
| Gitea SSH | `ssh://git@servicetest.richard-fischer.de:2222` | 0.0.0.0:2222 |

Admin accounts: Gitea `platform-admin`, Coolify `admin`, Kuma `admin`.
Passwords are not in this report. They live in:

```text
/opt/platform/config/environments/dev.env        (mode 0600, root)
/data/coolify/source/.env                        (mode 0600; contains APP_KEY)
/data/.platform/                                 (mode 0700; OAuth/webhook/API secrets)
```

Back up the Coolify `.env` and `/data/.platform` outside the server.

## 7. DNS and TLS (action required)

Add these A records (the existing wildcard points to 202.61.233.63, a different host):

```text
coolify.servicetest.richard-fischer.de   A   62.83.133.82
gitea.servicetest.richard-fischer.de     A   62.83.133.82
uptime.servicetest.richard-fischer.de    A   62.83.133.82
```

Then issue the certificates:

```bash
ssh fadmin@62.83.133.82
sudo bash /opt/platform/deploy/ops/issue-certs.sh dev
```

The script checks that each name resolves to `62.83.133.82` before calling certbot, installs the
certificates into the existing nginx server blocks and enables the HTTP→HTTPS redirect.

## 8. Security posture

External port scan after the change (from the developer machine):

| Port | Result | Purpose |
|---|---|---|
| 22 | open, rate-limited | host SSH (key only, `fadmin`) |
| 80/443 | open | nginx edge proxy |
| 2222 | open | Gitea SSH (key only) |
| 3000/3001/8000 | filtered | Gitea HTTP / Kuma / Coolify UI (nginx-only) |
| 6001/6002/3306 | filtered | Coolify realtime / MariaDB |

`ufw` and `fail2ban` are active. The project’s `security-check.sh` reports no errors; the remaining
warnings are the intentionally open 2222 and the loopback-published admin ports.
The internal Coolify webhook was moved to the Docker network, so Coolify’s admin port does not need
to be reachable from Gitea.

Deviations to be aware of:

- Gitea and Uptime Kuma are now reachable through nginx subdomains, whereas the original security
  doc suggested VPN/tunnel only. Gitea has registration disabled and requires sign-in. Uptime Kuma
  has a single admin login; restrict it at the firewall if it should not be public.
- The only login user on the servers is `fadmin` with passwordless sudo. The repo’s design assumed a
  restricted `deploy` user. That user does not exist on the real hosts, so `PROD_SSH_USER=fadmin`.
- Coolify 4.5.2 does not install `coolify-proxy`; nginx owns 80/443. If Coolify’s proxy is installed
  later, stop/disable nginx first to avoid a port conflict.

## 9. Portal handling and rollback

Nothing was deleted. The portal is stopped, not removed:

- `/srv/bestellportal` and `/var/lib/bestellportal` are untouched.
- MariaDB and the `bestellportal` database are still present and running on localhost.
- The old nginx vhosts (`bestellportal`, `testportal`) are still available but their PHP/worker
  units are disabled, so the old site is down.

To restore the old portal temporarily:

```bash
sudo systemctl enable --now php8.4-fpm fischer-rechnung \
  fischer-pruefer-zugferd fischer-pruefer-xrechnung
# nginx is already running; the existing vhosts serve the portal again.
```

To restore the pre-infra backup (only if needed):

```bash
sudo zcat /root/fischer-pre-infra-20261206-224925/bestellportal.sql.gz | sudo mariadb bestellportal
sudo tar -xzf /root/fischer-pre-infra-20261206-224925/host-config.tar.gz -C /
```

Restore the platform itself with `deploy/ops/restore.sh` as documented in
`docs-site/docs/operations/backup.md`.

## 10. Next steps

1. Add the three DNS A records, then run `deploy/ops/issue-certs.sh dev`.
2. Log into Coolify, confirm the admin account, enable 2FA and review the generated secrets.
3. Create the Fischer portal application in Coolify and migrate the backed-up database/files.
4. Configure an offsite backup target (`BACKUP_REMOTE`) and test a restore.
5. Decide whether Uptime Kuma should be public; otherwise remove its nginx server block and DNS record.
6. For production: repeat the procedure only after explicit approval, with a fresh backup first and
   the same verification gate. Production was not touched in this run.
