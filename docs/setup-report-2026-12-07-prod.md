# Setup report – Fischer platform (PROD)

> **Update 2026-12-07:** The canonical Gitea repository is now
> `Richard-Fischer/fischer-portal` (private, full history, `main` → PROD, `develop` → TEST).
> The former `platform-admin/fischer-portal` is archived. Details below describe the state at the
> time of the cutover.
>
> **Update 2026-12-08:** Backups were handed over to the Netcup administrator. The project no longer
> ships backup/restore scripts, timers or `BACKUP_*` settings; the backup sections below describe the
> state before that handover. Current process:
> [`docs-site/docs/operations/backup.md`](../docs-site/docs/operations/backup.md).

Date: 2026-12-07, ~00:45–01:35 CET
Scope: back up the live production host, run the portal in a staging copy, cut the live portal over to
Docker Compose, and install the `git push main → PROD` pipeline.

Production was live during the whole change. The old host stack was left installed and disabled so a
rollback is possible without a rebuild. The private key in `credentials/` was never read or printed;
it was only passed to `ssh -i` by path.

## 1. Target and decisions

| Topic | Decision |
|---|---|
| Host | PROD `service` / 159.195.210.155 / Debian 13, 4 vCPU, 7.8 GiB RAM, 116 GiB disk |
| Public URL | `https://service.richard-fischer.de` (TLS cert also covers `bestellung.richard-fischer.de`) |
| Runtime | Docker Compose project `fischer-portal-prod`: app image + `mariadb:11.4` |
| Build location | **TEST builds, PROD runs.** PROD never builds from Git. |
| Cutover strategy | Staging copy of the live DB/files on `127.0.0.1:8089` first, then live stack on `127.0.0.1:8088` |
| Edge | Host nginx 1.26.3 keeps 80/443; it proxies `service` to `127.0.0.1:8088` |
| Branch model | Gitea `main` → PROD, Gitea `develop` → TEST |
| Old stack | `bestellportal` vhost, host MariaDB, PHP-FPM and `fischer-*` units remain installed but disabled |
| Staging | Removed after cutover (containers stopped, data kept under `/srv/fischer-portal-prod/staging-*`) |
| Sentry | Remains disabled |

The exact PROD source was imported into Gitea `main`; it differs from the TEST source. The live
release was `20261202-115752`, portal version **1.31.0** (from `CHANGELOG.md`).

## 2. State before the change

| | Value |
|---|---|
| Live portal | nginx → php8.4-fpm, host MariaDB `bestellportal`, background units `fischer-rechnung`, `fischer-pruefer-zugferd`, `fischer-pruefer-xrechnung` |
| Portal data | `/srv/bestellportal` (releases, current), `/var/lib/bestellportal` (documents, images, invoices, sessions, status) |
| Docker | not installed |
| Backups | host `backup-mariadb.timer` (01:30) and `portal-status.timer` (5 min), systemd units |
| Firewall | ufw active (22/80/443), fail2ban |
| Disk/RAM | 116 GiB free, 7.8 GiB RAM |

## 3. Backup before any change

Location on PROD, mode `0700 root:root`:

```text
/root/fischer-pre-prod-infra-20261207-005211/
  bestellportal.sql.gz    26 KB  mariadb-dump --single-transaction --routines --triggers --events
  host-config.tar.gz      86 MB  /srv/bestellportal, /var/lib/bestellportal, /etc/nginx,
                                 /etc/php/8.4, /etc/mysql, /etc/systemd/system, /etc/cron.d,
                                 /etc/letsencrypt
  inventory.txt          4.6 KB  units, sockets, versions at backup time
  SHA256SUMS                     verified with sha256sum -c
```

`gzip -t`, `tar -tzf` and the checksums were verified before the portal was stopped.

## 4. Staging verification (port 8089)

A copy of the live database and data directories was started on `127.0.0.1:8089`:

- 78 tables, login page HTTP 200, invoice service reachable on `:8090` inside the app container.
- The live portal stayed on 80/443 and returned 200 throughout.
- The staging stack was stopped after the cutover. Its data remains in
  `/srv/fischer-portal-prod/staging-data` and `staging-db`; the env file is `staging.env` (mode 0600).

## 5. Cutover (2026-12-07 ~01:08 CET)

1. Fresh `mariadb-dump` (28 KB gzip) written to `live-db-init/bestellportal.sql.gz` and verified.
2. `live.env` (mode 0600) created with fresh DB/app secrets; image `fischer-portal-app:staging`
   tagged as `fischer-portal-app:prod`.
3. Old timers and host services stopped:
   `backup-mariadb.timer`, `portal-status.timer`, `php8.4-fpm`, `fischer-rechnung`,
   `fischer-pruefer-zugferd`, `fischer-pruefer-xrechnung`, `mariadb`.
4. Compose project `fischer-portal-prod` started: app on `127.0.0.1:8088`, MariaDB with the live DB
   dump and `/srv/fischer-portal-prod/live-db` as data volume.
5. nginx vhost switched: `/etc/nginx/sites-available/portal` enabled, `bestellportal` symlink
   removed, `nginx -t` and reload.
6. Verification passed: public 200 with the login title, `bestellung` 301 to
   `https://service.richard-fischer.de/bestellung/`, 78 DB tables, invoice service OK.
7. Container-aware `backup-mariadb.sh` and `portal-status.py` installed; timers restarted and both
   ran successfully.
8. Host units disabled; only nginx (and Docker) stay enabled.
9. Staging stack stopped.

The cutover script had an automatic rollback path (restore the `bestellportal` vhost, start the host
units, remove the compose project). It was not needed.

## 6. Live layout

| Component | Value |
|---|---|
| Compose project | `fischer-portal-prod` |
| Containers | `fischer-portal-prod-app-1`, `fischer-portal-prod-db-1` (both `restart: unless-stopped`, healthy) |
| App image | `fischer-portal-app:prod` (also tagged with commit + timestamp) |
| App port | `127.0.0.1:8088` → container `:80` |
| Database | `mariadb:11.4`, volume `/srv/fischer-portal-prod/live-db` |
| Live data | `/var/lib/bestellportal` → `/var/lib/bestellportal` (same paths as before) |
| Env | `/srv/fischer-portal-prod/live.env` (0600) |
| nginx | `/etc/nginx/sites-available/portal` (enabled as `portal`) |
| TLS | `bestellung.richard-fischer.de`, valid until 2027-02-16 (71 days at cutover) |

`bestellung.richard-fischer.de` still answers with a 301 to
`https://service.richard-fischer.de/bestellung/`.

## 7. Backups and monitoring after cutover

- `/usr/local/sbin/backup-mariadb.sh` now dumps the DB through the `db` container and packs
  `bilder`, `dokumente`, `rechnungen` from the live data directory. It keeps 30 daily runs and the
  last 5 `*_vor-deploy_*` dumps.
- `backup-mariadb.timer` still runs daily at 01:30. First post-cutover run:
  `/var/backups/mariadb/bestellportal_2026-12-07_0130.sql.gz` plus the three file archives
  (~87 MB per run).
- `/usr/local/sbin/portal-status.py` writes the System-page JSON every 5 minutes. Services are
  reported as `im Container` when the compose containers are running. The schema consumed by
  `src/lib.php` is unchanged.
- Both timers and the nginx/Docker boot units are enabled. The compose services use
  `restart: unless-stopped`, so a reboot brings the portal back without manual steps.

## 8. TEST → PROD pipeline

```
Developer → Gitea main (TEST) → webhook :8099 → receiver (Bun, TEST)
          → build image on TEST → docker save | ssh docker load → PROD
          → docker compose up -d --no-deps app → curl 127.0.0.1:8088
```

| Piece | Location / value |
|---|---|
| Gitea hook | repo `platform-admin/fischer-portal`, id 3, push events, `http://62.83.133.82:8099/hooks/gitea` |
| Hook secret | `/etc/fischer-prod-deploy.env` on TEST, mode 0600 |
| Receiver | `/opt/prod-deploy/webhook-server.ts`, unit `fischer-prod-webhook.service` (enabled, active) |
| Deploy script | `/usr/local/sbin/fischer-prod-deploy` (builds, transfers, deploys, waits up to 120 s, rolls back on failure) |
| Deploy env | `/etc/fischer-prod-deploy.env` (PROD host/key/paths, read-only Gitea token, webhook secret) |
| Source checkout | `/srv/fischer-portal-src` on TEST (shallow clone of `main`) |
| PROD access | `/root/.ssh/fischer-prod-deploy` on TEST, `fadmin` on PROD, host key pinned |
| Firewall | ufw allows `:8099` only from the Docker bridge `172.19.0.0/16` / `172.20.0.0/16` |

The receiver verifies the Gitea HMAC-SHA256 signature, accepts only `push` on
`refs/heads/main` for `platform-admin/fischer-portal`, and starts the deploy script with the commit
SHA. Deploys are serialised by a `flock`.

Verified end to end four times: a `main` push produced a new image, PROD recreated the app
container, `curl 127.0.0.1:8088` returned 200, and the public site stayed at 200. The final cleanup
commit `493d35b` removed the temporary marker and deployed the same way.

The TEST app (`develop`) is unchanged by these pushes. Coolify app
`Fischer Portal (Git)` UUID `unybh02lltjm3wfy6eig3bh0` continues to deploy `develop` to
`https://servicetest.richard-fischer.de`.

## 9. Rollback

### 9.1 Automatic (deploy failure)

`fischer-prod-deploy` tags the running image as `fischer-portal-app:previous`. If the new container
does not answer on `:8088` within 120 s, it re-tags `:previous` as `:prod` and recreates the app
container. The DB is never touched by an app deploy.

### 9.2 Manual app rollback

```bash
ssh -i /root/.ssh/fischer-prod-deploy fadmin@159.195.210.155
sudo docker tag fischer-portal-app:previous fischer-portal-app:prod
sudo docker compose -p fischer-portal-prod \
  -f /srv/fischer-portal-prod/docker-compose.yml \
  --env-file /srv/fischer-portal-prod/live.env up -d --no-deps app
```

### 9.3 Full rollback to the host stack

Only needed if the container runtime itself must be abandoned. It requires a data rollback:

1. Dump the container DB and stop the compose project.
2. Import the dump into host MariaDB (or restore the pre-change backup).
3. Re-enable the `bestellportal` vhost and remove `portal`; reload nginx.
4. Re-enable and start `mariadb`, `php8.4-fpm`, `fischer-rechnung`, `fischer-pruefer-zugferd`,
   `fischer-pruefer-xrechnung`; restore the host backup/status scripts and timers.

Any writes made after the cutover live in the container DB and must be copied back; the pre-change
backup alone would lose them.

## 10. Verification summary

| Check | Result |
|---|---|
| `https://service.richard-fischer.de/` | 200, title `Anmelden – Richard Fischer Service-Portal` |
| Static asset `/assets/portal.css` | 200 |
| `https://bestellung.richard-fischer.de/` | 301 → `/bestellung/` |
| `https://servicetest.richard-fischer.de/` | 200 |
| DB tables | 78 |
| Invoice service | OK (`:8090/status` inside the app container) |
| App health | `healthy`, port `127.0.0.1:8088` only |
| Daily backup | ran 01:30, DB 25 KB + 87 MB files, mode 0600 |
| System page JSON | written, services `im Container`, 6 runs / 27 files listed |
| Webhook deploy | `deploy ok` for `493d35b` |
| Host units | `mariadb`, `php8.4-fpm`, `fischer-*` disabled/inactive; nginx and Docker enabled |

## 11. Open points

Tracked in [roadmap/07-open-items.md](roadmap/07-open-items.md), notably:

- Test a real login and a real invoice (ZUGFeRD/X-Rechnung) against PROD.
- Configure an offsite backup target and test a restore of the PROD DB/files.
- Decide whether `bestellung.richard-fischer.de` should keep the 301 or get its own vhost.
- Remove the old host release tree and the staging data once the rollback window closes.
- Rotate the Gitea read token and the webhook secret on a schedule.
- The wildcard DNS for `*.servicetest.richard-fischer.de` is still pending; it does not affect PROD.
