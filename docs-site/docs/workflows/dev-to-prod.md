---
sidebar_position: 3
title: TEST nach PROD
description: "Deploy- und Provisionierungsweg von TEST nach PROD mit Guard und Rollback."
---

# TEST nach PROD

PROD wird ausschließlich von TEST aus erreicht. Es gibt zwei Wege: den regulären App-Deploy über
`main` und die seltene Provisionierung über `setup.sh`. Ein direkter Aufruf auf PROD bricht ab.

## Trigger

- **App-Deploy:** Ein Pull-Request-Merge nach `main` im Gitea-Repository.
- **Provisionierung:** Ein Operator führt auf TEST `sudo bash deploy/setup.sh --env prod` aus.
- **Nie:** Ein Aufruf auf PROD selbst oder von einem Entwickler-Laptop.

## Ablauf

```mermaid
sequenceDiagram
  participant Dev as Developer
  participant Gitea as Gitea TEST
  participant Receiver as Deploy-Receiver TEST
  participant Build as Build auf TEST
  participant SSH as SSH
  participant PROD as PROD Compose
  Dev->>Gitea: PR merge main
  Gitea->>Receiver: signierter Webhook
  Receiver->>Build: fischer-prod-deploy <commit>
  Build->>Build: Image bauen
  Build->>SSH: docker save
  SSH->>PROD: remote docker load + compose up app
  PROD-->>Build: HTTP 200 auf 127.0.0.1:8088
  Build-->>Dev: deploy ok
```

### Regulärer App-Deploy

1. Pull Request nach `main` mergen; Gitea ruft den Receiver auf TEST auf.
2. Der Receiver verifiziert die HMAC-Signatur und startet das Deploy-Skript.
3. TEST baut das Image und überträgt es per SSH nach PROD.
4. PROD taggt `fischer-portal-app:prod`, startet nur den App-Container neu und prüft den Health.
5. Bei einem Fehler wird `fischer-portal-app:previous` automatisch zurückgerollt.

### Provisionierung (selten)

1. Der Guard prüft `ENVIRONMENT`, `DEPLOY_ORIGIN` und die PROD-Zielwerte.
2. TEST wird lokal konvergiert.
3. Das Bundle (ohne `dev.env`) wird per `tar | ssh` nach PROD übertragen.
4. PROD startet `setup.sh --env prod --remote`; nur `PLATFORM_REMOTE_ORIGIN=dev` wird akzeptiert.
5. PROD konvergiert seinen Stack und verifiziert ihn.

Auf dem aktuellen PROD-Host wird dieser Weg nicht für das Portal verwendet; PROD betreibt nur den
Compose-Stack aus Host-nginx, App und MariaDB.

## Checks

```bash
# Darf dieser Host PROD provisionieren?
bun run src/cli/setup-guard.ts --mode prod --root .

# Auf PROD: direkter Aufruf muss abbrechen
sudo bash deploy/setup.sh --env prod
# → PROD cannot provision itself

# Nach dem Lauf: PROD-Portal öffentlich prüfen
curl -fsS -o /dev/null -w '%{http_code}\n' https://service.richard-fischer.de/
curl -fsS -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8088/
```

## Fehlerbilder

| Symptom | Ursache | Lösung |
|---|---|---|
| `PROD cannot provision itself` | Aufruf auf PROD ohne `--remote` | Auf TEST ausführen |
| `triggered by DEV` | `PLATFORM_REMOTE_ORIGIN` fehlt | Nur über `setup.sh --env prod` starten |
| SSH verweigert | Key/User/Host falsch | `PROD_SSH_*` prüfen, Key auf PROD hinterlegen |
| halb konfiguriert | Abbruch mitten im Lauf | erneut ausführen; Apply ist idempotent |
| PR-Merge auf `main` ohne Wirkung | Receiver/Hook/UFW | [Push bis Deploy](push-to-deploy) prüfen |
