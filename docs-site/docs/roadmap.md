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
   `issue-certs.sh dev` ausführen.
2. Echten Login und echte Rechnungserzeugung auf PROD testen.
3. Offsite-Backup (`BACKUP_REMOTE`) konfigurieren und Restore testen.
4. Uptime-Kuma-Monitore reparieren und einen PROD-Monitor ergänzen.
5. PROD-Reboot und DB-Migrationsprozess testen.
6. PR-Vorschauen entscheiden bzw. eine separate, zustandslose Preview-App planen.
7. 2FA in Coolify/Gitea aktivieren und Secrets im Passwortmanager ablegen.

## Leitplanken

1. TEST und PROD bleiben getrennte Server.
2. PROD wird ausschließlich von TEST aus provisioniert; App-Deploys laufen über `main`.
3. Ein Befehl pro Umgebung, ein Befehl für beide.
4. Keine Secrets im Repository.
5. Jeder Workflow in der Doku hat einen Test.
