---
sidebar_position: 9
title: Secret-Rotation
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
  Admin->>CLI: run setup.sh --env all
  CLI->>Service: apply new credential
  Service-->>CLI: health OK
  Admin->>Service: revoke old credential
```

1. Neues Secret im Zielsystem erzeugen.
2. `config/environments/<env>.env` mit Modus `0600` aktualisieren.
3. `deploy/setup.sh --env all` ausführen; der Apply konvergiert alle abhängigen Ressourcen.
4. Health und Integrationen prüfen.
5. Altes Secret erst danach widerrufen.

## Checks

```bash
# Dateirechte
stat -c '%a %n' config/environments/*.env

# Keine Secrets im Plan
bun run src/cli/plan.ts --env all --json | grep -iE 'password|token|secret' || echo "clean"

# Health
bun run verify:dev && bun run verify:prod
```

## Fehlerbilder

| Symptom | Ursache | Lösung |
|---|---|---|
| Webhook 401 | altes Secret noch aktiv | Apply erneut, Secret in Gitea prüfen |
| Sentry 401 | Token nicht übernommen | `/data/.platform/sentry-api-token.json` löschen, Apply |
| Login defekt | Passwort falsch geschrieben | Datei prüfen, Apply |
