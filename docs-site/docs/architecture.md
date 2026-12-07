---
sidebar_position: 2
title: Architektur
description: "Komponenten, Vertrauensgrenzen und Deploymentpfade der getrennten TEST- und PROD-Umgebungen."
---

# Architektur

Die Plattform besteht aus zwei bewusst unterschiedlichen Umgebungen: **TEST** betreibt die
Plattformdienste und baut die Artefakte, **PROD** betreibt ausschließlich das Fischer Portal.

## Komponenten

```mermaid
flowchart TB
  subgraph DEV["TEST · servicetest.richard-fischer.de · 62.83.133.82"]
    direction TB
    DG[Gitea 1.24]
    DC[Coolify 4.5.2]
    DK[Uptime Kuma 2]
    DR[Deploy-Receiver<br/>:8099]
    DP[Platform CLI<br/>Bun + TypeScript]
    DS[Sentry<br/>optional, derzeit aus]
  end
  subgraph PROD["PROD · service.richard-fischer.de · 159.195.210.155"]
    direction TB
    PN[Host-nginx<br/>:80 / :443]
    PA[Fischer Portal<br/>Compose: App + MariaDB 11.4]
  end
  Dev[Developer] -->|git push develop| DG
  Dev -->|PR merge main| DG
  DG -->|webhook develop| DC
  DG -->|webhook main| DR
  DC -->|build + run| PT[Portal TEST]
  DR -->|build on TEST<br/>docker save + ssh| PA
  DP -->|SSH / Provisionierung| PN
  PN -->|proxy 127.0.0.1:8088| PA
  DK -.->|HTTP checks| DG
  DK -.->|HTTP checks| DC
  DK -.->|HTTP checks| PT
  PT -.->|errors, wenn aktiv| DS
```

| Umgebung | Dienste | Öffentlicher Einstieg |
|---|---|---|
| TEST | Gitea, Coolify, Uptime Kuma, Deploy-Receiver; Portal als Coolify-App | `servicetest.richard-fischer.de` (Portal); Plattform-Subdomains per HTTPS (Wildcard-TLS) |
| PROD | Host-nginx, Portal-App und MariaDB als Compose-Stack | `service.richard-fischer.de`, `bestellung.richard-fischer.de` (301) |

Sentry ist Teil des Zielbilds, auf dem aktuellen TEST-Host aber wegen des RAM-Bedarfs mit
`SENTRY_ENABLED=false` deaktiviert. Gitea, Coolify, Uptime Kuma und Sentry laufen **nicht** auf
PROD.

## Vertrauensgrenzen

| Grenze | Regel |
|---|---|
| Internet → Plattform | Nur die öffentlichen nginx-Endpunkte auf 80/443. Admin-Ports (Gitea SSH 2222, Coolify 8000, Kuma 3001, Sentry 9000, Datenbanken) sind gefiltert oder nur per VPN/SSH-Tunnel erreichbar. |
| Internet → PROD | Nur Host-nginx auf 80/443. Die Portal-App lauscht ausschließlich auf `127.0.0.1:8088`; MariaDB ist nicht veröffentlicht. |
| TEST → PROD | Ausschließlich SSH mit dem Deploy-User `fadmin` und einem dedizierten Key. Der Key liegt nur auf TEST, nicht auf Entwickler-Laptops. |
| Anwendung → Sentry | Schreibzugriff nur über den projektbezogenen DSN. Kein Admin-Token in Anwendungen. |
| Orchestrator → Dienste | Getrennte Tokens pro System, minimale Rechte, Rotation dokumentiert. |
| Backups | Netcup-Provider-Backup; enthält Secrets und wird wie Produktionsdaten behandelt. |

## Deploymentpfade

Es gibt zwei getrennte Wege. Ein Push auf `develop` aktualisiert TEST, ein Pull-Request-Merge
nach `main` aktualisiert PROD. Direkte Pushes auf `main` sind gesperrt.

### TEST: `develop` → Coolify

1. Ein Commit wird auf `develop` in Gitea gepusht.
2. Gitea ruft den Coolify-Webhook auf.
3. Coolify klont das Repository über `http://gitea:3000`, baut das Image und startet die App.
4. Uptime Kuma prüft den Health-Endpunkt.

### PROD: `main` → Receiver → Compose

1. Ein Pull Request wird nach `main` gemergt.
2. Der Repository-Hook ruft den signierten Deploy-Receiver auf TEST (`:8099`) auf.
3. Der Receiver startet `fischer-prod-deploy`. Das Skript baut das Image auf TEST und überträgt es
   per `docker save | ssh docker load` nach PROD.
4. PROD taggt das Image als `fischer-portal-app:prod` und startet nur den App-Container neu.
5. Das Skript prüft `http://127.0.0.1:8088/` und rollt bei einem Fehler auf
   `fischer-portal-app:previous` zurück.

Die Datenbank wird bei einem App-Deploy nie angefasst. Details:
[Produktion (PROD)](operations/production).

## Provisionierung und Idempotenz

Die Plattform auf TEST wird aus der Konfiguration als **Desired State** berechnet:

```text
Config → Desired State → Plan → Apply → Verify
```

Jede Ressource hat eine stabile Identität (Name/Slug). `apply` erzeugt fehlende Ressourcen,
aktualisiert abweichende und löscht nichts ohne explizites `--prune`. Ein abgebrochener Lauf ist
gefahrlos wiederholbar.

PROD wird **nicht** von einem Laptop und nicht von PROD selbst provisioniert. Der
Provisionierungsweg führt von TEST über SSH; der App-Deploy läuft ausschließlich über die
`main`-Pipeline. `deploy/setup.sh` prüft `ENVIRONMENT` und `DEPLOY_ORIGIN`, bevor es etwas
verändert.

## Persistenz

### TEST

| Dienst | Host-Pfad | Inhalt |
|---|---|---|
| Gitea | `/data/gitea` | Repositories, SQLite, LFS, Avatare |
| Coolify | `/data/coolify` | Quellcode, Datenbank, Redis, Proxy-Zertifikate |
| Uptime Kuma | `/data/uptime-kuma` | SQLite, Uploads |
| Sentry | Docker-Volumes `sentry_*` | Postgres, Redis, Kafka, ClickHouse, Attachments (nur wenn aktiviert) |
| Orchestrator | `/data/.platform` | OAuth-Secret, Source-ID, API-Token (Modus `0600`) |

### PROD

| Pfad | Inhalt |
|---|---|
| `/var/lib/bestellportal` | Dokumente, Bilder, Rechnungen, Sessions, Status |
| `/srv/fischer-portal-prod/live-db` | MariaDB-Datenverzeichnis des Compose-Stacks |
| `/srv/fischer-portal-prod/live.env` | App- und Datenbank-Secrets (Modus `0600`) |

Die Server werden vollständig über das Backup des Netcup-Administrators gesichert. Es gibt kein
lokales Backup-Verzeichnis und keine Backup-Timer im Projekt. Details:
[Backup (Netcup)](operations/backup), [Produktion (PROD)](operations/production) und
[Datenhaltung & Datenfluss](operations/data-storage).

## Architekturentscheidungen

Die ADRs liegen versioniert im Repository und sind hier gespiegelt:

| ADR | Entscheidung |
|---|---|
| [0001](adr/kuma-outside-coolify) | Uptime Kuma läuft außerhalb von Coolify. |
| [0002](adr/separate-dev-prod) | Getrennte DEV/PROD-Server; Deployment nur von DEV. |
| [0003](adr/declarative-desired-state) | Deklarativer Desired State statt imperativer Einzelskripte. |
| [0004](adr/self-hosted-sentry) | Self-hosted Sentry als offizieller Wrapper-Stack (derzeit optional/deaktiviert). |
| [0005](adr/bun-typescript) | Bun + TypeScript für Projektwerkzeuge und Tests. |
