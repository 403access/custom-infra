---
sidebar_position: 8
title: Incident Response
---

# Incident Response

Ein Alarm ist eine Einladung zur Triage, nicht zum sofortigen Neustart. Der Ablauf hält die
Reihenfolge fest.

## Trigger

Uptime Kuma oder Sentry meldet ein Problem.

## Ablauf

```mermaid
stateDiagram-v2
  [*] --> Alert
  Alert --> Triage
  Triage --> Mitigate
  Mitigate --> Rollback
  Mitigate --> Hotfix
  Rollback --> Verify
  Hotfix --> Verify
  Verify --> Postmortem
  Postmortem --> [*]
```

1. **Alert** – bestätigen, welcher Monitor oder welches Sentry-Issue ausgelöst hat.
2. **Triage** – Auswirkung und Ursache eingrenzen; nichts ändern, bevor das klar ist.
3. **Mitigate** – Rollback auf die letzte gute Version oder Hotfix.
4. **Verify** – Health, Monitors und Sentry prüfen.
5. **Postmortem** – Ursache, Zeitlinie und Prävention dokumentieren.

## Checks

```bash
bun run verify:dev
bun run verify:prod

# Letzte Coolify-Deployments
docker logs coolify --tail 200 | grep -i deploy

# Kuma-Status
curl -fsS http://127.0.0.1:3001/
```

## Fehlerbilder

| Symptom | Ursache | Lösung |
|---|---|---|
| Rollback nicht möglich | kein Image-Tag | vor dem Deploy taggen, siehe [Upgrade](../operations/upgrade) |
| Alarm kommt nicht an | Mailpfad | Testmail, SMTP-Logs |
| gleicher Fehler nach Rollback | Datenproblem | Migration/Restore prüfen |
