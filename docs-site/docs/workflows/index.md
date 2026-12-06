---
sidebar_position: 1
title: Workflows
---

# Workflows

Diese acht Abläufe decken den Alltag der Plattform ab. Jedes Diagramm ist im Manifest
`docs/workflows/manifest.json` registriert und wird von einem eigenen Test validiert.

| Workflow | Frage |
|---|---|
| [Push bis Deploy](push-to-deploy) | Wie kommt ein Commit in den Betrieb? |
| [DEV nach PROD](dev-to-prod) | Wie wird Produktion deployt? |
| [Monitoring & Alarmierung](monitoring-alerting) | Wie merken wir einen Ausfall? |
| [Sentry Error Triage](sentry-error-triage) | Wie wird ein Fehler behoben? |
| [Backup & Restore](backup-restore) | Wie kommen Daten zurück? |
| [Onboarding & Zugriff](onboarding-access) | Wie startet ein neuer Entwickler? |
| [Incident Response](incident-response) | Was tun im Störfall? |
| [Secret-Rotation](secret-rotation) | Wie tauschen wir Secrets? |

## Diagramme testen

```bash
bun test tests/docs
bun test tests/workflows
UPDATE_SNAPSHOTS=1 bun test tests/docs   # nach bewussten Änderungen
```
