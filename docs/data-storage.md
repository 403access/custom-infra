# Data storage and data flow

How the Fischer Portal receives, stores and serves its data — before and after the container
migration. The application code is unchanged; the database runtime, configuration source and
deployment path changed.

## At a glance

| | Before (legacy PROD) | After PROD | After TEST |
|---|---|---|---|
| Code | Release directory + `current` symlink | Image `fischer-portal-app:prod` | Coolify image from `develop` |
| Web entry | Host nginx → PHP-FPM socket | Host nginx → `127.0.0.1:8088` → app container | Host nginx → Coolify app |
| PHP / nginx | Host services | Inside the app container | Inside the app container |
| Database | Host MariaDB | MariaDB 11.4 container | MariaDB 11.4 container |
| DB data | `/var/lib/mysql` | `/srv/fischer-portal-prod/live-db` | `/srv/fischer-portal-stack/db` |
| DB access | Unix socket | `db:3306` Docker network | `db:3306` Docker network |
| Files | `/var/lib/bestellportal` | Same path, bind-mounted | Same path, bind-mounted |
| Config | Static `config.php` | Env → generated `config.php` | Env → generated `config.php` |
| Sessions | Host session directory | Bind-mounted host session directory | Bind-mounted host session directory |
| Invoice service | systemd unit | Inside the app container | Inside the app container |
| Backups | Host DB + file tars | Container DB + file tars | `portal-backup` bundle |

## Before the infrastructure change

```text
Browser
  │ HTTPS
  ▼
host nginx :443
  │ fastcgi unix:/run/php/bestellportal.sock
  ▼
host PHP-FPM 8.4  ──►  host MariaDB (socket /run/mysqld/mysqld.sock)
  │                         └─ /var/lib/mysql
  ├──► /var/lib/bestellportal/{bilder,dokumente,rechnungen,sessions,status}
  └──► 127.0.0.1:8090  Node invoice service
                         └──► PDF/XML files + MariaDB rows
```

| Area | Before |
|---|---|
| Code | `/srv/bestellportal/releases/<timestamp>/`, activated through the `current` symlink |
| Web server / PHP | Host nginx + `php8.4-fpm`, pool `bestellportal`, socket `/run/php/bestellportal.sock` |
| Database | Host MariaDB, database `bestellportal`, Unix socket `/run/mysqld/mysqld.sock` |
| DB data directory | `/var/lib/mysql` (about 150 MB including system databases) |
| Logical DB size | A few MB; the cutover dump was about 28 KB gzipped |
| File data | `/var/lib/bestellportal/` |
| Sessions | `/var/lib/bestellportal/sessions` via `php_admin_value[session.save_path]` |
| Config | `/srv/bestellportal/config.php` (outside the webroot), read by `src/lib.php` |
| Config contents | `db_dsn`, `db_user`, `db_pass`, `sender`, session/login limits |
| DB connection | `mysql:unix_socket=/run/mysqld/mysqld.sock;dbname=bestellportal;charset=utf8mb4` |
| Invoice service | systemd unit `fischer-rechnung`, `127.0.0.1:8090` |
| Validators | systemd units `fischer-pruefer-zugferd`, `fischer-pruefer-xrechnung` |
| Status page data | `portal-status.py` read systemd, disk and backups, wrote `status/system.json` |
| Backups | `backup-mariadb.sh` dumped the host DB and tarred the file directories into `/var/backups/mariadb`, timer at 01:30, 30 runs |
| Deploy | Release directory + `current` symlink; host services restarted |

### File storage layout

| Path | Content | Current PROD size |
|---|---|---:|
| `/var/lib/bestellportal/bilder` | Images, article photos | ~1.4 MB |
| `/var/lib/bestellportal/dokumente` | Documents and photos | ~88 MB |
| `/var/lib/bestellportal/rechnungen` | Generated invoice PDFs/XML | ~260 KB |
| `/var/lib/bestellportal/sessions` | PHP session files | ~1.7 MB |
| `/var/lib/bestellportal/status` | `system.json` for the System page | ~8 KB |

The MariaDB database has **78 tables**, grouped roughly as:

- accounts and access: `users`, `user_cockpits`, `user_passkeys`, `mitarbeiter`, `login_attempts`
- master data: `lager`, `filialen`, `artikel`, `kategorien`, `lieferanten`, `re_mandanten`
- ordering/stock: `orders`, `order_items`, `lieferscheine`, `bestand`, `bewegungen`
- cockpits: `hg_*` (Heißgetränke), `en_*` (Energie), `sg_*` (Spielhalle gold/Unterlagen),
  `sm_*` (Schäden), `sp_*` (Spielerschutz), `pe_*` (Personal), `re_*` (Rechnungen)

### How data gets in

- Web forms and `/api/*` endpoints write relational rows and files.
- Uploads go to `/var/lib/bestellportal/dokumente` or `bilder`; metadata/references go to MariaDB.
- Invoice creation: PHP calls the Node invoice service, which writes PDF/XML to `rechnungen/` and
  stores invoice rows in MariaDB.
- Bulk imports: `bin/seed.php`, `bin/artikel-import.php`, `bin/bilder-import.php`,
  `bin/unterlagen-import.php`.
- Sessions and `status/system.json` are generated runtime data, not user input.

## What the cutover moved

Only the database was copied into a new container:

1. Fresh `mariadb-dump` of the live host DB.
2. Dump placed at `/srv/fischer-portal-prod/live-db-init/bestellportal.sql.gz`.
3. MariaDB 11.4 container initialized `/srv/fischer-portal-prod/live-db` from that dump.
4. `/var/lib/bestellportal` was **not copied** — it stayed in place and is bind-mounted into the
   app container.
5. The old host DB, old release tree and old nginx vhost were left installed but disabled for
   rollback.

That is why documents, images and invoices retained their paths, permissions and timestamps.

## After the infrastructure change — PROD

```text
Browser
  │ HTTPS
  ▼
host nginx :443
  │ proxy_pass 127.0.0.1:8088
  ▼
fischer-portal-prod-app-1
  ├─ nginx + PHP-FPM + Node invoice + Java validators
  ├─ DB_HOST=db:3306 ──► fischer-portal-prod-db-1 (MariaDB 11.4)
  │                           └─ bind: /srv/fischer-portal-prod/live-db → /var/lib/mysql
  └─ bind: /var/lib/bestellportal → /var/lib/bestellportal
```

| Area | After (PROD) |
|---|---|
| Code | Docker image `fischer-portal-app:prod`, built on TEST from Gitea `main`; PROD does not build |
| Web server / PHP | Inside the app container; host nginx is only the edge proxy |
| Database | `mariadb:11.4` container, database `bestellportal` |
| DB access | Docker network: `DB_HOST=db`, `DB_PORT=3306`; no host MySQL port exposed |
| DB data | `/srv/fischer-portal-prod/live-db` bind-mounted to `/var/lib/mysql` |
| Initial DB content | `/srv/fischer-portal-prod/live-db-init/bestellportal.sql.gz` |
| File data | Same host paths `/var/lib/bestellportal/...`, bind-mounted into the app |
| Sessions | `/var/lib/bestellportal/sessions`, bind-mounted; survives container restarts |
| Config | Rendered at container start into `/srv/bestellportal/config.php` inside the container |
| Config source | `/srv/fischer-portal-prod/live.env` (mode 0600) on the host |
| DB connection | `mysql:host=db;port=3306;dbname=bestellportal;charset=utf8mb4` |
| Invoice service | Inside the app container, `127.0.0.1:8090` |
| Status data | Container-aware `portal-status.py` reads Docker containers and writes `status/system.json` |
| Backups | `backup-mariadb.sh` dumps the DB via `docker exec` and tars business files into `/var/backups/mariadb`, timer at 01:30 |
| Deploy | Gitea `main` → webhook → build on TEST → image transfer → app container restart; DB/files untouched |

### Runtime config generation

`/srv/fischer-portal-prod/live.env` contains the environment values:

```text
DB_HOST=db
DB_NAME=bestellportal
DB_USER=bestellportal
DB_PASSWORD=...
TESTSYSTEM=false
COOKIE_SECURE=true
```

The container entrypoint writes this inside the container:

```php
'db_dsn'  => 'mysql:host=db;port=3306;dbname=bestellportal;charset=utf8mb4',
'db_user' => 'bestellportal',
'db_pass' => '...',
'dok_dir' => '/var/lib/bestellportal/dokumente',
'bild_dir' => '/var/lib/bestellportal/bilder',
'rechnung_dir' => '/var/lib/bestellportal/rechnungen',
'status_dir' => '/var/lib/bestellportal/status',
'rechnung_dienst' => 'http://127.0.0.1:8090',
'testsystem' => false,
'cookie_secure' => true,
```

The code never sees a host socket and never reads a Git-stored password. The DB password exists in
`live.env` on the host and in the generated config inside the container.

### Request and write path on PROD

```text
login / form / API
  → host nginx :443
  → app container :80
  → PHP-FPM
  → MariaDB container db:3306
  → response

upload / invoice
  → PHP writes /var/lib/bestellportal/...
  → invoice service writes PDF/XML
  → MariaDB rows reference the files
```

Because `/var/lib/bestellportal` is a host bind mount, the files are immediately visible on the host
and can be backed up without entering the container.

## After the infrastructure change — TEST

TEST uses the same container pattern, but via Coolify and Gitea `develop`:

| Area | TEST |
|---|---|
| Code | Coolify app `Fischer Portal (Git)`, branch `develop`, image built by Coolify |
| DB data | `/srv/fischer-portal-stack/db` bind-mounted to `/var/lib/mysql` |
| Initial DB content | `/srv/fischer-portal-stack/db-init` |
| File data | `/var/lib/bestellportal` on TEST |
| Config | Coolify environment, `TESTSYSTEM=true` |
| Backups | `portal-backup.timer` → `/var/backups/portal/<timestamp>/` with `db.sql.gz`, `files.tar.gz`, `service.tar.gz`, `SHA256SUMS`, retention 7 |
| PR previews | `/srv/fischer-portal-stack/db-pr-<id>` and `/var/lib/bestellportal-pr-<id>`, isolated and disposable |
| Legacy backup | `backup-mariadb.timer` still exists but the host MariaDB is disabled; it now only produces file archives, not a DB dump |

The TEST portal has its own copy of the database and files. It is not shared with PROD.

## Important consequences and remaining risks

1. **Business data is still host-bound.** The database lives in a host bind mount and the files in
   `/var/lib/bestellportal`. Losing the host loses both unless the backup is copied offsite.
2. **DB and files are separate stores.** Invoice creation writes a DB row and a PDF/XML file. The
   backup dumps the DB and tars the files sequentially, so a write during the backup can make the
   two slightly inconsistent.
3. **No offsite backup yet.** PROD backups are still only in `/var/backups/mariadb` on the same host.
4. **The cutover seed dump remains.** `/srv/fischer-portal-prod/live-db-init/bestellportal.sql.gz`
   and the pre-cutover backup contain full business data. They are mode 0600 but should be
   removed/protected after the rollback window.
5. **The old host DB still exists.** `/var/lib/mysql` and the disabled host stack are the rollback
   path. New writes after the cutover are only in the container DB.
6. **No DB migration step in the deploy.** The pipeline restarts the app container and does not
   create a pre-deploy dump; a future release with schema changes needs a documented migration
   procedure. The current flow and data behaviour are documented in
   [Push bis Deploy](https://403access.github.io/custom-infra/docs/workflows/push-to-deploy).
7. **TEST status page is misleading.** It still checks host systemd services, so the containerized
   DB/PHP/invoice services show as `inactive`; PROD uses the container-aware script.

## How to inspect

```bash
# PROD mounts and containers
sudo docker inspect fischer-portal-prod-app-1 \
  --format '{{range .Mounts}}{{.Source}} -> {{.Destination}}{{println}}{{end}}'
sudo docker inspect fischer-portal-prod-db-1 \
  --format '{{range .Mounts}}{{.Source}} -> {{.Destination}}{{println}}{{end}}'

# file data
sudo du -sh /var/lib/bestellportal/*

# DB tables and size
DB=$(sudo docker ps -q --filter label=com.docker.compose.project=fischer-portal-prod \
  --filter label=com.docker.compose.service=db)
sudo docker exec "$DB" sh -c \
  'mariadb -uroot -p"$MARIADB_ROOT_PASSWORD" -N bestellportal -e "SHOW TABLES"' | wc -l

# backups
sudo ls -lh /var/backups/mariadb | tail
```

## Related documentation

- [Architecture](architecture.md)
- [Production runbook](https://github.com/403access/custom-infra/blob/main/docs-site/docs/operations/production.md)
- [PROD setup report](setup-report-2026-12-07-prod.md)
- [Open items](roadmap/07-open-items.md)
