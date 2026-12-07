---
sidebar_position: 1
title: Überblick
description: "Überblick über die Fischer-Plattform mit Gitea, Coolify, Uptime Kuma und dem Portal auf PROD."
---

# Platform

Diese Dokumentation beschreibt die Fischer-Plattform: eine kleine, reproduzierbare
Entwicklungsumgebung auf **TEST** und das produktive Fischer Portal auf **PROD**.

| Umgebung | Zweck | Dienste |
|---|---|---|
| `TEST` · `servicetest.richard-fischer.de` | Integration, Builds, Deployments, Monitoring | Gitea, Coolify, Uptime Kuma, Deploy-Receiver; Sentry optional |
| `PROD` · `service.richard-fischer.de` | Produktion des Fischer Portals | Host-nginx, Portal-App, MariaDB 11.4 |

PROD betreibt bewusst **keine** Plattformdienste. Gitea, Coolify und Uptime Kuma laufen
ausschließlich auf TEST. Das reduziert Angriffsfläche und RAM-Bedarf auf dem Produktionshost.

## Die Dienste

- **Gitea** – Quellcode, Organisationen, Repositories und Webhooks. Kein SaaS, kein externer
  Account.
- **Coolify** – baut das Portal-Image für TEST und betreibt die TEST-Anwendung.
- **Uptime Kuma** – Verfügbarkeit. Läuft absichtlich **außerhalb** von Coolify, damit es auch bei
  einem Coolify-Ausfall alarmiert.
- **Sentry** – Fehler-Tracking, self-hosted. Auf dem aktuellen TEST-Host wegen des RAM-Bedarfs mit
  `SENTRY_ENABLED=false` deaktiviert.
- **Deploy-Receiver** – empfängt den signierten `main`-Webhook und startet die PROD-Pipeline.

## Zwei Deploy-Pfade

```text
develop → Gitea → Coolify (TEST) → Fischer Portal TEST
main    → Gitea → Deploy-Receiver (TEST) → Build auf TEST → docker save | ssh → PROD-Compose
```

Der PROD-Pfad startet nur den App-Container neu; die Datenbank bleibt unangetastet. Details:
[Architektur](architecture) und [Push bis Deploy](workflows/push-to-deploy).

## Grundprinzipien

1. **TEST und PROD sind getrennt.** Keine gemeinsame Datenbank, kein gemeinsames Docker-Netz.
2. **PROD provisioniert sich nicht selbst.** Änderungen laufen über TEST und SSH; der
   `main`-Deploy ist die einzige reguläre App-Änderung.
3. **Keine Secrets im Repository.** Echte Werte liegen nur auf den Servern (Dateimodus `0600`).
4. **Alles Projektwerkzeug ist Bun + TypeScript.** Bash bleibt Bootstrap auf dem nackten Server.
5. **Jeder dokumentierte Workflow hat einen Test.** Diagramme werden strukturell validiert.

## Aktueller Stand

- TEST ist verifiziert; DNS/TLS für `gitea.`, `coolify.` und `uptime.servicetest…` ist noch offen.
- PROD ist seit dem 07.12.2026 live und gesund; echte Login- und Rechnungstests stehen aus.
- Uptime Kuma meldet Gitea und Coolify derzeit falsch als „down“, weil die Monitore auf
  `127.0.0.1` statt auf die Docker-Bridge zeigen.

Die vollständige Liste steht unter [Status & offene Punkte](status) und in der
[Roadmap](roadmap).

## Nächste Schritte

- [Architektur](architecture)
- [Status & offene Punkte](status)
- [Installation](installation)
- [Konfiguration](configuration)
- [Workflows](workflows/)
