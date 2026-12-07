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

1. Wildcard-DNS `*.servicetest.richard-fischer.de` in Netcup anlegen (oder drei A-Records) und
   `issue-certs.sh dev` ausführen; TLS für `gitea.`, `coolify.` und `uptime.` verifizieren.
2. Echten Login und echte Rechnungserzeugung auf PROD testen.
3. Offsite-Backup nachrüsten und Restore testen: `BACKUP_REMOTE` für das Plattform-Backup;
   TEST-Portal- und PROD-Backup brauchen einen separaten Offsite-Schritt.
4. Uptime-Kuma-Mail-Alert einrichten (SMTP-Auth ergänzen) und Testalarm senden – die Monitore
   sind bereits 5/5 grün.
5. Security-Check-Warnungen beheben: öffentliche Admin-Ports `2222/3000/3001/8000` sowie
   `6001/6002/8088/8099` einschränken oder bewusst dokumentieren.
6. PROD-Reboot und DB-Migrationsprozess testen.
7. PR-Vorschauen entscheiden bzw. eine separate, zustandslose Preview-App planen.
8. 2FA in Coolify/Gitea aktivieren, Secrets im Passwortmanager ablegen und Rollback-Fenster
   terminieren.

## Leitplanken

1. TEST und PROD bleiben getrennte Server.
2. PROD wird ausschließlich von TEST aus provisioniert; App-Deploys laufen über `main`.
3. Ein Befehl pro Umgebung, ein Befehl für beide.
4. Keine Secrets im Repository.
5. Jeder Workflow in der Doku hat einen Test.
