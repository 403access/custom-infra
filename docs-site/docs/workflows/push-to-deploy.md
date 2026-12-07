---
sidebar_position: 2
title: Push bis Deploy
description: "Push auf develop und PR-Merge auf main: Coolify-Build für TEST und Image-Transfer nach PROD."
---

# Push bis Deploy

Die Plattform hat zwei bewusste Deploy-Pfade: `develop` aktualisiert die TEST-Anwendung über
Coolify, ein Pull-Request-Merge nach `main` baut das PROD-Image auf TEST und überträgt es per SSH
nach PROD. `main` ist geschützt; direkte Pushes werden abgelehnt.

:::info Kurzantwort
Ein Merge nach `main` im Gitea-Repo `Richard-Fischer/fischer-portal` deployt **automatisch** nach
PROD: Build auf TEST, Image-Transfer, Neustart nur des App-Containers. Datenbank, Dateien,
`live.env` und Compose-Datei bleiben unverändert. Es laufen **keine** Schema-Migration und **kein**
Pre-Deploy-Dump; ein Code-Rollback stellt keine Daten zurück.
:::

## Branch- und Deployment-Flow

```text
Feature-Branch
  │ Pull Request nach develop
  ▼
Coolify-Preview  (automatisch, eigenes HTTP-01-Zertifikat)
  │ PR wird nach develop gemergt
  ▼
develop  → Gitea-Push → Coolify → https://servicetest.richard-fischer.de

develop
  │ Pull Request nach main
  ▼
main     → Gitea-Push → Deploy-Receiver → Build/Transfer → https://service.richard-fischer.de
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
| `develop` | Fischer Portal auf TEST | Gitea → Coolify-Webhook → Build/Run |
| `main` | Fischer Portal auf PROD | PR-Merge → Gitea → Deploy-Receiver `:8099` → Build auf TEST → Compose-Restart |

## Ablauf

```mermaid
flowchart LR
  Dev[Developer] -->|git push develop| Gitea[Gitea TEST]
  Dev -->|PR merge main| Gitea
  Gitea -->|webhook develop| Coolify[Coolify TEST]
  Gitea -->|signed webhook main| Receiver[Deploy-Receiver :8099]
  Coolify -->|build + deploy| TestApp[Application TEST]
  Receiver -->|build image on TEST| Image[Container-Image]
  Image -->|docker save + ssh| ProdApp[Portal PROD Compose]
  TestApp -->|HTTP checks| Kuma[Uptime Kuma]
  ProdApp -->|HTTP checks| Kuma
```

### TEST: `develop`

1. Der Entwickler pusht auf `develop`.
2. Gitea ruft den Coolify-Webhook auf.
3. Coolify klont das Repository über `http://gitea:3000` und baut das Image.
4. Coolify startet die App und registriert die Route.
5. Uptime Kuma prüft den Health-Endpunkt.

### PROD: `main`

1. Der Entwickler öffnet einen Pull Request nach `main` und mergt ihn.
2. Gitea ruft den signierten Hook auf TEST auf (`http://62.83.133.82:8099/hooks/gitea`).
3. `fischer-prod-webhook.service` prüft die HMAC-SHA256-Signatur und startet
   `/usr/local/sbin/fischer-prod-deploy <commit>`.
4. Das Skript baut `fischer-portal-app:<commit>-<zeit>` auf TEST, überträgt es per
   `docker save | ssh docker load` nach PROD, taggt `fischer-portal-app:prod` und startet nur den
   App-Container neu.
5. Es wartet bis zu 120 s auf HTTP 200 auf `127.0.0.1:8088`. Bei einem Fehler wird
   `fischer-portal-app:previous` zurückgerollt. Die Datenbank wird nicht angefasst.

Deploys sind per `flock` serialisiert. PROD baut nie selbst.

### Merge auf `main`: Ablauf im Detail

```mermaid
sequenceDiagram
  autonumber
  participant Dev as Entwickler
  participant Gitea as Gitea (TEST)
  participant Receiver as Deploy-Receiver (TEST :8099)
  participant Build as Build (TEST)
  participant PROD as PROD-Compose
  Dev->>Gitea: PR nach main mergen
  Gitea->>Receiver: signierter Push-Webhook
  Receiver->>Receiver: HMAC, Repo und Branch prüfen
  Receiver->>Build: fischer-prod-deploy <commit>
  Build->>Build: main fetchen und Image bauen
  Build->>PROD: docker save | ssh docker load
  PROD->>PROD: :prod taggen, nur app neu erstellen
  Note over PROD: MariaDB-Volume, Dateien und live.env bleiben unverändert
  PROD-->>Build: HTTP 200 auf 127.0.0.1:8088
  alt Healthcheck erfolgreich
    Build-->>Dev: deploy ok
  else Healthcheck fehlgeschlagen
    Build->>PROD: Image :previous zurückrollen
    Build-->>Dev: deploy failed
  end
```

Im Normalbetrieb ist der Merge der einzige Auslöser; es gibt keinen manuellen Freigabeschritt.
Ein Operator kann `/usr/local/sbin/fischer-prod-deploy` auf TEST aber auch direkt starten. Der
Receiver antwortet dem Webhook sofort mit `202 queued`; der eigentliche Build läuft danach
asynchron auf TEST. Ein fehlgeschlagener Deploy wird nur im Journal sichtbar, solange kein
Alarmkanal konfiguriert ist.

### Was passiert mit den PROD-Daten?

```mermaid
flowchart TB
  Merge[PR-Merge nach main] --> Build[Image auf TEST bauen]
  Build --> Transfer[Image per SSH nach PROD]
  Transfer --> Restart[Nur App-Container neu erstellen]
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
| Compose-Datei | `/srv/fischer-portal-prod/docker-compose.yml` | unverändert; der Webhook deployt nur das Image |
| App-Image | `fischer-portal-app:prod`, `fischer-portal-app:previous` | `:prod` wird ersetzt, `:previous` ist die Rollback-Sicherung |
| Tägliches Backup | Netcup (Provider) | nicht Teil des Deploys; Rhythmus und Restore liegen beim Administrator |

:::warning Keine Migration und kein Pre-Deploy-Dump
Der Deploy-Pfad wendet `sql/schema.sql` nicht an und legt vor dem Wechsel keinen eigenen Dump an.
Bei Schema- oder Datenänderungen deshalb **vor dem Merge** einen Netcup-Snapshot beim Administrator
anfordern und die Migration kontrolliert ausführen. Ein Deploy kann sonst HTTP 200 liefern und
trotzdem inkompatibel sein.
Das ist ein offener Punkt in [Status & offene Punkte](../status).
:::

:::note Rollback umfasst nur den Code
`fischer-portal-app:previous` stellt ausschließlich das Image wieder her. Daten, die eine
fehlerhafte Version bereits geschrieben hat, bleiben erhalten. Ein Daten-Rollback ist ein separater
Netcup-Restore durch den Administrator.
:::

:::note Nur das Gitea-Repo zählt
Der Trigger hängt am Gitea-Repo `Richard-Fischer/fischer-portal`. Ein Merge im GitHub-Repo
`403access/custom-infra` deployt nichts; dort laufen nur CI und die Doku-Publikation.
:::

## Pull Requests und Vorschauen

Pull Requests nach `develop` erzeugen automatisch eine isolierte Coolify-Preview unter
`https://pr-<ID>.servicetest.richard-fischer.de`. Die Preview erhält einen zufälligen Host-Port,
eine eigene Datenbank und ein eigenes Dateiverzeichnis; der Host-nginx routet die Domain über
`portal-preview-router` und stellt pro Preview ein HTTP-01-Zertifikat aus.
Details: [PR-Vorschauen](../operations/previews).

Pull Requests nach `main` sind Release-PRs. Sie erhalten keine zusätzliche Preview, weil derselbe
Stand bereits über `develop` auf TEST läuft.

## Checks

```bash
# TEST: Webhook vorhanden?
curl -u "$GITEA_ADMIN_USER:$GITEA_ADMIN_PASSWORD" \
  "http://127.0.0.1:3000/api/v1/user/hooks?limit=50" | jq '.[].config.url'

# PROD: letzte Deploys beobachten
ssh fadmin@62.83.133.82 'sudo journalctl -u fischer-prod-webhook -f'

# PROD: Receiver-Gesundheit
curl -sS http://127.0.0.1:8099/health

# PROD: öffentliches Ergebnis
curl -fsS -o /dev/null -w '%{http_code}\n' https://service.richard-fischer.de/
```

## Fehlerbilder

| Symptom | Ursache | Lösung |
|---|---|---|
| TEST-Webhook 401 | Secret passt nicht zur Coolify-Source | `bun run src/cli/apply.ts --env dev --yes` |
| TEST-Build scheitert an `git clone` | Gitea nicht im `coolify`-Netz | Container/Netz prüfen, neu starten |
| `main`-Push deployt nicht | Hook inaktiv, Receiver aus, UFW blockt `:8099` | Gitea-Hook, `journalctl -u fischer-prod-webhook`, UFW prüfen |
| PROD-Deploy bricht ab | Image-Transfer, Platz oder SSH-Key | Journal, `/srv`-Platz, `/root/.ssh/fischer-prod-deploy` prüfen |
| PROD öffentlich 502 | App-Container nicht healthy | `docker ps`, `curl 127.0.0.1:8088`, `nginx -t` |
| Rollback nötig | neues Image fehlerhaft | `fischer-portal-app:previous` als `:prod` taggen und App neu erstellen |
