---
sidebar_position: 2
title: Push bis Deploy
description: "Push auf develop und PR-Merge auf main: Coolify-Build für TEST und Image-Transfer nach PROD."
---

# Push bis Deploy

Die Plattform hat zwei bewusste Deploy-Pfade: `develop` aktualisiert die TEST-Anwendung über
Coolify, ein Pull-Request-Merge nach `main` baut das PROD-Image auf TEST und überträgt es per SSH
nach PROD. `main` ist geschützt; direkte Pushes werden abgelehnt.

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

## Pull Requests und Vorschauen

Pull Requests nach `develop` erzeugen automatisch eine isolierte Coolify-Preview unter
`http://pr-<ID>.servicetest.richard-fischer.de`. Die Preview erhält einen zufälligen Host-Port,
eine eigene Datenbank und ein eigenes Dateiverzeichnis; der Host-nginx routet die Domain über
`portal-preview-router`. Details: [PR-Vorschauen](../operations/previews).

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
