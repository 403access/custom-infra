---
sidebar_position: 9
title: Secret-Rotation
description: "Rotation von Plattform-, Pipeline- und PROD-Secrets ohne Ausfall."
---

# Secret-Rotation

Passwörter und Tokens werden regelmäßig und nach einem Vorfall rotiert. Der Ablauf vermeidet
Ausfälle, indem das neue Secret zuerst aktiviert und das alte erst danach entzogen wird.

## Trigger

Geplante Rotation, Mitarbeiteraustritt oder Verdacht auf Kompromittierung.

## Ablauf

```mermaid
sequenceDiagram
  participant Admin as Administrator
  participant Env as Environment file
  participant CLI as Platform CLI
  participant Service as Service
  Admin->>Service: create new credential
  Admin->>Env: update secret with mode 0600
  Admin->>CLI: run setup.sh --env dev
  CLI->>Service: apply new credential
  Service-->>CLI: health OK
  Admin->>Service: revoke old credential
```

1. Neues Secret im Zielsystem erzeugen.
2. Die passende Datei mit Modus `0600` aktualisieren.
3. Den Apply bzw. die Pipeline ausführen; der Apply konvergiert alle abhängigen Ressourcen.
4. Health und Integrationen prüfen.
5. Altes Secret erst danach widerrufen.

## Welche Secrets?

| Secret | Datei / Ort | Rotation über |
|---|---|---|
| Gitea-/Coolify-/Kuma-Admin | `/opt/platform/config/environments/dev.env` | `setup.sh --env dev` |
| Gitea Personal Access Token | `/data/.platform/` | Apply / Gitea-UI |
| Gitea-Webhook-Secret | Gitea-Hook + Coolify-Source | Apply |
| PROD Deploy-Key | `/root/.ssh/fischer-prod-deploy` (TEST) | neuer Key, `authorized_keys` auf PROD |
| PROD Webhook-Secret | `/etc/fischer-prod-deploy.env` + Gitea-Hook | beide Seiten aktualisieren, Receiver neu starten |
| PROD DB/App-Secrets | `/srv/fischer-portal-prod/live.env` | Compose mit neuem Env neu erstellen |

## Checks

```bash
# Dateirechte
stat -c '%a %n' config/environments/*.env
sudo stat -c '%a %n' /srv/fischer-portal-prod/live.env /etc/fischer-prod-deploy.env

# Keine Secrets im Plan
bun run src/cli/plan.ts --env all --json | grep -iE 'password|token|secret' || echo "clean"

# Health
bun run verify:dev
curl -fsS -o /dev/null -w '%{http_code}\n' https://service.richard-fischer.de/
```

## Fehlerbilder

| Symptom | Ursache | Lösung |
|---|---|---|
| Webhook 401 | altes Secret noch aktiv | Apply erneut, Secret in Gitea prüfen |
| PROD-Deploy 401 | Hook-Secret nur auf einer Seite geändert | `/etc/fischer-prod-deploy.env` und Gitea-Hook angleichen |
| Sentry 401 | Token nicht übernommen | `/data/.platform/sentry-api-token.json` löschen, Apply (nur wenn aktiviert) |
| Login defekt | Passwort falsch geschrieben | Datei prüfen, Apply |
