---
sidebar_position: 2
title: Architektur
description: "Komponenten, Vertrauensgrenzen und Deploymentpfade: Plattform auf intern, TEST und PROD auf dem PROD-Host."
---

# Architektur

Die Plattform ist konsolidiert: **intern** betreibt Gitea, Coolify, Uptime Kuma, Doku und den
Deploy-Receiver. **TEST und PROD** laufen beide auf dem PROD-Host; auch die Builds laufen dort.
Öffentlich erreichbar ist nur SSH; Web-UIs und die Gitea-API gehen über VPN oder SSH-Tunnel.

## Komponenten

```mermaid
flowchart TB
  subgraph INTERN["intern · Plattform · 185.46.129.177 / 192.168.16.10"]
    DG[Gitea 1.24]
    DC[Coolify 4.5.2]
    DK[Uptime Kuma 2]
    DR[Deploy-Receiver<br/>:8099]
    DH[Deploy-Historie<br/>deploys.intern]
    DD[Doku]
  end
  subgraph PROD["PROD-Host · service.richard-fischer.de · 159.195.210.155"]
    PN[Host-nginx<br/>:80 / :443]
    PT[TEST · Portal-Coolify-Service<br/>127.0.0.1:8089]
    PP[PROD · Portal-Coolify-Service<br/>127.0.0.1:8088]
    PD[(PROD MariaDB<br/>live-db)]
    PR[Registry<br/>127.0.0.1:5000]
  end
  Dev[Developer] -->|push develop/main| DG
  DG -->|Hook 6: push / pull_request| DR
  DR -->|git archive per SSH| PR
  DR -->|fischer-build-deploy| PR
  DR -->|Coolify-API| DC
  DC -->|deploy| PT
  DC -->|deploy| PP
  PP --- PD
  PN -->|proxy 8089| PT
  PN -->|proxy 8088| PP
  DK -.->|HTTP checks| DG
  DK -.->|HTTP checks| PT
  DK -.->|HTTP checks| PP
```

| Umgebung | Dienste | Öffentlicher Einstieg |
|---|---|---|
| intern | Gitea, Coolify, Uptime Kuma, Deploy-Receiver, Doku, Deploy-Historie | nur SSH; Web-UIs per VPN/SSH-Tunnel |
| PROD-Host | nginx, TEST- und PROD-Coolify-Service, lokale Registry | `servicetest.richard-fischer.de` (TEST), `service.richard-fischer.de` / `bestellung.richard-fischer.de` (PROD) |

Der alte Testserver `servicetest` (62.83.133.82) ist stillgelegt. Sentry bleibt optional und ist
derzeit deaktiviert.

## Vertrauensgrenzen

| Grenze | Regel |
|---|---|
| Internet → intern | Nur SSH (Port 22). Gitea/Coolify/Uptime/Doku nur per VPN oder SSH-Tunnel. |
| Internet → PROD | Nur Host-nginx auf 80/443. Die Portal-Container lauschen ausschließlich auf `127.0.0.1:8088`/`:8089`; MariaDB ist nicht veröffentlicht. |
| intern → PROD | Ausschließlich SSH mit dem Deploy-User `fischerdeploy` (Build-Skript, Preview-Skripte) und die Coolify-API für Deployments. |
| PROD → intern | **Nicht erlaubt.** PROD empfängt nur; der Coolify-Sentinel auf PROD kann die interne Coolify-URL daher nicht erreichen (bewusst deaktiviert/out of sync). |
| Orchestrator → Dienste | Getrennte Tokens pro System, minimale Rechte, Rotation dokumentiert. |
| Backups | Netcup-Provider-Backup; enthält Secrets und wird wie Produktionsdaten behandelt. |

## Deploymentpfade

Ein Push auf `develop` aktualisiert TEST, ein Pull-Request-Merge nach `main` aktualisiert PROD.
Direkte Pushes auf `main` sind gesperrt. Gitea-Hook 6 ruft den Receiver auf intern auf; der Receiver
baut auf dem PROD-Host, pusht in die lokale Registry und stößt den passenden Coolify-Service an.

### TEST und PROD: Build auf PROD, Deploy über Coolify

1. Commit auf `develop` bzw. Merge nach `main` in Gitea.
2. Hook 6 (push) ruft den Deploy-Receiver auf intern (`:8099`) mit HMAC auf.
3. Der Coordinator holt den Commit aus dem lokalen Gitea und streamt ein `git archive` per SSH
   zum PROD-Host.
4. `fischer-build-deploy` baut `fischer-portal-app:<target>` auf PROD, pusht nach
   `127.0.0.1:5000` und aktualisiert `:previous`.
5. Der Coordinator ruft die Coolify-API auf; Coolify zieht das Image und deployt
   `fischer-portal-test-coolify` (`8089`) bzw. `fischer-portal-prod-coolify` (`8088`).
6. Die Deploy-Historie unter `deploys.intern.richard-fischer.de` zeigt Ziel, Commit, Build und
   Coolify-Status.

Die PROD-Datenbank (`fischer-portal-prod-db-1`, `/srv/fischer-portal-prod/live-db`) und
`/var/lib/bestellportal` werden dabei nicht angefasst. Details:
[Produktion (PROD)](operations/production).

### Pull Requests: isolierte Previews

PRs nach `develop` lösen `pull_request` an Hook 6 aus. Der Receiver baut den PR-Head auf PROD,
startet einen isolierten Stack (eigene DB/Dateien, eigener Port), stellt ein HTTP-01-Zertifikat
aus und routet `https://pr-<ID>.servicetest.richard-fischer.de`. Beim Schließen wird aufgeräumt.
Details: [PR-Vorschauen](operations/previews).

## Provisionierung und Idempotenz

Die Plattform auf intern wird aus der Konfiguration als **Desired State** berechnet:

```text
Config → Desired State → Plan → Apply → Verify
```

Jede Ressource hat eine stabile Identität (Name/Slug). `apply` erzeugt fehlende Ressourcen,
aktualisiert abweichende und löscht nichts ohne explizites `--prune`. Ein abgebrochener Lauf ist
gefahrlos wiederholbar.

PROD wird **nicht** von einem Laptop und nicht von PROD selbst provisioniert. Der Weg führt von
intern über SSH zum PROD-Host. PROD baut nie aus Git; es empfängt Source-Archive und Images.

## Persistenz

### intern

| Dienst | Host-Pfad | Inhalt |
|---|---|---|
| Gitea | `/data/gitea` | Repositories, SQLite, LFS, Avatare |
| Coolify | `/data/coolify` | Quellcode, Datenbank, Redis, Proxy-Konfiguration |
| Uptime Kuma | `/data/uptime-kuma` | SQLite, Uploads |
| Deploy | `/var/lib/fischer-deploy`, `/opt/fischer-deploy` | Historie, Receiver, Coordinator |
| Doku | Coolify-Service auf 8090 | `infra.intern…` |

### PROD-Host

| Pfad | Inhalt |
|---|---|
| `/var/lib/bestellportal` | PROD-Dokumente, Bilder, Rechnungen, Sessions, Status |
| `/srv/fischer-portal-prod/live-db` | MariaDB-Datenverzeichnis PROD |
| `/srv/fischer-portal-prod/live.env` | PROD-Secrets (Modus `0600`) |
| `/srv/fischer-portal-test/{data,live-db,live-db-init}` | TEST-Daten |
| `/srv/fischer-registry` | lokale Registry (`127.0.0.1:5000`) |
| `/srv/fischer-portal-preview/pr-<ID>` | Preview-Daten (wegwerfbar) |

Die Server werden vollständig über das Backup des Netcup-Administrators gesichert. Es gibt kein
lokales Backup-Verzeichnis und keine Backup-Timer im Projekt. Details:
[Backup (Netcup)](operations/backup), [Produktion (PROD)](operations/production) und
[Datenhaltung & Datenfluss](operations/data-storage).

## Architekturentscheidungen

Die ADRs liegen versioniert im Repository und sind hier gespiegelt:

| ADR | Entscheidung |
|---|---|---|
| [0001](adr/kuma-outside-coolify) | Uptime Kuma läuft außerhalb von Coolify. |
| [0002](adr/separate-dev-prod) | Getrennte DEV/PROD-Server; Deployment nur von DEV. |
| [0003](adr/declarative-desired-state) | Deklarativer Desired State statt imperativer Einzelskripte. |
| [0004](adr/self-hosted-sentry) | Self-hosted Sentry als offizieller Wrapper-Stack (derzeit optional/deaktiviert). |
| [0005](adr/bun-typescript) | Bun + TypeScript für Projektwerkzeuge und Tests. |
| [0006](adr/consolidate-test-onto-prod-host) | Plattform nach intern; TEST und Builds auf den PROD-Host; servicetest stillgelegt. |
