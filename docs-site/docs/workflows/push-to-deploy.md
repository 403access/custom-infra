---
sidebar_position: 2
title: Push bis Deploy
description: "Push auf develop/main: Receiver baut auf PROD, pusht in die lokale Registry und Coolify deployt TEST bzw. PROD."
---

# Push bis Deploy

Die Plattform hat zwei Deploy-Pfade: `develop` aktualisiert TEST, ein Pull-Request-Merge nach
`main` aktualisiert PROD. In beiden Fällen läuft der Build auf dem **PROD-Host**; der Receiver auf
`intern` koordiniert und Coolify deployt das fertige Image. `main` ist geschützt; direkte Pushes
werden abgelehnt.

:::info Kurzantwort
Ein Merge nach `main` im Gitea-Repo `Richard-Fischer/fischer-portal` deployt **automatisch** nach
PROD: Build auf PROD, Push in die lokale Registry, Coolify zieht das Image und erstellt nur den
App-Container neu. Datenbank, Dateien, `live.env` und Compose-Datei bleiben unverändert. Es laufen
**keine** Schema-Migration und **kein** Pre-Deploy-Dump; ein Code-Rollback stellt keine Daten
zurück.
:::

## Branch- und Deployment-Flow

```text
Feature-Branch
  │ Pull Request nach develop
  ▼
PR-Preview  (receiver-basiert, eigenes HTTP-01-Zertifikat)
  │ PR wird nach develop gemergt
  ▼
develop → Gitea → Hook 6 → Receiver → Build auf PROD → Registry → Coolify
        → https://servicetest.richard-fischer.de

develop
  │ Pull Request nach main
  ▼
main    → Gitea → Hook 6 → Receiver → Build auf PROD → Registry → Coolify
        → https://service.richard-fischer.de
```

`develop` und `main` sind **dauerhaft deployt**: `develop` ist das Testsystem, `main` die
Produktion. Ein Merge nach `develop` ändert nur TEST, ein Merge nach `main` nur PROD. Beide Zweige
bleiben unabhängig verfügbar; es gibt keinen Stillstand des jeweils anderen Systems.

Verfügbarkeit prüfen:

```bash
./deploy/ops/check-live-deployments.sh
E2E=1 bun test tests/e2e/live-deployments.test.ts
```

## Trigger

Ein `git push` auf `develop` oder ein Pull-Request-Merge nach `main` im Gitea-Repository
`Richard-Fischer/fischer-portal`.

| Branch | Ziel | Mechanismus |
|---|---|---|
| `develop` | Portal TEST (`8089`) | Gitea Hook 6 (push) → Receiver (intern) → Build auf PROD → Registry → Coolify-Service `fischer-portal-test-coolify` |
| `main` | Portal PROD (`8088`) | PR-Merge → Gitea Hook 6 (push) → Receiver → Build auf PROD → Registry → Coolify-Service `fischer-portal-prod-coolify` |
| PR nach `develop` | Preview | Gitea Hook 6 (`pull_request`) → Receiver → Build `:pr-<ID>` → isolierter Stack + TLS |

## Ablauf

```mermaid
flowchart LR
  Dev[Developer] -->|push develop| Gitea[Gitea]
  Dev -->|PR merge main| Gitea
  Gitea -->|Webhook push| Receiver[Deploy-Receiver intern :8099]
  Gitea -->|Webhook pull_request| Preview[PR-Preview]
  Receiver -->|git archive + build auf PROD| Build[Build auf PROD]
  Build -->|push| Registry[Registry 127.0.0.1:5000]
  Receiver -->|Coolify-API| Coolify[Coolify]
  Coolify -->|deploy| TestApp[TEST Application]
  Coolify -->|deploy| ProdApp[PROD Application]
  Preview -->|isolierter Stack| PreviewApp[Preview Application]
  TestApp -->|HTTP checks| Kuma[Uptime Kuma]
  ProdApp -->|HTTP checks| Kuma
```

### TEST: `develop`

1. Der Entwickler pusht auf `develop`.
2. Gitea ruft Hook 6 (push) mit HMAC auf dem Receiver auf `intern` (`:8099`) auf.
3. Der Coordinator holt den Commit aus dem lokalen Gitea und streamt ihn per SSH zum PROD-Host.
4. `fischer-build-deploy` baut das Image, pusht `fischer-portal-app:test` in die lokale Registry
   und aktualisiert `:previous-test`.
5. Der Coordinator triggert den Coolify-Service `fischer-portal-test-coolify`; Coolify zieht das
   Image und deployt auf `127.0.0.1:8089`.
6. Uptime Kuma prüft `https://servicetest.richard-fischer.de/`.

### PROD: `main`

1. Der Entwickler öffnet einen Pull Request nach `main` und mergt ihn.
2. Gitea ruft Hook 6 (push) mit HMAC auf dem Receiver auf `intern` auf.
3. Der Coordinator holt den Commit aus dem lokalen Gitea und streamt ihn per SSH zum PROD-Host.
4. `fischer-build-deploy` baut `fischer-portal-app:prod`, pusht das Image in die Registry und
   aktualisiert `:previous` (das aktuell laufende PROD-Image).
5. Der Coordinator triggert `fischer-portal-prod-coolify`; Coolify zieht `:prod` und erstellt nur
   den App-Container neu.
6. Das Skript prüft den Healthcheck auf `127.0.0.1:8088`. Die Datenbank wird nicht angefasst.

Deploys sind per `flock` serialisiert. PROD baut nie aus Git; es empfängt das Source-Archive und
Images von intern.

### Merge auf `main`: Ablauf im Detail

```mermaid
sequenceDiagram
  autonumber
  participant Dev as Entwickler
  participant Gitea as Gitea (intern)
  participant Receiver as Deploy-Receiver (intern)
  participant Build as Build (PROD)
  participant Registry as Registry (PROD)
  participant Coolify as Coolify (intern)
  participant PROD as PROD-Service
  Dev->>Gitea: PR nach main mergen
  Gitea->>Receiver: signierter Push-Webhook
  Receiver->>Receiver: HMAC, Repo und Branch prüfen
  Receiver->>Build: git archive + fischer-build-deploy <commit>
  Build->>Build: Image bauen
  Build->>Registry: :prod und :previous pushen
  Receiver->>Coolify: POST /deploy
  Coolify->>PROD: :prod ziehen, nur app neu erstellen
  Note over PROD: Healthcheck auf 127.0.0.1:8088
  PROD-->>Coolify: healthy
  alt Healthcheck erfolgreich
    Coolify-->>Dev: deploy ok
  else Healthcheck fehlgeschlagen
    Receiver->>Registry: :previous als :prod
    Receiver->>Coolify: erneut deployen
    Coolify-->>Dev: deploy failed
  end
```

Im Normalbetrieb ist der Merge der einzige Auslöser; es gibt keinen manuellen Freigabeschritt.
Ein Operator kann `/usr/local/sbin/fischer-deploy prod <commit>` auf intern aber auch direkt
starten. Der Receiver antwortet dem Webhook sofort mit `202 queued`; Build und Deploy laufen
danach asynchron. Ein fehlgeschlagener Deploy wird im Build-Log auf PROD und in der Historie
sichtbar.

### Was passiert mit den PROD-Daten?

```mermaid
flowchart TB
  Merge[PR-Merge nach main] --> Build[Image auf PROD bauen]
  Build --> Registry[Registry 127.0.0.1:5000]
  Registry --> Coolify[Coolify-Service PROD]
  Coolify --> Restart[Nur App-Container neu erstellen]
  Restart --> Check{HTTP 200 auf 127.0.0.1:8088?}
  Check -->|ja| Live[Neue Version live]
  Check -->|nein| Rollback[Image :previous zurückrollen]
  Restart -.->|bleibt unverändert| DB[(MariaDB-Volume live-db)]
  Restart -.->|bleibt unverändert| Files["/var/lib/bestellportal"]
  Restart -.->|bleibt unverändert| Env["live.env"]
  subgraph NichtTeil["Nicht Teil des App-Deploys"]
    Migration[Schema-Migration]
    PreDump[Pre-Deploy-Dump]
    ComposeFile[Änderung an Compose-Datei oder live.env]
    Backup[Netcup-Backup durch den Administrator]
  end
```

| Datum | Ablage auf PROD | Wirkung eines `main`-Merges |
|---|---|---|
| Datenbank (78 Tabellen) | `/srv/fischer-portal-prod/live-db` (Bind-Mount) | unverändert; kein Dump, kein Import |
| Initial-Dump | `/srv/fischer-portal-prod/live-db-init` | wird nur beim Initialisieren einer leeren DB gelesen, nie erneut importiert |
| Dokumente, Bilder, Rechnungen | `/var/lib/bestellportal` (Bind-Mount) | unverändert |
| Sessions und Status | `/var/lib/bestellportal/{sessions,status}` | unverändert; Sessions überstehen den Container-Neustart |
| Laufzeit-Konfiguration | `/srv/fischer-portal-prod/live.env` | unverändert; neue Env-Variablen müssen manuell ergänzt werden |
| Compose-Datei | `/srv/fischer-portal-prod/docker-compose.yml` | bleibt als Fallback unverändert |
| App-Image | Registry `:prod`, `:previous` | `:prod` wird ersetzt, `:previous` ist die Rollback-Sicherung |
| Tägliches Backup | Netcup (Provider) | nicht Teil des Deploys; Rhythmus und Restore liegen beim Administrator |

:::warning Keine Migration und kein Pre-Deploy-Dump
Der Deploy-Pfad wendet `sql/schema.sql` nicht an und legt vor dem Wechsel keinen eigenen Dump an.
Bei Schema- oder Datenänderungen deshalb **vor dem Merge** einen Netcup-Snapshot beim Administrator
anfordern und die Migration kontrolliert ausführen. Ein Deploy kann sonst HTTP 200 liefern und
trotzdem inkompatibel sein. Das ist ein offener Punkt in [Status & offene Punkte](../status).
:::

:::note Rollback umfasst nur den Code
`fischer-portal-app:previous` stellt ausschließlich das Image wieder her. Daten, die eine
fehlerhafte Version bereits geschrieben hat, bleiben erhalten. Ein Daten-Rollback ist ein separater
Netcup-Restore durch den Administrator. Notfalls lässt sich der alte Compose-Stack
`fischer-portal-prod` mit unveränderter DB als Fallback starten.
:::

:::note Nur das Gitea-Repo zählt
Der Trigger hängt am Gitea-Repo `Richard-Fischer/fischer-portal`. Ein Merge im GitHub-Repo
`403access/custom-infra` deployt nichts; dort laufen nur CI und die Doku-Publikation.
:::

## Pull Requests und Vorschauen

Pull Requests nach `develop` erzeugen automatisch eine isolierte Preview auf dem PROD-Host:
Gitea-Webhook → Receiver → Build des PR-Head auf PROD → eigener Stack (Port, DB, Dateien) →
nginx/TLS → `https://pr-<ID>.servicetest.richard-fischer.de`. Beim Schließen des PR wird
automatisch aufgeräumt. Details: [PR-Vorschauen](../operations/previews).

Pull Requests nach `main` sind Release-PRs. Sie erhalten keine zusätzliche Preview, weil derselbe
Stand bereits über `develop` auf TEST läuft.

## Checks

```bash
# intern: Receiver-Health und letzte Webhook-/Build-Aufrufe
curl -sS http://127.0.0.1:8099/health
journalctl -u fischer-deploy-webhook -f

# PROD: Build-/Deploy-Log
tail -f /var/log/fischer-build-deploy.log

# PROD: letzte Deploys und Historie
curl -sS http://127.0.0.1:8088/ -o /dev/null -w '%{http_code}\n'
curl -sS http://127.0.0.1:8089/ -o /dev/null -w '%{http_code}\n'
# http://deploys.intern.richard-fischer.de/ (per VPN/SOCKS)

# Öffentliches Ergebnis
curl -fsS -o /dev/null -w '%{http_code}\n' https://service.richard-fischer.de/
curl -fsS -o /dev/null -w '%{http_code}\n' https://servicetest.richard-fischer.de/
```

## Fehlerbilder

| Symptom | Ursache | Lösung |
|---|---|---|
| Gitea-Hook liefert `401` | Hook-Secret passt nicht | Hook 6 und `WEBHOOK_SECRET` in `/etc/fischer-deploy.env` prüfen |
| `main`-Push deployt nicht | Hook inaktiv, Receiver aus, UFW blockt `:8099` | `systemctl status fischer-deploy-webhook`, Hook 6, UFW prüfen |
| Build scheitert auf PROD | Source-Archiv, Platz oder Docker | `/var/log/fischer-build-deploy.log`, `/srv`-Platz prüfen |
| Coolify-Deploy scheitert | Registry-Image fehlt oder Service-Config | Registry-Tags, Coolify-Service, Logs prüfen |
| PROD öffentlich 502 | App-Container nicht healthy | `docker ps`, `curl 127.0.0.1:8088`, `nginx -t` |
| Rollback nötig | neues Image fehlerhaft | `:previous` als `:prod` taggen/pushen und Coolify neu deployen, oder alten Compose-Stack starten |
| Preview ohne HTTPS | DNS/`third-dns` inkonsistent oder Cert fehlt | `dig @second-dns…`, Certbot-Log, Preview-Router prüfen |
