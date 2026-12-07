---
sidebar_position: 1
title: Backup (Netcup)
description: "Provider-Backup über Netcup: Verantwortung, Ablauf und Restore."
---

# Backup (Netcup)

Backups werden **nicht mehr von diesem Repository** erzeugt. Der Netcup-Administrator sichert
beide Server auf Provider-Ebene. Das Repository enthält daher keine Backup- oder Restore-Skripte,
keine Backup-Timer und keine `BACKUP_*`-Konfiguration.

## Verantwortung

| Thema | Verantwortlich |
|---|---|
| Netcup-Backup einrichten, überwachen und aufbewahren | Netcup-Administrator |
| Restore eines Servers oder einzelner Daten | Netcup-Administrator |
| Anwendungskonsistenz bei Migrationen | Platform-Team, koordiniert mit dem Administrator |
| Verifikation nach einem Restore | Platform-Team |

Rhythmus, Aufbewahrungsdauer und die konkreten Netcup-Funktionen (Server-Backup oder Snapshot)
legt der Administrator fest. Sie sind bewusst nicht Teil dieses Repositories, damit es nur eine
maßgebliche Backup-Quelle gibt.

## Was gesichert wird

Das provider-seitige Backup umfasst den vollständigen Server. Damit sind auch die Daten abgedeckt,
die hier früher lokal gesichert wurden:

- TEST: `/data` mit Gitea, Coolify, Uptime Kuma, Sentry-Volumes und `.platform`-Secrets.
- PROD: Portal-Datenbank-Volume `/srv/fischer-portal-prod/live-db`, `/var/lib/bestellportal`,
  `/srv/bestellportal`, Compose-Dateien, `live.env` und die Host-Konfiguration.

Es gibt keine anwendungsspezifischen Dumps mehr. Für geplante Schemaänderungen oder riskante
Upgrades vorher einen frischen Netcup-Snapshot beim Administrator anfordern und die Anwendung
während des Snapshots nicht schreiben lassen.

## Kein lokales Backup mehr

Entfernt wurden:

- `deploy/ops/backup.sh` und `deploy/ops/restore.sh`
- `deploy/portal/backup-portal.sh` und `deploy/prod/backup-mariadb-container.sh`
- `platform-backup.*` und `portal-backup.*` (systemd)
- `BACKUP_DIR`, `BACKUP_KEEP` und `BACKUP_REMOTE`

`deploy/ops/upgrade.sh` und `deploy/ops/rollback.sh` legen kein Backup mehr an. Vor einem Upgrade
gilt: Netcup-Backup beim Administrator anfordern und den Restore-Weg kennen.

### Altinstallation auf den Hosts entfernen

Auf bereits provisionierten Hosts können die früheren Units noch laufen. Erst nachdem der
Administrator das erste Netcup-Backup bestätigt hat, auf dem jeweiligen Host entfernen:

```bash
# TEST
sudo systemctl disable --now platform-backup.timer portal-backup.timer backup-mariadb.timer
sudo rm -f /etc/systemd/system/platform-backup.service /etc/systemd/system/platform-backup.timer \
  /etc/systemd/system/portal-backup.service /etc/systemd/system/portal-backup.timer \
  /usr/local/sbin/fischer-portal-backup /usr/local/sbin/backup-mariadb.sh
sudo systemctl daemon-reload

# PROD
sudo systemctl disable --now backup-mariadb.timer
sudo rm -f /etc/systemd/system/backup-mariadb.service /etc/systemd/system/backup-mariadb.timer \
  /usr/local/sbin/backup-mariadb.sh
sudo systemctl daemon-reload
```

`systemctl disable --now` schlägt fehl, wenn eine Unit nicht existiert; das ist unkritisch. Die
Verzeichnisse `/var/backups/platform`, `/var/backups/portal` und `/var/backups/mariadb` erst
löschen, wenn ein Netcup-Restore erfolgreich geprobt wurde – sie sind bis dahin die letzte lokale
Kopie.

## Restore

1. Administrator kontaktieren und Host sowie Wiederherstellungspunkt nennen.
2. Der Administrator spielt den Server oder die betroffenen Daten über Netcup zurück.
3. Danach die Umgebung starten und verifizieren:

```bash
# TEST
bun run verify:dev

# PROD
sudo docker compose -f /srv/fischer-portal-prod/docker-compose.yml ps
curl -fsS http://127.0.0.1:8088/ >/dev/null && echo "PROD app OK"
```

Nach dem Restore zusätzlich prüfen:

- TEST: Gitea-Repositories, Webhooks, Coolify-Deployments und Uptime-Kuma-Monitore.
- PROD: Portal-Login, Rechnungserstellung und TLS-Zertifikat.
- Beide: Uhrzeit, DNS und die zuletzt deployte Version.

## Prüfen

Den Netcup-Backup-Status prüft der Administrator im Netcup-CCP. Im Repository und auf den Hosts
gibt es dafür bewusst kein eigenes Dashboard und keinen Timer mehr. Die PROD-Systemseite zeigt
weiterhin Platten-, Datenbank- und Dienststatus, aber keine lokalen Sicherungsläufe.
