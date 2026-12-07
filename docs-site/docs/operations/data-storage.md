---
sidebar_position: 11
title: Datenhaltung & Datenfluss
description: "Wie das Fischer Portal Daten entgegennimmt, speichert und ausliefert – vor und nach der Container-Migration."
---

# Datenhaltung & Datenfluss

Wie das Fischer Portal Daten entgegennimmt, speichert und ausliefert — vor und nach der
Container-Migration. Der Anwendungscode ist unverändert; geändert haben sich Datenbank-Runtime,
Konfigurationsquelle und Deployment-Pfad.

Englische Fassung:
[`docs/data-storage.md`](https://github.com/403access/custom-infra/blob/main/docs/data-storage.md).

## Überblick

| | Vorher (Legacy-PROD) | Nachher PROD | Nachher TEST |
|---|---|---|---|
| Code | Release-Verzeichnis + `current`-Symlink | Image `fischer-portal-app:prod` | Coolify-Image aus `develop` |
| Web-Einstieg | Host-nginx → PHP-FPM-Socket | Host-nginx → `127.0.0.1:8088` → App-Container | Host-nginx → Coolify-App |
| PHP / nginx | Host-Dienste | Im App-Container | Im App-Container |
| Datenbank | Host-MariaDB | MariaDB-11.4-Container | MariaDB-11.4-Container |
| DB-Daten | `/var/lib/mysql` | `/srv/fischer-portal-prod/live-db` | `/srv/fischer-portal-stack/db` |
| DB-Zugriff | Unix-Socket | Docker-Netz `db:3306` | Docker-Netz `db:3306` |
| Dateien | `/var/lib/bestellportal` | Gleicher Pfad, Bind-Mount | Gleicher Pfad, Bind-Mount |
| Konfiguration | Statische `config.php` | Env → generierte `config.php` | Env → generierte `config.php` |
| Sessions | Host-Session-Verzeichnis | Bind-Mount auf Host | Bind-Mount auf Host |
| Rechnungsdienst | systemd-Unit | Im App-Container | Im App-Container |
| Backups | Host-DB + Datei-Tars | Container-DB + Datei-Tars | `portal-backup`-Bundle |

## Vor der Infrastruktur-Änderung

```text
Browser
  │ HTTPS
  ▼
Host-nginx :443
  │ fastcgi unix:/run/php/bestellportal.sock
  ▼
Host-PHP-FPM 8.4  ──►  Host-MariaDB (Socket /run/mysqld/mysqld.sock)
  │                         └─ /var/lib/mysql
  ├──► /var/lib/bestellportal/{bilder,dokumente,rechnungen,sessions,status}
  └──► 127.0.0.1:8090  Node-Rechnungsdienst
                         └──► PDF/XML-Dateien + MariaDB-Zeilen
```

| Bereich | Vorher |
|---|---|
| Code | `/srv/bestellportal/releases/<zeitstempel>/`, aktiviert über den `current`-Symlink |
| Web/PHP | Host-nginx + `php8.4-fpm`, Pool `bestellportal`, Socket `/run/php/bestellportal.sock` |
| Datenbank | Host-MariaDB, Datenbank `bestellportal`, Unix-Socket `/run/mysqld/mysqld.sock` |
| DB-Datenverzeichnis | `/var/lib/mysql` (ca. 150 MB inkl. Systemdatenbanken) |
| Logische DB-Größe | Wenige MB; der Cutover-Dump war ca. 28 KB gzip |
| Dateien | `/var/lib/bestellportal/` |
| Sessions | `/var/lib/bestellportal/sessions` über `php_admin_value[session.save_path]` |
| Konfiguration | `/srv/bestellportal/config.php` (außerhalb des Webroots), gelesen von `src/lib.php` |
| Konfigurationsinhalt | `db_dsn`, `db_user`, `db_pass`, `sender`, Session-/Login-Grenzen |
| DB-Verbindung | `mysql:unix_socket=/run/mysqld/mysqld.sock;dbname=bestellportal;charset=utf8mb4` |
| Rechnungsdienst | systemd-Unit `fischer-rechnung`, `127.0.0.1:8090` |
| Prüfdienste | `fischer-pruefer-zugferd`, `fischer-pruefer-xrechnung` |
| Status-Seite | `portal-status.py` las systemd, Platte und Backups, schrieb `status/system.json` |
| Backups | `backup-mariadb.sh` dumpte die Host-DB und tarnte die Dateiordner nach `/var/backups/mariadb`, Timer 01:30, 30 Läufe |
| Deployment | Release-Verzeichnis + `current`-Symlink; Host-Dienste neu starten |

### Dateispeicher

| Pfad | Inhalt | Aktuelle PROD-Größe |
|---|---|---:|
| `/var/lib/bestellportal/bilder` | Bilder, Artikelphotos | ~1,4 MB |
| `/var/lib/bestellportal/dokumente` | Unterlagen und Fotos | ~88 MB |
| `/var/lib/bestellportal/rechnungen` | Erzeugte Rechnungs-PDFs/XML | ~260 KB |
| `/var/lib/bestellportal/sessions` | PHP-Session-Dateien | ~1,7 MB |
| `/var/lib/bestellportal/status` | `system.json` für die System-Seite | ~8 KB |

Die MariaDB hat **78 Tabellen**, grob gruppiert:

- Konten und Zugriff: `users`, `user_cockpits`, `user_passkeys`, `mitarbeiter`, `login_attempts`
- Stammdaten: `lager`, `filialen`, `artikel`, `kategorien`, `lieferanten`, `re_mandanten`
- Bestellung/Bestand: `orders`, `order_items`, `lieferscheine`, `bestand`, `bewegungen`
- Cockpits: `hg_*` (Heißgetränke), `en_*` (Energie), `sg_*` (Spielhalle gold/Unterlagen),
  `sm_*` (Schäden), `sp_*` (Spielerschutz), `pe_*` (Personal), `re_*` (Rechnungen)

### Wie Daten hineinkommen

- Webformulare und `/api/*` schreiben relationale Zeilen und Dateien.
- Uploads landen in `/var/lib/bestellportal/dokumente` oder `bilder`; Metadaten/Referenzen in MariaDB.
- Rechnungserzeugung: PHP ruft den Node-Rechnungsdienst; der schreibt PDF/XML nach `rechnungen/`
  und Rechnungszeilen in MariaDB.
- Massenimporte: `bin/seed.php`, `bin/artikel-import.php`, `bin/bilder-import.php`,
  `bin/unterlagen-import.php`.
- Sessions und `status/system.json` sind Laufzeitdaten, keine Benutzereingaben.

## Was der Cutover bewegt hat

Nur die Datenbank wurde in einen neuen Container kopiert:

1. Frischer `mariadb-dump` der Live-Host-DB.
2. Dump nach `/srv/fischer-portal-prod/live-db-init/bestellportal.sql.gz`.
3. MariaDB-11.4-Container initialisiert `/srv/fischer-portal-prod/live-db` aus diesem Dump.
4. `/var/lib/bestellportal` wurde **nicht kopiert** — der Pfad blieb bestehen und wird in den
   App-Container bind-gemountet.
5. Alte Host-DB, alter Release-Baum und alter nginx-Vhost bleiben installiert, aber deaktiviert
   (Rollback-Pfad).

Deshalb behalten Dokumente, Bilder und Rechnungen ihre Pfade, Rechte und Zeitstempel.

## Nach der Infrastruktur-Änderung — PROD

```text
Browser
  │ HTTPS
  ▼
Host-nginx :443
  │ proxy_pass 127.0.0.1:8088
  ▼
fischer-portal-prod-app-1
  ├─ nginx + PHP-FPM + Node-Rechnung + Java-Prüfer
  ├─ DB_HOST=db:3306 ──► fischer-portal-prod-db-1 (MariaDB 11.4)
  │                           └─ Bind: /srv/fischer-portal-prod/live-db → /var/lib/mysql
  └─ Bind: /var/lib/bestellportal → /var/lib/bestellportal
```

| Bereich | Nachher (PROD) |
|---|---|
| Code | Image `fischer-portal-app:prod`, auf TEST aus Gitea `main` gebaut; PROD baut nicht |
| Web/PHP | Im App-Container; Host-nginx ist nur Edge-Proxy |
| Datenbank | `mariadb:11.4`-Container, Datenbank `bestellportal` |
| DB-Zugriff | Docker-Netz: `DB_HOST=db`, `DB_PORT=3306`; kein Host-MySQL-Port exponiert |
| DB-Daten | `/srv/fischer-portal-prod/live-db`, gemountet auf `/var/lib/mysql` |
| Initialer DB-Inhalt | `/srv/fischer-portal-prod/live-db-init/bestellportal.sql.gz` |
| Dateien | Gleiche Host-Pfade `/var/lib/bestellportal/...`, in den App-Container gemountet |
| Sessions | `/var/lib/bestellportal/sessions`, Bind-Mount; übersteht Container-Neustarts |
| Konfiguration | Beim Container-Start nach `/srv/bestellportal/config.php` im Container gerendert |
| Konfigurationsquelle | `/srv/fischer-portal-prod/live.env` (Modus 0600) auf dem Host |
| DB-Verbindung | `mysql:host=db;port=3306;dbname=bestellportal;charset=utf8mb4` |
| Rechnungsdienst | Im App-Container, `127.0.0.1:8090` |
| Status-Daten | Container-aware `portal-status.py` liest Docker-Container und schreibt `status/system.json` |
| Backups | `backup-mariadb.sh` dumpet die DB per `docker exec` und tarnt Geschäftsdateien nach `/var/backups/mariadb`, Timer 01:30 |
| Deployment | Gitea `main` → Webhook → Build auf TEST → Image-Transfer → App-Container-Neustart; DB/Dateien unberührt |

### Laufzeit-Konfiguration

`/srv/fischer-portal-prod/live.env` enthält:

```text
DB_HOST=db
DB_NAME=bestellportal
DB_USER=bestellportal
DB_PASSWORD=...
TESTSYSTEM=false
COOKIE_SECURE=true
```

Der Container-Entrypoint schreibt daraus im Container:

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

Der Code sieht keinen Host-Socket und liest kein Passwort aus Git. Das DB-Passwort steht in
`live.env` auf dem Host und in der generierten Config im Container.

### Anfrage- und Schreibpfad auf PROD

```text
Login / Formular / API
  → Host-nginx :443
  → App-Container :80
  → PHP-FPM
  → MariaDB-Container db:3306
  → Antwort

Upload / Rechnung
  → PHP schreibt /var/lib/bestellportal/...
  → Rechnungsdienst schreibt PDF/XML
  → MariaDB-Zeilen referenzieren die Dateien
```

Weil `/var/lib/bestellportal` ein Host-Bind-Mount ist, sind die Dateien sofort auf dem Host sichtbar
und können ohne Container-Zugriff gesichert werden.

## Nach der Infrastruktur-Änderung — TEST

TEST nutzt dasselbe Container-Muster, aber über Coolify und Gitea `develop`:

| Bereich | TEST |
|---|---|
| Code | Coolify-App `Fischer Portal (Git)`, Branch `develop`, Image von Coolify gebaut |
| DB-Daten | `/srv/fischer-portal-stack/db`, gemountet auf `/var/lib/mysql` |
| Initialer DB-Inhalt | `/srv/fischer-portal-stack/db-init` |
| Dateien | `/var/lib/bestellportal` auf TEST |
| Konfiguration | Coolify-Environment, `TESTSYSTEM=true` |
| Backups | `portal-backup.timer` → `/var/backups/portal/<zeitstempel>/` mit `db.sql.gz`, `files.tar.gz`, `service.tar.gz`, `SHA256SUMS`, Aufbewahrung 7 |
| PR-Previews | `/srv/fischer-portal-stack/db-pr-<ID>` und `/var/lib/bestellportal-pr-<ID>`, isoliert und wegwerfbar |
| Legacy-Backup | `backup-mariadb.timer` existiert noch, aber die Host-MariaDB ist deaktiviert; es entstehen nur noch Datei-Archive, kein DB-Dump |

Das TEST-Portal hat eine eigene Kopie von Datenbank und Dateien. Es teilt nichts mit PROD.

## Wichtige Konsequenzen und offene Risiken

1. **Die Geschäftsdaten hängen weiter am Host.** Die DB liegt in einem Host-Bind-Mount, die Dateien
   in `/var/lib/bestellportal`. Ohne Offsite-Kopie geht beides mit dem Host verloren.
2. **DB und Dateien sind getrennte Speicher.** Die Rechnungserzeugung schreibt eine DB-Zeile und
   eine PDF/XML-Datei. Das Backup dumpet die DB und tarnt die Dateien nacheinander; ein Schreibvorgang
   während des Backups kann die beiden Stände leicht auseinanderlaufen lassen.
3. **Noch kein Offsite-Backup.** PROD-Backups liegen nur in `/var/backups/mariadb` auf demselben Host.
4. **Der Cutover-Seed bleibt liegen.** `/srv/fischer-portal-prod/live-db-init/bestellportal.sql.gz`
   und das Pre-Cutover-Backup enthalten vollständige Geschäftsdaten. Sie sind Modus 0600, sollten
   aber nach dem Rollback-Fenster entfernt oder besonders geschützt werden.
5. **Die alte Host-DB existiert noch.** `/var/lib/mysql` und der deaktivierte Host-Stack sind der
   Rollback-Pfad. Neue Schreibvorgänge nach dem Cutover liegen nur in der Container-DB.
6. **Kein DB-Migrationsschritt im Deploy.** Die Pipeline startet nur den App-Container neu und legt
   auch keinen Pre-Deploy-Dump an; ein künftiges Release mit Schemaänderungen braucht einen
   dokumentierten Migrationsablauf. Ablauf und Datenverhalten beim `main`-Merge:
   [Push bis Deploy](../workflows/push-to-deploy).
7. **Die TEST-Statusseite ist irreführend.** Sie prüft noch Host-systemd-Dienste, daher erscheinen
   DB/PHP/Rechnungsdienst als `inactive`; PROD nutzt das container-aware Skript.

## Prüfen

```bash
# PROD-Mounts und Container
sudo docker inspect fischer-portal-prod-app-1 \
  --format '{{range .Mounts}}{{.Source}} -> {{.Destination}}{{println}}{{end}}'
sudo docker inspect fischer-portal-prod-db-1 \
  --format '{{range .Mounts}}{{.Source}} -> {{.Destination}}{{println}}{{end}}'

# Dateidaten
sudo du -sh /var/lib/bestellportal/*

# DB-Tabellen und Größe
DB=$(sudo docker ps -q --filter label=com.docker.compose.project=fischer-portal-prod \
  --filter label=com.docker.compose.service=db)
sudo docker exec "$DB" sh -c \
  'mariadb -uroot -p"$MARIADB_ROOT_PASSWORD" -N bestellportal -e "SHOW TABLES"' | wc -l

# Backups
sudo ls -lh /var/backups/mariadb | tail
```

## Weiterführend

- [Architektur](../architecture)
- [Produktion (PROD)](production)
- [Kommandos & Zugänge](cheatsheet)
- [Offene Punkte](https://github.com/403access/custom-infra/blob/main/docs/roadmap/07-open-items.md)
