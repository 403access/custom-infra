---
sidebar_position: 1
title: Backup
---

# Backup

## Was gesichert wird

| Quelle | Inhalt | Methode |
|---|---|---|
| `/data/gitea` | Repositories, SQLite, LFS | `tar` nach kurzem Stopp |
| `/data/coolify` | Postgres, Redis, Proxy-Zertifikate | `pg_dumpall` + `tar` |
| `/data/uptime-kuma` | SQLite, Uploads | `tar` nach kurzem Stopp |
| Sentry-Volumes `sentry_*` | Postgres, Redis, Kafka, ClickHouse | Volume-Export |
| `/data/.platform` | OAuth-/Webhook-/API-Secrets | `tar` (Modus 0600) |
| Coolify `.env` | `APP_KEY` | separat kopieren |

## Erzeugen

```bash
sudo bash deploy/ops/backup.sh
```

Ergebnis:

```text
/var/backups/platform/<host>-<timestamp>/
  data.tar.gz
  coolify-db.sql.gz
  sentry-volumes.tar.gz
  info.txt
  SHA256SUMS
```

## Prüfen

```bash
cd /var/backups/platform/<host>-<timestamp>
sha256sum -c SHA256SUMS
tar -tzf data.tar.gz | head
```

## Retention

`BACKUP_KEEP` begrenzt die Anzahl lokaler Backups. `BACKUP_REMOTE` kopiert per rsync offsite.
Ein Backup ohne Offsite-Kopie überlebt keinen Diskschaden.

## Restore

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
- Sentry-Superuser und API-Token prüfen.
- Gitea-Repositories und Webhooks stichprobenartig testen.
- Kuma-Monitors auf „aktiv“ prüfen.

## Zeitplan

Beispiel für einen systemd-Timer auf DEV und PROD:

```ini
[Unit]
Description=Platform backup

[Timer]
OnCalendar=*-*-* 02:30:00
Persistent=true

[Install]
WantedBy=timers.target
```

Den Timer nicht in die Stoßzeit von Deployments legen.
