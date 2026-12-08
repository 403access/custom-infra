---
sidebar_position: 7
title: Roadmap
description: "High-Level-Roadmap und offene Punkte nach der TEST-/PROD-Migration."
---

# Roadmap

Die Roadmap ist versioniert im Repository. Die ausführliche, maßgebliche Checkliste steht in
[`docs/roadmap/07-open-items.md`](https://github.com/403access/custom-infra/blob/main/docs/roadmap/07-open-items.md).
Der aktuelle Betriebsstand ist auf der [Statusseite](status) zusammengefasst.

## High-Level-Tasks

| # | Task | Status |
|---|---|---|
| 1 | Projektfundament & Konfiguration | erledigt |
| 2 | Minimaler Plattform-Stack | erledigt |
| 3 | Integrationen & Orchestrierung | erledigt |
| 4 | Teststrategie | erledigt |
| 5 | Dokumentation & Visualisierungen | erledigt |
| 6 | Betrieb & Härtung | erledigt |
| 7 | Offene Punkte nach der TEST-/PROD-Migration | in Arbeit |

Die Sub-Roadmaps liegen unter
[`docs/roadmap/`](https://github.com/403access/custom-infra/tree/main/docs/roadmap):

- [01 – Foundation](https://github.com/403access/custom-infra/blob/main/docs/roadmap/01-foundation.md)
- [02 – Plattform-Stack](https://github.com/403access/custom-infra/blob/main/docs/roadmap/02-platform-stack.md)
- [03 – Integrationen](https://github.com/403access/custom-infra/blob/main/docs/roadmap/03-integrations.md)
- [04 – Testing](https://github.com/403access/custom-infra/blob/main/docs/roadmap/04-testing.md)
- [05 – Dokumentation](https://github.com/403access/custom-infra/blob/main/docs/roadmap/05-documentation.md)
- [06 – Betrieb](https://github.com/403access/custom-infra/blob/main/docs/roadmap/06-operations.md)
- [07 – Offene Punkte](https://github.com/403access/custom-infra/blob/main/docs/roadmap/07-open-items.md)

## Offene Punkte (Kurzfassung)

Erledigt am 07.12.2026: Wildcard-DNS `*.servicetest…` und TLS für `gitea.`, `coolify.` und
`uptime.` (Zertifikat bis 2027-03-07). Am 08.12.2026 wurden die Backups an den
Netcup-Administrator übergeben.

1. Echten Login und echte Rechnungserzeugung auf PROD testen.
2. Backups sind geklärt: Der Netcup-Administrator sichert beide Server auf Provider-Ebene; das
   Projekt betreibt keine eigenen Backup-Skripte oder Timer mehr ([Backup](operations/backup)).
3. Uptime-Kuma-Mail-Alert einrichten (`deploy/ops/configure-smtp.sh`, siehe
   [E-Mail / SMTP](operations/email)) und Testalarm senden – die Monitore
   sind bereits 5/5 grün.
4. Security-Check-Warnungen beheben: öffentliche Admin-Ports `2222/3000/3001/8000` sowie
   `6001/6002/8088/8099` einschränken oder bewusst dokumentieren.
5. PROD-Reboot und DB-Migrationsprozess testen.
6. PR-Vorschauen sind aktiv (receiver-basiert, HTTP-01 pro Preview); nach Änderungen am Receiver/Router einen Test-PR fahren.
7. 2FA in Coolify/Gitea aktivieren, Secrets im Passwortmanager ablegen und Rollback-Fenster
   terminieren.

## Leitplanken

1. TEST und PROD bleiben getrennte Server.
2. PROD wird ausschließlich von intern aus provisioniert; App-Deploys laufen über Receiver und
   Coolify.
3. Ein Befehl pro Umgebung, ein Befehl für beide.
4. Keine Secrets im Repository.
5. Jeder Workflow in der Doku hat einen Test.
