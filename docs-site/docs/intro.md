---
sidebar_position: 1
title: Überblick
---

# Platform

Diese Plattform ist bewusst klein: **Gitea**, **Coolify**, **Uptime Kuma** und **self-hosted
Sentry**, verteilt auf zwei getrennte Server.

| Umgebung | Zweck | Wer darf deployen |
|---|---|---|
| `dev` | Integration, Previews, gesamte Automatisierung | Entwickler |
| `prod` | Produktions-Workloads | **nur** der DEV-Server |

## Warum diese vier Dienste?

- **Gitea** – Quellcode, Organisationen, Repositories, Webhooks. Kein SaaS, kein externer Account.
- **Coolify** – baut Images aus Gitea und betreibt die Anwendungen inklusive Reverse Proxy.
- **Uptime Kuma** – Verfügbarkeit. Läuft absichtlich **außerhalb** von Coolify, damit es auch bei
  einem Coolify-Ausfall alarmiert.
- **Sentry** – Fehler-Tracking. Self-hosted, damit Stacktraces und Nutzerdaten im Haus bleiben.

## Ein Befehl

Auf dem DEV-Server:

```bash
sudo bash deploy/setup.sh --env all
```

Der Befehl:

1. validiert `config/environments/dev.env` **und** `prod.env`,
2. prüft und startet den DEV-Stack,
3. kopiert das Bundle per SSH nach PROD und startet den PROD-Stack,
4. erzeugt OAuth-App, Coolify-Source, Webhooks, Kuma-Monitors und Sentry-Projekt/DSN,
5. verifiziert alle Pfade.

Der Befehl ist idempotent. Ein zweiter Lauf meldet „keine Änderungen“ statt Duplikate zu erzeugen.

## Grundprinzipien

1. **DEV und PROD sind getrennt.** Keine gemeinsame Datenbank, kein gemeinsames Docker-Netz.
2. **PROD provisioniert sich nicht selbst.** Der Guard bricht einen direkten PROD-Aufruf ab.
3. **Keine Secrets im Repository.** Echte Werte liegen nur auf den Servern (Dateimodus `0600`).
4. **Alles Projektwerkzeug ist Bun + TypeScript.** Bash bleibt Bootstrap auf dem nackten Server.
5. **Jeder dokumentierte Workflow hat einen Test.** Diagramme werden strukturell validiert.

## Nächste Schritte

- [Architektur](architecture)
- [Installation](installation)
- [Konfiguration](configuration)
- [Workflows](workflows/index)
