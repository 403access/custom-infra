---
sidebar_position: 6
title: Backup & Restore
description: "Backup- und Restore-Ablauf für Plattform und Portal mit Checksummen und Offsite-Kopie."
---

# Backup & Restore

Ein Backup muss **vollständig**, **prüfbar** und **wiederherstellbar** sein. TEST und PROD haben
getrennte Backup-Pfade; gemeinsam sind Checksummen, Retention und ein noch offener Offsite-Schritt.

## Trigger

Ein systemd-Timer oder ein Operator startet das jeweilige Backup-Skript.

## Ablauf

```mermaid
flowchart LR
  Cron[Timer] --> Backup[backup.sh / backup-mariadb.sh]
  Backup --> Dump[DB dump]
  Backup --> Tar[data archive]
  Tar --> Local[Local backup]
  Local --> Offsite[Offsite copy]
  Offsite --> Restore[Restore]
  Restore --> Verify[verify]
```

### TEST: Plattform

1. Coolify-Datenbank wird im laufenden Betrieb gedumpt.
2. Die Dienste werden kurz gestoppt und `/data` konsistent archiviert.
3. Sentry-Volumes werden nur bei aktiviertem Sentry exportiert.
4. Metadaten und `SHA256SUMS` werden geschrieben.
5. Optional wird das Backup per rsync offsite kopiert.
6. Restore spielt Dump und Daten zurück und verifiziert mit `verify`.

### PROD: Portal

1. `backup-mariadb.timer` läuft täglich um 01:30.
2. `backup-mariadb.sh` dumpt die DB über den `db`-Container.
3. `bilder`, `dokumente` und `rechnungen` werden aus `/var/lib/bestellportal` archiviert.
4. 30 Tagesläufe und die letzten 5 Pre-Deploy-Dumps bleiben in `/var/backups/mariadb`.
5. Ein Restore in eine leere Umgebung ist noch nicht getestet.

## Checks

```bash
# TEST: Backup erzeugen
sudo bash deploy/ops/backup.sh

# TEST: Integrität
cd /var/backups/platform/<host>-<timestamp> && sha256sum -c SHA256SUMS

# TEST: Restore in eine leere Umgebung
sudo bash deploy/ops/restore.sh /var/backups/platform/<host>-<timestamp>
bun run verify:dev

# PROD: manuelles Backup und Integrität
sudo /usr/local/sbin/backup-mariadb.sh
sudo ls -lh /var/backups/mariadb | tail -8
sudo gzip -t /var/backups/mariadb/bestellportal_<datum>.sql.gz
```

## Fehlerbilder

| Symptom | Ursache | Lösung |
|---|---|---|
| `not enough space` | Backup-Ziel voll | Ziel ändern oder Retention anpassen |
| `SHA256SUMS` fehlt | Lauf abgebrochen | Backup verwerfen, erneut ausführen |
| Sentry-Events fehlen | Volumes nicht gesichert | Volume-Export prüfen (nur wenn aktiviert) |
| PROD-Dump leer | DB-Container nicht erreichbar | `docker ps`, Compose-Labels prüfen |
| Restore ungetestet | kein leerer Zielhost | Offsite-Ziel plus Restore-Test einplanen |
