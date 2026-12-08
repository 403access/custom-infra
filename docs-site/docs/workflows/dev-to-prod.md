---
sidebar_position: 3
title: TEST nach PROD
description: "Deploy- und Provisionierungsweg von TEST nach PROD mit Guard und Rollback."
---

# TEST nach PROD

PROD wird ausschließlich von `intern` aus erreicht (one-way). Es gibt zwei Wege: den regulären
App-Deploy über `main` (Receiver → Build auf PROD → Coolify) und die seltene
Plattform-Provisionierung. Ein direkter Aufruf auf PROD bricht ab.

## Trigger

- **App-Deploy:** Ein Pull-Request-Merge nach `main` im Gitea-Repository.
- **Provisionierung:** Ein Operator führt auf intern `sudo bash deploy/setup.sh --env prod` aus.
- **Nie:** Ein Aufruf auf PROD selbst oder von einem Entwickler-Laptop.

## Ablauf

```mermaid
sequenceDiagram
  participant Dev as Developer
  participant Gitea as Gitea intern
  participant Receiver as Deploy-Receiver intern
  participant Build as Build auf PROD
  participant SSH as SSH
  participant Coolify as Coolify intern
  participant PROD as PROD Service
  Dev->>Gitea: PR merge main
  Gitea->>Receiver: signierter Webhook
  Receiver->>Build: git archive + fischer-build-deploy <commit>
  Build->>Build: Image bauen
  Build->>SSH: Registry-Push (lokal auf PROD)
  SSH->>PROD: remote Coolify-Deploy
  PROD-->>Build: HTTP 200 auf 127.0.0.1:8088
  Build-->>Dev: deploy ok
```

### Regulärer App-Deploy

1. Pull Request nach `main` mergen; Gitea ruft den Receiver auf intern auf.
2. Der Receiver verifiziert die HMAC-Signatur und startet den Coordinator.
3. Der Coordinator streamt den Commit per SSH nach PROD; PROD baut das Image und pusht in die
   lokale Registry.
4. Der Coordinator triggert den Coolify-Service; Coolify erstellt nur den App-Container neu und
   prüft den Healthcheck auf `127.0.0.1:8088`.
5. Bei einem Fehler wird `:previous` in der Registry als `:prod` getaggt und erneut deployt.

### Provisionierung (selten)

1. Der Guard prüft `ENVIRONMENT`, `DEPLOY_ORIGIN` und die PROD-Zielwerte.
2. intern wird lokal konvergiert.
3. Das Bundle (ohne `dev.env`) wird per `tar | ssh` nach PROD übertragen.
4. PROD startet `setup.sh --env prod --remote`; nur `PLATFORM_REMOTE_ORIGIN=dev` wird akzeptiert.
5. PROD konvergiert seinen Stack und verifiziert ihn.

Der reguläre Portal-Deploy läuft über Receiver/Coolify; `setup.sh` ist nur für die
Plattform-Provisionierung gedacht.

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
| `PROD cannot provision itself` | Aufruf auf PROD ohne `--remote` | Auf intern ausführen |
| `triggered by DEV` | `PLATFORM_REMOTE_ORIGIN` fehlt | Nur über `setup.sh --env prod` starten |
| SSH verweigert | Key/User/Host falsch | `PROD_SSH_*` prüfen, Key auf PROD hinterlegen |
| halb konfiguriert | Abbruch mitten im Lauf | erneut ausführen; Apply ist idempotent |
| PR-Merge auf `main` ohne Wirkung | Receiver/Hook/UFW | [Push bis Deploy](push-to-deploy) prüfen |
