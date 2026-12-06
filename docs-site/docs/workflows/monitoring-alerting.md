---
sidebar_position: 4
title: Monitoring & Alarmierung
---

# Monitoring & Alarmierung

Uptime Kuma läuft außerhalb von Coolify. Fällt Coolify aus, bleibt die Alarmierung intakt.

## Trigger

Ein Timer in Uptime Kuma prüft alle `KUMA_INTERVAL` Sekunden die konfigurierten Monitors.

## Ablauf

```mermaid
flowchart TD
  Kuma[Uptime Kuma] -->|HTTP 60s| Gitea[Gitea health]
  Kuma -->|HTTP 60s| Coolify[Coolify health]
  Kuma -->|HTTP 60s| Sentry[Sentry health]
  Kuma -->|2 retries failed| Alert[Alert]
  Alert -->|SMTP| Mail[Mail relay]
  Mail --> OnCall[On-call]
  Alert --> Dashboard[Kuma dashboard]
```

Monitors:

| Name | Ziel | Typ |
|---|---|---|
| Gitea | `/api/healthz` | HTTP |
| Coolify | `/api/health` | HTTP |
| Coolify realtime | Port 6001 | Port |
| Sentry | `/_health/` | HTTP |
| Sentry login | `/auth/login/` | HTTP |

## Checks

```bash
# Alle Monitors im gewünschten Zustand?
bun run src/cli/plan.ts --env dev | grep kuma

# Kuma erreichbar?
curl -fsS http://127.0.0.1:3001/

# Testmail (falls Mail konfiguriert)
sudo bash tools/test-mail.sh <adresse>
```

## Fehlerbilder

| Symptom | Ursache | Lösung |
|---|---|---|
| Kein Alarm | `MAIL_ALERT_TO` leer | Mail konfigurieren und Apply erneut ausführen |
| Monitor fehlt | neuer Lauf übersprungen | `apply` erneut ausführen (idempotent) |
| Falsch-positiv | interner Health-Endpunkt langsam | Intervall/Timeout anpassen |
