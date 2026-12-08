---
sidebar_position: 8
title: Incident Response
description: "Ablauf von Alarm und Triage über Rollback oder Hotfix bis zum Postmortem."
---

# Incident Response

Ein Alarm ist eine Einladung zur Triage, nicht zum sofortigen Neustart. Der Ablauf hält die
Reihenfolge fest und unterscheidet zwischen dem Portal auf PROD und der Plattform auf `intern`
(Gitea/Coolify/Uptime).

## Trigger

Uptime Kuma, eine öffentliche HTTP-Prüfung oder ein Sentry-Issue meldet ein Problem. Sentry ist
derzeit deaktiviert; Alarme kommen aktuell nur von manuellen Checks oder Uptime Kuma.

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

## PROD zuerst prüfen

```bash
# Öffentlich
curl -fsS -o /dev/null -w '%{http_code}\n' https://service.richard-fischer.de/
curl -fsS -o /dev/null -w '%{http_code} %{redirect_url}\n' https://bestellung.richard-fischer.de/

# App und Container
curl -fsS -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8088/
sudo docker ps --format '{{.Names}}\t{{.Status}}' | grep -E 'app-n8jzy5b4|fischer-portal-prod-db-1'
sudo docker logs --tail 100 app-n8jzy5b4eewedw1vgoh9frpu

# Build-/Deploy-Log
tail -100 /var/log/fischer-build-deploy.log

# nginx und TLS
sudo nginx -t
sudo certbot certificates
```

## Checks

```bash
bun run verify:dev
curl -fsS -o /dev/null -w '%{http_code}\n' https://service.richard-fischer.de/
curl -fsS -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8088/

# Letzte Deploys (auf intern, als root)
journalctl -u fischer-deploy-webhook --since "1 hour ago" --no-pager

# Kuma-Status (intern)
curl -fsS http://127.0.0.1:3001/
```

## Fehlerbilder

| Symptom | Ursache | Lösung |
|---|---|---|
| Rollback nicht möglich | kein `previous`-Image | vor dem Deploy taggen; [Upgrade](../operations/upgrade) |
| Alarm kommt nicht an | Mailpfad/Kanal | Testmail, SMTP-Logs |
| Gleicher Fehler nach Rollback | Datenproblem | Migration/Restore prüfen |
| PROD 502 | App-Container oder nginx | Compose-Status, `nginx -t`, Logs prüfen |
| Deploy hängt | Receiver/SSH | `journalctl -u fischer-deploy-webhook` (intern), Build-Log (PROD), `/srv`-Platz |
