---
sidebar_position: 4
title: Monitoring & Alarmierung
description: "Uptime-Kuma-Monitore, Alarmierung und die offene Reparatur der Monitor-URLs."
---

# Monitoring & Alarmierung

Uptime Kuma läuft auf TEST außerhalb von Coolify. Fällt Coolify aus, bleibt die Alarmierung
intakt. Der aktuelle Monitor-Zustand ist jedoch **nicht** grün: Gitea und Coolify werden fälschlich
als down gemeldet, und es gibt noch keinen PROD-Monitor oder Benachrichtigungskanal.

## Trigger

Ein Timer in Uptime Kuma prüft alle `KUMA_INTERVAL` Sekunden die konfigurierten Monitors.

## Ablauf

```mermaid
flowchart TD
  Kuma[Uptime Kuma TEST] -->|HTTP 60s| Gitea[Gitea health]
  Kuma -->|HTTP 60s| Coolify[Coolify health]
  Kuma -->|HTTP 60s| App[Portal TEST / PROD]
  Kuma -.->|optional, derzeit aus| Sentry[Sentry health]
  Kuma -->|2 retries failed| Alert[Alert]
  Alert -->|SMTP| Mail[Mail relay]
  Mail --> OnCall[On-call]
  Alert --> Dashboard[Kuma dashboard]
```

## Monitors

| Name | Ziel | Typ | Stand |
|---|---|---|---|
| Gitea | `http://172.20.3.1:3000/api/healthz` | HTTP | falsche URL (`127.0.0.1`) → down |
| Coolify | `http://172.20.3.1:8000/api/health` | HTTP | falsche URL (`127.0.0.1`) → down |
| Coolify realtime | Port 6001 | Port | ok |
| Portal TEST | `https://servicetest.richard-fischer.de/` | HTTP | fehlt |
| Portal PROD | `https://service.richard-fischer.de/` | HTTP | fehlt |
| Sentry | `/_health/` | HTTP | nicht vorhanden, Sentry deaktiviert |

Die Docker-Bridge-Adresse `172.20.3.1` ist die Adresse, unter der der Kuma-Container die
Host-Ports erreicht. `127.0.0.1` zeigt im Container auf den Container selbst und kann Gitea oder
Coolify nicht erreichen.

## Reparatur

1. In Uptime Kuma die Monitore **Gitea** und **Coolify** auf die Bridge-URLs ändern.
2. Einen HTTP-Monitor für `https://service.richard-fischer.de/` anlegen.
3. Optional einen Monitor für TEST ergänzen.
4. Einen Benachrichtigungskanal (SMTP/Mail) anlegen und mit einer Testmail prüfen.
5. Alle Monitors kurz deaktivieren/aktivieren, damit der neue Zustand sofort ausgewertet wird.

## Checks

```bash
# Kuma erreichbar?
curl -fsS http://127.0.0.1:3001/

# Health-Endpunkte direkt auf TEST
curl -fsS http://127.0.0.1:3000/api/healthz
curl -fsS http://127.0.0.1:8000/api/health

# Aus dem Kuma-Container muss die Bridge erreichbar sein
docker exec uptime-kuma wget -qO- http://172.20.3.1:3000/api/healthz

# PROD öffentlich
curl -fsS -o /dev/null -w '%{http_code}\n' https://service.richard-fischer.de/
```

## Fehlerbilder

| Symptom | Ursache | Lösung |
|---|---|---|
| Kein Alarm | `MAIL_ALERT_TO` leer oder kein Kanal | Mail konfigurieren und Testalarm auslösen |
| Gitea/Coolify dauerhaft down | Monitor zeigt auf `127.0.0.1` | URL auf `172.20.3.1` ändern |
| Monitor fehlt | neuer Lauf übersprungen | `apply` erneut ausführen (idempotent) |
| Falsch-positiv | interner Health-Endpunkt langsam | Intervall/Timeout anpassen |
| PROD nicht überwacht | kein Monitor angelegt | HTTP-Monitor auf die öffentliche URL ergänzen |
