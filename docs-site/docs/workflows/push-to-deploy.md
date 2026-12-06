---
sidebar_position: 2
title: Push bis Deploy
---

# Push bis Deploy

Der Kern der Plattform: Ein Commit in Gitea startet über einen Webhook einen Build in Coolify und
bringt die neue Version in den Betrieb. Uptime Kuma und Sentry beobachten das Ergebnis.

## Trigger

Ein `git push` auf einen Branch, der in Coolify als Deploy-Branch konfiguriert ist.

## Aktuelle Umsetzung (Testsystem)

| Was | Wert |
|---|---|
| Repository | Gitea `platform-admin/fischer-portal` (privat), Branch `main` |
| Anwendung | Coolify `Fischer Portal (Git)` (`unybh02lltjm3wfy6eig3bh0`) |
| Build-Pack | `dockercompose` (Repo-Compose mit App + MariaDB) |
| Auto-Deploy | aktiv; Gitea-Webhook `http://coolify:8080/webhooks/source/gitea/events` |
| Vorschauen | **deaktiviert** (zustandsbehaftete App, siehe unten) |

Verifiziert: ein Commit auf `main` wurde vom Gitea-Webhook an Coolify gemeldet, die Anwendung neu
gebaut, der Container enthielt die neue Datei, und die öffentliche Seite antwortete mit `200`. Der
Container-Healthcheck zeigt `running:healthy`.

Zwei Betriebsdetails der Integration:

- Die Gitea-Source nutzt ein Personal Access Token. Coolify verlangt für `isConnected()` zusätzlich
  ein `refresh_token` und ein zukünftiges `expires_at`; der Provisioner setzt beides als Marker. Der
  OAuth-Refresh wird dadurch nicht aufgerufen.
- Die Host-Validierung nach dem Klonen läuft auf dem Host, wo der Docker-Name `gitea` nicht auflöst.
  `00-preflight.sh` trägt deshalb `127.0.0.1 gitea` in `/etc/hosts` ein.

## Pull Requests

Gitea sendet auch `pull_request`-Events an Coolify. Coolify kann daraus eine Vorschau bauen, wenn die
Anwendung `is_preview_deployments_enabled` hat und der PR gegen den konfigurierten Branch zielt.

Für `Fischer Portal (Git)` sind Vorschauen bewusst **aus**. Die App ist zustandsbehaftet: fester
Host-Port `127.0.0.1:8088`, gemeinsame MariaDB-Daten und gemeinsame Dokumentenverzeichnisse. Eine
Preview-Instanz desselben Compose-Stacks würde mit der laufenden Instanz kollidieren. Für echte
PR-Vorschauen braucht es eine separate, zustandslose Preview-Anwendung mit eigenem Port/Domain,
eigener Seed-Datenbank und passendem Routing/Proxy.

## Ablauf

```mermaid
flowchart LR
  Dev[Developer] -->|git push| Gitea[Gitea]
  Gitea -->|webhook push| Coolify[Coolify]
  Coolify -->|git clone http://gitea:3000| Gitea
  Coolify -->|docker build| Image[Image]
  Image -->|deploy| App[Application]
  App -->|health check| Kuma[Uptime Kuma]
  App -->|errors| Sentry[Sentry]
```

1. Der Entwickler pusht auf Gitea.
2. Gitea ruft den Coolify-Webhook mit dem Secret der Gitea-Source auf.
3. Coolify klont das Repository über `http://gitea:3000` und baut das Image.
4. Coolify startet den Container und registriert die Route im Proxy.
5. Uptime Kuma prüft den Health-Endpunkt, Sentry nimmt Fehler entgegen.

## Checks

```bash
# Webhook vorhanden?
curl -u "$GITEA_ADMIN_USER:$GITEA_ADMIN_PASSWORD" \
  "http://127.0.0.1:3000/api/v1/user/hooks?limit=50" | jq '.[].config.url'

# Health der Anwendung
curl -fsS https://<app>.<domain>/health

# Letzte Zustellung in Gitea: Einstellungen → Webhooks → Letzte Zustellungen (200)
```

## Fehlerbilder

| Symptom | Ursache | Lösung |
|---|---|---|
| Webhook 401 | Secret passt nicht zur Coolify-Source | `bun run src/cli/apply.ts --env dev --yes` |
| Build scheitert an `git clone` | Gitea nicht im `coolify`-Netz | Container neu starten, Netz prüfen |
| Deployment läuft, Health rot | App startet nicht | Logs in Coolify, Rollback siehe [Incident Response](incident-response) |
