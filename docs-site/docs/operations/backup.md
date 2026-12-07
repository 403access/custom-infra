---
sidebar_position: 1
title: Backup
description: "Backup und Restore für die TEST-Plattform und das PROD-Portal."
---

# Backup

Es gibt zwei getrennte Backup-Pfade: das **Plattform-Backup auf TEST** und das
**Portal-Backup auf PROD**. Ein Backup ohne Offsite-Kopie überlebt keinen Diskschaden; das ist auf
beiden Hosts noch offen.

## TEST: Plattform

| Quelle | Inhalt | Methode |
|---|---|---|
| `/data/gitea` | Repositories, SQLite, LFS | `tar` nach kurzem Stopp |
| `/data/coolify` | Postgres, Redis, Proxy-Zertifikate | `pg_dumpall` + `tar` |
| `/data/uptime-kuma` | SQLite, Uploads | `tar` nach kurzem Stopp |
| Sentry-Volumes `sentry_*` | Postgres, Redis, Kafka, ClickHouse | nur wenn `SENTRY_ENABLED=true` |
| `/data/.platform` | OAuth-/Webhook-/API-Secrets | `tar` (Modus 0600) |
| Coolify `.env` | `APP_KEY` | separat kopieren |

```bash
sudo bash deploy/ops/backup.sh
```

Ergebnis:

```text
/var/backups/platform/servicetest-<timestamp>/
  data.tar.gz
  coolify-db.sql.gz
  sentry-volumes.tar.gz
  info.txt
  SHA256SUMS
```

Prüfen:

```bash
cd /var/backups/platform/<host>-<timestamp>
sha256sum -c SHA256SUMS
tar -tzf data.tar.gz | head
```

Retention: `BACKUP_KEEP` begrenzt die Anzahl lokaler Backups. `BACKUP_REMOTE` kopiert per rsync
offsite. Der systemd-Timer `platform-backup.timer` läuft täglich um 02:30.

## PROD: Fischer Portal

| Was | Wo | Rhythmus |
|---|---|---|
| DB + Dateien | `/var/backups/mariadb` | täglich 01:30 (`backup-mariadb.timer`) |
| Pre-Cutover-Sicherung | `/root/fischer-pre-prod-infra-20261207-005211` | einmalig, aufbewahren |
| Staging-Kopie | `/srv/fischer-portal-prod/staging-*` | nach Cutover gestoppt, Rollback-Fenster |

`backup-mariadb.sh` dumpt die DB über den `db`-Container und packt `bilder`, `dokumente` und
`rechnungen` aus `/var/lib/bestellportal`. Aufbewahrung: 30 Tagesläufe. Im Verzeichnis können
zusätzlich `*_vor-deploy_*`-Dumps aus dem Legacy-Ablauf liegen; der aktuelle App-Deploy erzeugt
keinen eigenen Pre-Deploy-Dump. Alle Dateien sind `0600 root:root`.

```bash
sudo /usr/local/sbin/backup-mariadb.sh
sudo ls -lh /var/backups/mariadb | tail
sudo gzip -t /var/backups/mariadb/bestellportal_<datum>.sql.gz
```

Aktuell wächst `/var/backups/mariadb` um etwa 87 MB pro Lauf. Ein Restore in eine leere Umgebung
ist **noch nicht getestet** und steht in der [Statusliste](../status).

## Restore

### TEST

```bash
# 1. Dienste stoppen
sudo bash deploy/ops/stop.sh

# 2. Daten zurückspielen
sudo bash deploy/ops/restore.sh /var/backups/platform/<host>-<timestamp>

# 3. Starten und verifizieren
sudo bash deploy/ops/start.sh
bun run verify:dev
```

Nach dem Restore:

- Coolify `.env` mit dem gesicherten `APP_KEY` vergleichen.
- Sentry-Superuser und API-Token prüfen (nur wenn aktiviert).
- Gitea-Repositories und Webhooks stichprobenartig testen.
- Kuma-Monitors auf „aktiv“ prüfen.

### PROD

Der PROD-Restore ist im Runbook [Produktion (PROD)](production) beschrieben. Kurzfassung: DB-Dump
in eine neue MariaDB importieren, `live.env` und Volume-Pfade prüfen, Compose-Stack starten und
`127.0.0.1:8088` sowie die öffentliche URL verifizieren.

## Zeitplan

Beispiel für einen systemd-Timer:

```ini
[Unit]
Description=Platform backup

[Timer]
OnCalendar=*-*-* 02:30:00
Persistent=true

[Install]
WantedBy=timers.target
```

Den Timer nicht in die Stoßzeit von Deployments legen. Der PROD-Deploy läuft unabhängig vom
01:30-Backup und erzeugt derzeit **keinen** zusätzlichen Dump. Vor Schema- oder Datenänderungen
deshalb manuell sichern:

```bash
sudo /usr/local/sbin/backup-mariadb.sh
sudo ls -lh /var/backups/mariadb | tail
```
