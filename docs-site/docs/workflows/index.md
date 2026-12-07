---
sidebar_position: 1
title: Workflows
description: "Die acht dokumentierten Betriebsabläufe der Plattform mit getesteten Mermaid-Diagrammen."
---

# Workflows

Diese acht Abläufe decken den Alltag der Plattform ab. Jedes Diagramm ist im Manifest
`docs/workflows/manifest.json` registriert und wird von einem eigenen Test validiert.

| Workflow | Frage |
|---|---|
| [Push bis Deploy](push-to-deploy) | Wie kommen `develop` und `main` in den Betrieb? |
| [TEST nach PROD](dev-to-prod) | Wie wird Produktion deployt und provisioniert? |
| [Monitoring & Alarmierung](monitoring-alerting) | Wie merken wir einen Ausfall? |
| [Sentry Error Triage](sentry-error-triage) | Wie wird ein Fehler behoben (wenn Sentry aktiv ist)? |
| [Backup & Restore](backup-restore) | Wie kommen Daten zurück? |
| [Onboarding & Zugriff](onboarding-access) | Wie startet ein neuer Entwickler? |
| [Incident Response](incident-response) | Was tun im Störfall? |
| [Secret-Rotation](secret-rotation) | Wie tauschen wir Secrets? |

## Aktuelle Einordnung

- **TEST:** Gitea, Coolify, Uptime Kuma, Deploy-Receiver; Portal auf `develop`.
- **PROD:** Host-nginx, Portal-Compose, MariaDB; Updates über `main`.
- **Sentry:** im Zielbild vorgesehen, aktuell deaktiviert.
- **Monitoring:** Monitore für Gitea/Coolify müssen noch auf die Docker-Bridge umgestellt werden.

## Diagramme testen

```bash
bun test tests/docs
bun test tests/workflows
UPDATE_SNAPSHOTS=1 bun test tests/docs   # nach bewussten Änderungen
```
