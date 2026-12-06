---
sidebar_position: 6
title: Backup & Restore
---

# Backup & Restore

Ein Backup muss **vollständig**, **prüfbar** und **wiederherstellbar** sein. Die Plattform sichert
deshalb Daten, Datenbank-Dump, Metadaten und Checksummen gemeinsam.

## Trigger

Ein Timer oder Operator startet `deploy/ops/backup.sh`.

## Ablauf

```mermaid
flowchart LR
  Cron[Timer] --> Backup[backup.sh]
  Backup --> Dump[Coolify DB dump]
  Backup --> Tar[data archive]
  Tar --> Local[Local backup]
  Local --> Offsite[Offsite copy]
  Offsite --> Restore[Restore]
  Restore --> Verify[verify]
```

1. Coolify-Datenbank wird im laufenden Betrieb gedumpt.
2. Die Dienste werden kurz gestoppt und `/data` konsistent archiviert.
3. Sentry-Volumes werden exportiert.
4. Metadaten und `SHA256SUMS` werden geschrieben.
5. Optional wird das Backup per rsync offsite kopiert.
6. Restore spielt Dump und Daten zurück und verifiziert mit `verify`.

## Checks

```bash
# Backup erzeugen
sudo bash deploy/ops/backup.sh

# Integrität
cd /var/backups/platform/<host>-<timestamp> && sha256sum -c SHA256SUMS

# Restore in eine leere Umgebung
sudo bash deploy/ops/restore.sh /var/backups/platform/<host>-<timestamp>
bun run verify:dev
```

## Fehlerbilder

| Symptom | Ursache | Lösung |
|---|---|---|
| `not enough space` | Backup-Ziel voll | Ziel ändern oder Retention erhöhen |
| `SHA256SUMS` fehlt | Lauf abgebrochen | Backup verwerfen, erneut ausführen |
| Sentry-Events fehlen | Volumes nicht gesichert | Volume-Export prüfen |
