---
sidebar_position: 5
title: Sentry Error Triage
description: "Sentry-Triage vom Issue bis zum verifizierten Fix; derzeit ist Sentry deaktiviert."
---

# Sentry Error Triage

:::warning Derzeit nicht aktiv
Sentry ist auf dem aktuellen TEST-Host mit `SENTRY_ENABLED=false` deaktiviert. Dieser Workflow
beschreibt den Zielzustand, sobald Sentry auf einem Host mit ausreichend RAM aktiviert wird.
Solange Sentry aus ist, gibt es keine Sentry-Issues und keine DSN in den Anwendungen.
:::

## Trigger

Eine Anwendung sendet eine Exception an den Sentry-DSN. Sentry erzeugt ein Issue und alarmiert das
Team per E-Mail.

## Ablauf

```mermaid
sequenceDiagram
  participant App as Application
  participant Sentry as Sentry
  participant Dev as Developer
  participant Gitea as Gitea
  participant Coolify as Coolify
  App->>Sentry: exception and stacktrace
  Sentry->>Dev: alert for new issue
  Dev->>Sentry: inspect issue and release
  Dev->>Gitea: fix commit
  Gitea->>Coolify: webhook
  Coolify->>App: deploy fix
  App->>Sentry: verify resolved
```

1. Die Anwendung sendet den Fehler an Sentry.
2. Sentry gruppiert ihn zu einem Issue und löst die Alarmregel aus.
3. Der Entwickler prüft Stacktrace, Release und betroffene Nutzer.
4. Ein Fix wird über Gitea und Coolify (TEST) bzw. die `main`-Pipeline (PROD) deployt.
5. Sentry markiert das Issue nach dem nächsten Event als resolved.

## Aktivierung

1. `SENTRY_ENABLED=true` und ausreichend RAM auf dem Zielhost sicherstellen.
2. `SENTRY_ADMIN_EMAIL` und `SENTRY_ADMIN_PASSWORD` setzen.
3. `sudo bash deploy/setup.sh --env dev` ausführen.
4. DSN aus dem Apply-Ergebnis in die Anwendung übernehmen und neu deployen.
5. Sentry-Projekt und Alarmregel prüfen.

## Checks

```bash
# Ist Sentry überhaupt aktiv?
grep '^SENTRY_ENABLED=' config/environments/dev.env

# DSN der Anwendung (aus dem Apply-Ergebnis)
grep SENTRY_DSN config/environments/dev.env

# Sentry Health (nur wenn aktiviert)
curl -fsS http://127.0.0.1:9000/_health/

# Projekt erreichbar (Token aus /data/.platform/sentry-api-token.json)
curl -H "Authorization: Bearer $SENTRY_API_TOKEN" \
  http://127.0.0.1:9000/api/0/projects/platform/applications/
```

## Fehlerbilder

| Symptom | Ursache | Lösung |
|---|---|---|
| Keine Sentry-Container | `SENTRY_ENABLED=false` | bewusst; auf Host mit genug RAM aktivieren |
| Keine Events | DSN fehlt in der App | DSN als Env-Variable setzen und neu deployen |
| 401 | Token abgelaufen | Token rotieren, siehe [Secret-Rotation](secret-rotation) |
| Issue bleibt offen | Fix noch nicht deployt | Deployment prüfen, Release zuordnen |
