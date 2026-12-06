---
sidebar_position: 6
title: Roadmap
---

# Roadmap

Die Roadmap ist versioniert im Repository:

- High-Level: `docs/roadmap.md`
- Sub-Roadmaps:
  - `docs/roadmap/01-foundation.md`
  - `docs/roadmap/02-platform-stack.md`
  - `docs/roadmap/03-integrations.md`
  - `docs/roadmap/04-testing.md`
  - `docs/roadmap/05-documentation.md`
  - `docs/roadmap/06-operations.md`
  - `docs/roadmap/07-open-items.md`

Jede Sub-Level-Task wurde mit genau einem Commit abgeschlossen. Die Checklisten sind die
maßgebliche Quelle für den Fortschritt.

## Offene Punkte (Test → PROD)

Die ausführliche Checkliste liegt in `docs/roadmap/07-open-items.md`. Kurzfassung:

1. Wildcard-DNS `*.servicetest.richard-fischer.de` in Netcup anlegen (oder drei A-Records) —
   Anleitung: [Wildcard-DNS für servicetest](operations/dns-wildcard) — danach `issue-certs.sh dev`.
2. Portal-Login und echte Rechnungserzeugung mit realen Daten testen.
3. Offsite-Backup (`BACKUP_REMOTE`) konfigurieren und Restore testen.
4. PR-Vorschauen entscheiden bzw. eine separate, zustandslose Preview-App planen.
5. PROD nach Freigabe mit frischem Backup und derselben Verifikation migrieren.

Siehe auch [DNS und TLS](operations/dns-tls),
[Host- und Integrationsänderungen](operations/host-changes). Der Setup-Report liegt im Repository
unter `docs/setup-report-2026-12-06.md`.

## Leitplanken

1. DEV und PROD bleiben getrennte Server.
2. PROD wird ausschließlich von DEV provisioniert.
3. Ein Befehl pro Umgebung, ein Befehl für beide.
4. Keine Secrets im Repository.
5. Jeder Workflow in der Doku hat einen Test.
