---
sidebar_position: 4
title: Monitoring & Alarmierung
description: "Uptime-Kuma-Monitore, Alarmierung und die Reparatur der Monitor-URLs."
---

# Monitoring & Alarmierung

Uptime Kuma läuft außerhalb von Coolify. Fällt Coolify aus, bleibt die Alarmierung intakt.

Die Monitore werden aus dem gewünschten Zustand erzeugt. Sie zeigen deshalb nicht mehr auf
`127.0.0.1` – das wäre im Container der Kuma-Container selbst – sondern auf
`host.docker.internal`, den Docker-Host-Gateway. Der aktuelle Stand ist grün: fünf Monitore online,
inklusive `Portal PROD`. Ein erneutes `apply` aktualisiert auch bereits vorhandene Monitore.

## Trigger

Ein Timer in Uptime Kuma prüft alle `KUMA_INTERVAL` Sekunden die konfigurierten Monitors.

## Ablauf

```mermaid
flowchart TD
  Kuma[Uptime Kuma] -->|HTTP 60s| Gitea[Gitea health]
  Kuma -->|HTTP 60s| Coolify[Coolify health]
  Kuma -->|HTTP 60s| App[Portal der Umgebung]
  Kuma -.->|optional| Sentry[Sentry health]
  Kuma -->|2 retries failed| Alert[Alert]
  Alert -->|SMTP| Mail[Mail relay]
  Mail --> OnCall[On-call]
  Alert --> Dashboard[Kuma dashboard]
```

## Monitors

Jede Umgebung erzeugt ihre eigenen Monitore aus `src/desired/state.ts`. Auf TEST heißt der
Portal-Monitor `Portal TEST`, auf PROD `Portal PROD`. Zusätzliche Ziele kommen über
`KUMA_EXTRA_URLS` (Format `Name=URL`, kommagetrennt) hinzu. Auf TEST ist dort
`Portal PROD=https://service.richard-fischer.de/` gesetzt, damit dieselbe Kuma-Instanz auch das
Produktivportal überwacht.

| Name | Ziel | Typ | Stand |
|---|---|---|---|
| Gitea | `http://host.docker.internal:3000/api/healthz` | HTTP | ok |
| Coolify | `http://host.docker.internal:8000/api/health` | HTTP | ok |
| Coolify realtime | Port 6001 | Port | ok |
| Portal TEST | `https://servicetest.richard-fischer.de/` | HTTP | ok |
| Portal PROD | `https://service.richard-fischer.de/` | HTTP | ok, auf intern via `KUMA_EXTRA_URLS` |
| Sentry | `http://host.docker.internal:9000/_health/` | HTTP | deaktiviert |

`host.docker.internal` wird im Compose-File über
`extra_hosts: ["host.docker.internal:host-gateway"]` auf den Host-Gateway gezeigt. Gitea und
Coolify veröffentlichen ihre Ports auf dem Host; der Kuma-Container erreicht sie darüber.
`127.0.0.1` zeigt im Container auf den Container selbst und kann Gitea oder Coolify nicht erreichen.

## Änderungen und Reparatur

1. `sudo bash deploy/setup.sh --env dev` (bzw. `--env all` für beide Umgebungen) ausführen.
2. Der Apply legt fehlende Monitore an und aktualisiert vorhandene, wenn sich Ziel oder Intervall
   geändert haben (`monitor updated: …`). Ein erneuter Lauf ohne Änderung meldet
   `monitor unchanged: …`.
3. Einen Benachrichtigungskanal (SMTP/Mail) mit
   [`configure-smtp.sh`](../operations/email) konfigurieren und mit einer Testmail prüfen.

Das frühere manuelle Umbiegen der URLs in der Oberfläche ist nicht mehr nötig und wird beim
nächsten Apply überschrieben. Die Monitore sind aktuell grün; offen ist nur noch der Alarmkanal.

## Checks

```bash
# Kuma erreichbar?
curl -fsS http://127.0.0.1:3001/

# Health-Endpunkte direkt auf dem Host
curl -fsS http://127.0.0.1:3000/api/healthz
curl -fsS http://127.0.0.1:8000/api/health

# Aus dem Kuma-Container muss der Host-Gateway erreichbar sein
docker exec uptime-kuma wget -qO- http://host.docker.internal:3000/api/healthz

# Portal öffentlich
curl -fsS -o /dev/null -w '%{http_code}\n' https://service.richard-fischer.de/
```

## Fehlerbilder

| Symptom | Ursache | Lösung |
|---|---|---|
| Kein Alarm | `MAIL_ALERT_TO` leer oder kein Kanal | Mail konfigurieren und Testalarm auslösen |
| Gitea/Coolify dauerhaft down | Monitor zeigt auf `127.0.0.1` | `apply` erneut ausführen; der Monitor wird aktualisiert |
| `host.docker.internal` nicht auflösbar | `extra_hosts` fehlt im Compose-File | Uptime-Kuma-Container neu erstellen (`docker compose up -d`) |
| Monitor fehlt | neuer Lauf übersprungen | `apply` erneut ausführen (idempotent) |
| Falsch-positiv | interner Health-Endpunkt langsam | Intervall/Timeout anpassen |
