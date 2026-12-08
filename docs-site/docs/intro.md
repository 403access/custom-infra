---
sidebar_position: 1
title: Überblick
description: "Überblick über die Fischer-Plattform: Gitea, Coolify und Uptime Kuma auf intern, TEST und PROD als Coolify-Services auf dem PROD-Host."
---

# Platform

Diese Dokumentation beschreibt die Fischer-Plattform: eine kleine, reproduzierbare
Entwicklungsumgebung auf **intern** und das produktive Fischer Portal auf **PROD**.

| Umgebung | Zweck | Dienste |
|---|---|---|
| `intern` · `*.intern.richard-fischer.de` | Plattform, Git, CI/CD, Monitoring, Doku | Gitea, Coolify, Uptime Kuma, Deploy-Receiver, Deploy-Historie, Doku; Sentry optional |
| `TEST` · `servicetest.richard-fischer.de` | Integration und Tests (synthetische Daten) | Coolify-Service `fischer-portal-test-coolify` auf dem PROD-Host |
| `PROD` · `service.richard-fischer.de` | Produktion des Fischer Portals | Host-nginx, Coolify-Service `fischer-portal-prod-coolify`, MariaDB 11.4 |

PROD betreibt bewusst **keine** Plattformdienste. Gitea, Coolify und Uptime Kuma laufen
ausschließlich auf intern; der PROD-Host empfängt nur Builds und Deploys von intern (one-way).
Öffentlich erreichbar sind nur SSH und die Portale; die Plattform-UIs laufen über VPN oder
SSH-Tunnel.

## Die Dienste

- **Gitea** – Quellcode, Organisationen, Repositories und Webhooks. Kein SaaS, kein externer
  Account.
- **Coolify** – verwaltet die TEST- und PROD-Services und deployt die Images.
- **Uptime Kuma** – Verfügbarkeit. Läuft absichtlich **außerhalb** von Coolify, damit es auch bei
  einem Coolify-Ausfall alarmiert.
- **Sentry** – Fehler-Tracking, self-hosted. Auf intern wegen des RAM-Bedarfs mit
  `SENTRY_ENABLED=false` deaktiviert.
- **Deploy-Receiver** – empfängt die signierten Gitea-Webhooks und koordiniert Build, Registry und
  Coolify-Deploy für TEST, PROD und PR-Previews.

## Zwei Deploy-Pfade

```text
develop → Gitea (intern) → Receiver → Build auf PROD → Registry → Coolify (TEST)
main    → Gitea (intern) → Receiver → Build auf PROD → Registry → Coolify (PROD)
PR      → Gitea (intern) → Receiver → Build auf PROD → Preview-Stack (pr-<ID>.servicetest…)
```

Alle Pfade bauen auf dem PROD-Host, pushen in die lokale Registry `127.0.0.1:5000` und lassen
Coolify nur den jeweiligen App-Container neu erstellen. Datenbank, Dateien und Env bleiben
unangetastet. Details: [Architektur](architecture) und [Push bis Deploy](workflows/push-to-deploy).

## Grundprinzipien

1. **Plattform und Portale sind getrennt.** Gitea/Coolify liegen auf intern, die Portale auf dem
   PROD-Host; TEST und PROD nutzen getrennte Datenbanken und Docker-Projekte.
2. **PROD empfängt, provisioniert sich aber nicht selbst.** Deploys laufen one-way von intern über
   Receiver und Coolify; ein direkter Push auf `main` wird abgelehnt.
3. **Keine Secrets im Repository.** Echte Werte liegen nur auf den Servern (Dateimodus `0600`) oder
   im Passwortmanager der Administration.
4. **Alles Projektwerkzeug ist Bun + TypeScript.** Bash bleibt Bootstrap auf dem nackten Server.
5. **Jeder dokumentierte Workflow hat einen Test.** Diagramme werden strukturell validiert.

## Aktueller Stand

- Die Migration ist abgeschlossen; der alte `servicetest`-VPS ist stillgelegt.
- TEST und PROD laufen als Coolify-Services auf dem PROD-Host; Push- und PR-Webhooks sind
  verifiziert, Previews inklusive Cleanup funktionieren.
- Offen sind vor allem Admin-Aufgaben (VPN/Split-DNS, alte DNS-Records, Netcup-Vertrag) und echte
  Login-/Rechnungstests auf PROD.

Die vollständige Liste steht unter [Status & offene Punkte](status) und in der
[Roadmap](roadmap).

## Nächste Schritte

- [Architektur](architecture)
- [Status & offene Punkte](status)
- [Installation](installation)
- [Konfiguration](configuration)
- [Workflows](workflows/)
