# Fischer Portal – Production status report

> **Update 2026-12-07:** The canonical repository is now
> `Richard-Fischer/fischer-portal` (private, full history, `main` → PROD, `develop` → TEST).
> The former `platform-admin/fischer-portal` is archived. The report below describes the state at
> the time of the cutover.
>
> **Update 2026-12-08:** Backups were handed over to the Netcup administrator. The project no longer
> ships backup/restore scripts, timers or `BACKUP_*` settings; the backup sections below describe the
> state before that handover. Current process:
> [`docs-site/docs/operations/backup.md`](../docs-site/docs/operations/backup.md).

**Date:** 2026-12-07, 01:50 CET  
**Scope:** live PROD cutover, TEST→PROD pipeline, verification evidence, and the work that remains  
**Status:** PROD portal is live; monitoring is green but has no alerting channel, and validation and reboot tests remain open

---

## 1. Executive summary

The live Fischer Portal was moved from the host PHP/MariaDB stack to a Docker Compose stack behind
the existing host nginx. The public URL, TLS certificate, `/bestellung/` alias and all live data were
preserved. The old host stack remains installed but disabled, so a rollback is still possible.

A `git push` to Gitea `main` now builds the portal on TEST, transfers the image to PROD and restarts
only the app container. The pipeline was verified four times, including the final cleanup commit
`493d35b`.

The portal is **live and healthy**, but it is not yet "finished production": no real user login or
real invoice has been tested on PROD, backups are local only, monitoring has no alerting channel,
and a reboot/restore has not been exercised. Those are listed with priorities in section 9.

---

## 2. Environment

| | TEST | PROD |
|---|---|---|
| Host | `servicetest` / `62.83.133.82` | `service` / `159.195.210.155` |
| OS | Debian 13 | Debian 13, kernel 6.12 |
| Resources | 2 vCPU / 3.8 GiB | 4 vCPU / 7.8 GiB / 125 GB disk |
| Public portal | `https://servicetest.richard-fischer.de` | `https://service.richard-fischer.de` |
| Runtime | Coolify Git app, branch `develop` | Docker Compose, image `fischer-portal-app:prod` |
| Portal port | Coolify-managed | `127.0.0.1:8088` only |
| Edge | nginx | host nginx 1.26.3 on 80/443 |
| Database | container | `mariadb:11.4`, volume `/srv/fischer-portal-prod/live-db` |
| Deploy trigger | Coolify webhook | Gitea `main` push → receiver on TEST `:8099` |

The exact PROD source was imported into Gitea `main`; it is release `20261202-115752`, portal
version **1.31.0**. TEST tracks `develop` and is at `ae30ccd`. PROD tracks `main` and is at
`493d35b`.

---

## 3. Screenshots

All screenshots taken on 2026-12-07 around 01:47–02:00 CET with headless Chrome at 1440×900.
The TEST services (Gitea, Coolify, Uptime Kuma) were captured through an SSH tunnel; the reusable
capture code and setup notes are in
[`docs/reports/2026-12-07-prod/`](2026-12-07-prod/README.md).

### 3.1 PROD login page

`https://service.richard-fischer.de/` – HTTP 200, title
`Anmelden – Richard Fischer Service-Portal`.

![PROD login](2026-12-07-prod/screenshots/01-prod-login.png)

### 3.2 `bestellung.richard-fischer.de` redirect target

The alias answers with **301** to `https://service.richard-fischer.de/bestellung/`. The target
returns **200** and renders the login page for anonymous visitors.

![bestellung redirect](2026-12-07-prod/screenshots/02-bestellung-redirect.png)

### 3.3 TEST login page

`https://servicetest.richard-fischer.de/` – HTTP 200. The yellow **TESTSYSTEM** banner confirms the
environment separation.

![TEST login](2026-12-07-prod/screenshots/03-test-login.png)

### 3.4 Gitea – production source repository

Gitea is reachable on TEST through an SSH tunnel (`127.0.0.1:13000`). The screenshot shows
`platform-admin/fischer-portal` on `main` at `493d35b`, with 10 commits, 2 branches and the migrated
release 1.31.0 source.

![Gitea repository](2026-12-07-prod/screenshots/06-service-gitea.png)

### 3.5 Coolify – platform dashboard

Coolify 4.5.2 shows the `Platform` project and the `localhost` server. The recent deployments for
`Fischer Portal (Git)` are all green. The dashboard also shows **“No notifications enabled”**.

The UI still opened the one-time welcome wizard even though the project exists; the capture script
clicked **Skip setup** to reach the dashboard. That only dismisses the wizard, it does not change the
project or its deployments.

![Coolify dashboard](2026-12-07-prod/screenshots/07-service-coolify.png)

### 3.6 Uptime Kuma – monitor state after the repair

The Uptime Kuma dashboard shows **all five monitors online**: `Gitea`, `Coolify`,
`Coolify realtime`, `Portal TEST` and the new `Portal PROD`.

The monitor targets now use `http://host.docker.internal:…` (the Docker host gateway) instead of
`127.0.0.1`, and an existing monitor is updated on apply instead of being skipped. The old
`ECONNREFUSED` events from 2026-12-06 remain visible in the event list as history.

What is still missing is the alerting channel: Kuma has no SMTP notification and Coolify shows
“No notifications enabled”, so a failure would not page anyone yet.

![Uptime Kuma dashboard](2026-12-07-prod/screenshots/08-service-uptime-kuma.png)

### 3.7 TEST portal – authenticated dashboard

The portal was opened with a temporary TEST admin account, then the account was deleted. The
dashboard shows the `TESTSYSTEM` banner, the full cockpit list and version 1.31.0.

![Portal dashboard](2026-12-07-prod/screenshots/09-portal-dashboard.png)

### 3.8 TEST portal – System page

The System page reads the status JSON and renders disk, backup, database and service state. This is
the **TEST** instance: it still uses the host-based status script, so the container services show
`inactive`. PROD uses the container-aware script and reports `im Container`.

![Portal System page](2026-12-07-prod/screenshots/10-portal-system.png)

### 3.9 TEST portal – release notes

The version page reads `CHANGELOG.md`; the live portal reports version 1.31.0 with the full release
history.

![Portal versions](2026-12-07-prod/screenshots/11-portal-versionen.png)

---

## 4. What is live now

```text
Internet
  │
  ▼
PROD host nginx :80/:443
  ├─ service.richard-fischer.de ──▶ 127.0.0.1:8088
  │                                     └─ fischer-portal-prod-app-1
  │                                           ├─ nginx + php-fpm + portal
  │                                           └─ invoice/pruefer services on :8090
  └─ bestellung.richard-fischer.de ──▶ 301 /bestellung/

fischer-portal-prod-db-1 (mariadb:11.4)
  └─ volume /srv/fischer-portal-prod/live-db
```

| Component | State |
|---|---|
| `fischer-portal-prod-app-1` | Up, healthy, image `fischer-portal-app:prod` |
| `fischer-portal-prod-db-1` | Up, healthy, `mariadb:11.4` |
| Database | 78 tables, live data imported from the pre-cutover dump |
| Live files | `/var/lib/bestellportal` (documents, images, invoices, sessions, status) |
| nginx | `portal` vhost enabled; `bestellportal` vhost disabled |
| TLS | `service.richard-fischer.de` + `bestellung.richard-fischer.de`, valid until 2027-02-16 |
| Old host stack | `mariadb`, `php8.4-fpm`, `fischer-*` installed but disabled/inactive |
| Disk / RAM | 8.7 GB used of 125 GB; 6.5 GiB available |

---

## 5. Verification evidence

| Check | Result |
|---|---|
| `https://service.richard-fischer.de/` | **200** |
| Page title | `Anmelden – Richard Fischer Service-Portal` |
| `https://service.richard-fischer.de/assets/portal.css` | **200** |
| `https://bestellung.richard-fischer.de/` | **301** → `https://service.richard-fischer.de/bestellung/` |
| `https://service.richard-fischer.de/bestellung/` | **200** |
| `https://servicetest.richard-fischer.de/` | **200** |
| PROD app on `127.0.0.1:8088` | **200** |
| Database tables | **78** |
| Invoice service inside app | `/status` reachable on `:8090` |
| Container health | app + DB both `healthy` |
| App image | `fischer-portal-app:prod`, started 2026-12-07 00:34 UTC |
| Backup timer | enabled, last run 01:30, next 2026-12-08 01:30 |
| Status timer | enabled, last run 01:47, next ~01:52 |
| Certbot timer | enabled, last run 01:06 |
| Backup store | 27 files, 502 MB, newest run `2026-12-07_0130` |
| Pre-cutover backup | `/root/fischer-pre-prod-infra-20261207-005211`, checksums verified |
| nginx error log | no recent errors |
| App log | no recent error/fatal entries |
| Status JSON | services report `im Container`; 6 runs, 27 files |

### Pipeline evidence

| Check | Result |
|---|---|
| Gitea `main` | `493d35b` – `chore: remove production pipeline test marker` |
| Gitea `develop` | `ae30ccd` – `portal: configurable cookie_secure for staging` |
| Receiver unit | `fischer-prod-webhook.service`, enabled + active |
| Receiver health | `http://127.0.0.1:8099/health` → `ok` |
| Gitea hook | repo `platform-admin/fischer-portal`, hook id 3, push events |
| Hook URL | `http://62.83.133.82:8099/hooks/gitea` |
| Deploy result | `deploy ok: fischer-portal-app:493d35b26ea2-20261207013354` |
| Public result after deploy | 200, login page |
| Test marker in PROD | removed |

---

## 6. Deployment flow

1. Developer pushes to `main` in Gitea on TEST.
2. Gitea sends a signed push webhook to TEST `:8099`.
3. `fischer-prod-webhook.service` verifies the HMAC and starts
   `/usr/local/sbin/fischer-prod-deploy <commit>`.
4. The deploy script fetches `main`, builds `fischer-portal-app:<commit>-<timestamp>`, transfers it
   with `docker save | ssh docker load`, tags it `fischer-portal-app:prod`, and recreates the app
   container.
5. It waits up to 120 s for HTTP 200 on `127.0.0.1:8088`. On failure it re-tags
   `fischer-portal-app:previous` and recreates the app container.
6. The database is not touched by an app deploy.

Deploys are serialised with `flock`. The receiver is only reachable from the Docker bridge subnets
via UFW; the Gitea hook uses the public TEST IP because Gitea's `webhook.ALLOWED_HOST_LIST` only
allows that host.

---

## 7. Backup and recovery

| Item | Location | Retention / state |
|---|---|---|
| Daily DB + files | `/var/backups/mariadb` | 30 daily runs, last 5 `*_vor-deploy*` dumps |
| Pre-cutover backup | `/root/fischer-pre-prod-infra-20261207-005211` | manual, keep |
| Staging copy | `/srv/fischer-portal-prod/staging-*` | stopped, kept for the rollback window |
| Offsite copy | **none** | open item |
| Restore test | **not yet performed** | open item |

The daily script dumps the DB through the `db` container and archives `bilder`, `dokumente` and
`rechnungen` from `/var/lib/bestellportal`. Files are `0600 root:root`. Current growth is roughly
87 MB per run.

### Rollback

- **App rollback:** re-tag `fischer-portal-app:previous` as `:prod` and recreate the app container.
  This is also automatic when a deploy health check fails.
- **Full host rollback:** dump the container DB, stop Compose, import into host MariaDB, re-enable
  `bestellportal`, start the host units, restore the host backup/status scripts. Writes made after
  the cutover must be copied back first.

The exact commands are in
[`docs-site/docs/operations/production.md`](../docs-site/docs/operations/production.md).

---

## 8. Security posture

| Area | State |
|---|---|
| Public ports | only 80/443; app is bound to `127.0.0.1:8088` |
| SSH | key-only deploy user; private key never printed; PROD host key pinned |
| Deploy receiver | HMAC-SHA256 verified; UFW allows `:8099` only from Docker bridges |
| Secrets | `live.env` (0600), `/etc/fischer-prod-deploy.env` (0600) |
| TLS | valid 71 days, HTTP redirects to HTTPS |
| Host services | old stack disabled; only nginx + Docker enabled |
| Gitea/Coolify 2FA | not verified / not enabled |
| Secret rotation | no rotation performed yet |

---

## 9. What is actually left

### P0 – finish production validation

| # | Item | Why it matters | Next step |
|---|---|---|---|
| 1 | **Real login and end-to-end portal test on PROD** | Authenticated pages were verified on TEST (screenshots 09–11), but the live PROD stack has only had the anonymous login page checked. Documents, personal area and permissions are untested on PROD. | Have a real user log in on PROD and walk through the normal workflow. Do not create destructive test data in live PROD. |
| 2 | **Real invoice test (ZUGFeRD/X-Rechnung)** | The invoice service answers on `:8090`, but no real document has been generated on the new stack. | Generate one approved real invoice, check the PDF/XML and archive path, then remove only if the business allows it. Alternatively repeat in the staging copy. |
| 3 | **Offsite backup + restore test** | All backups currently live on the same host. A host loss loses production and its backups. | Configure `BACKUP_REMOTE`/restic/rclone, copy at least the daily DB dump and file archives, then restore the DB and files into an empty environment and verify login. |
| 4 | **No alerting channel** | The Uptime Kuma monitors are now green (`host.docker.internal`, five monitors including `Portal PROD`; see screenshot 08), but Coolify shows **“No notifications enabled”** and Kuma has no SMTP notification. An outage would still not reach anyone. | Configure `SMTP_HOST` and `MAIL_ALERT_TO`, re-run the apply to create the notification, and send a test alert. |
| 5 | **PROD reboot test** | The design relies on Docker + `restart: unless-stopped` + enabled nginx. This has not been exercised on the real host. | In a maintenance window, reboot PROD and verify containers, timers, nginx and public 200 afterwards. |
| 6 | **Database migration process** | The deploy path only restarts the app. The release tree contains `sql/schema.sql` but no obvious automated migration step. A future schema change could break PROD silently. | Document and test how schema changes are applied (pre-deploy dump, migration script, verification, rollback). Add it to the deploy script or a release checklist. |
| 7 | **Back up and rotate secrets** | `live.env` and `/etc/fischer-prod-deploy.env` exist only on the hosts; the Gitea read token and webhook secret have no rotation plan. | Store both env files in the password manager, define a rotation interval, rotate the Gitea token and webhook secret once as a drill. |

### P1 – cleanup and operations

| # | Item | Why / next step |
|---|---|---|
| 8 | Close the rollback window | Decide a date (e.g. 2 weeks). Then remove `/srv/fischer-portal-prod/staging-*`, old host releases and the disabled `bestellportal` vhost. Keep the pre-cutover backup longer. |
| 9 | Decide the `bestellung` alias | It currently 301-redirects to `/bestellung/`. Confirm that is permanent or give it its own vhost/application. |
| 10 | Verify the System page in the browser | The JSON is correct, but the rendered page has not been checked with a logged-in user. |
| 11 | Enable 2FA in Gitea/Coolify | Recommended for both admin surfaces; store recovery codes in the password manager. |
| 12 | Clean up the old Coolify compose service | The old stopped service (`khn9…`) can go once the rollback path is no longer needed. |
| 13 | PR preview decision | Previews are intentionally disabled for the stateful compose app; either document that as final or build a separate stateless preview app. |
| 14 | TEST wildcard DNS/TLS | `*.servicetest.richard-fischer.de` is still missing in Netcup. It does not affect PROD, but blocks clean HTTPS for `coolify.`, `gitea.` and `uptime.`. |

### P2 – improvements

| # | Item | Next step |
|---|---|---|
| 15 | Alert on deploy failure | Send the receiver/deploy failure to the same notification channel as the uptime monitors. |
| 16 | Monitor DB and invoice service | Add an internal check for MariaDB and `:8090/status`, not only the public page. |
| 17 | Backup growth/retention review | Current store is 502 MB and grows ~87 MB/day; confirm 30 days is the right retention and watch disk. |
| 18 | Document the rollback window | Add the chosen date and owner to the roadmap so cleanup is not forgotten. |

---

## 10. Rollback state

| Path | State |
|---|---|
| `fischer-portal-app:previous` | last pre-deploy image on PROD |
| Compose project | `fischer-portal-prod` |
| Pre-cutover backup | `/root/fischer-pre-prod-infra-20261207-005211` |
| Old host services | installed, disabled, inactive |
| Old nginx vhost | `/etc/nginx/sites-available/bestellportal`, disabled |
| Staging data | `/srv/fischer-portal-prod/staging-*`, stopped |

A full rollback is possible but requires copying post-cutover database writes back to the host DB.

---

## 11. Artifacts and commits

| Artifact | Location |
|---|---|
| PROD cutover report | `docs/setup-report-2026-12-07-prod.md` |
| PROD runbook | `docs-site/docs/operations/production.md` |
| Command cheatsheet | `docs-site/docs/operations/cheatsheet.md` |
| Compose / nginx / receiver templates | `deploy/prod/` |
| This report | `docs/reports/2026-12-07-prod-status.md` |
| Screenshots | `docs/reports/2026-12-07-prod/screenshots/` |
| Screenshot capture code | `docs/reports/2026-12-07-prod/capture-service-screenshots.mjs` + wrapper + README |
| Portal capture code | `docs/reports/2026-12-07-prod/capture-portal-screenshots.mjs` |

Relevant commits:

- `91b9426` – `feat(prod): cut over portal to compose and add main-to-prod pipeline`
- `1c4a146` – `docs: add operating commands and access cheatsheet`
- Portal `main` `493d35b` – remove production pipeline test marker
- Portal `develop` `ae30ccd` – configurable `cookie_secure` for staging

---

## 12. Quick reference

```bash
# public checks
curl -sS -o /dev/null -w '%{http_code}\n' https://service.richard-fischer.de/
curl -sS -o /dev/null -w '%{http_code} %{redirect_url}\n' https://bestellung.richard-fischer.de/

# deploy and watch
ssh fadmin@62.83.133.82 'sudo /usr/local/sbin/fischer-prod-deploy'
ssh fadmin@62.83.133.82 'sudo journalctl -u fischer-prod-webhook -f'

# PROD containers and DB
ssh fadmin@159.195.210.155 'sudo docker ps --format "{{.Names}}\t{{.Status}}" | grep fischer-portal-prod'

# on PROD
DB=$(sudo docker ps -q --filter label=com.docker.compose.project=fischer-portal-prod \
  --filter label=com.docker.compose.service=db)
sudo docker exec "$DB" sh -c \
  'mariadb -uroot -p"$MARIADB_ROOT_PASSWORD" -N bestellportal -e "SHOW TABLES"' | wc -l

# backups and timers
ssh fadmin@159.195.210.155 'sudo /usr/local/sbin/backup-mariadb.sh'
ssh fadmin@159.195.210.155 'sudo systemctl list-timers backup-mariadb.timer portal-status.timer'
```

More commands: [Kommandos & Zugänge](../docs-site/docs/operations/cheatsheet.md).
