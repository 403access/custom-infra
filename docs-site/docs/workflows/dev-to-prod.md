---
sidebar_position: 3
title: DEV nach PROD
---

# DEV nach PROD

PROD wird ausschließlich vom DEV-Server aus provisioniert. Der Ablauf ist bewusst gerichtet: DEV
kennt das Ziel, PROD kennt nur den Remote-Modus.

## Trigger

Ein Operator führt auf DEV `sudo bash deploy/setup.sh --env all` oder `--env prod` aus.

## Ablauf

```mermaid
sequenceDiagram
  participant Dev as Developer
  participant CLI as Platform CLI on DEV
  participant DEV as DEV stack
  participant SSH as SSH
  participant PROD as PROD stack
  Dev->>CLI: sudo bash deploy/setup.sh --env all
  CLI->>DEV: validate and apply
  CLI->>SSH: tar bundle
  SSH->>PROD: extract and run setup --remote
  PROD->>PROD: compose up and apply desired state
  PROD-->>CLI: verification report
  CLI-->>Dev: done
```

1. Der Guard prüft `ENVIRONMENT`, `DEPLOY_ORIGIN` und die PROD-Zielwerte.
2. DEV wird lokal konvergiert.
3. Das Bundle (ohne `dev.env`) wird per `tar | ssh` nach PROD übertragen.
4. PROD startet `setup.sh --env prod --remote`; nur `PLATFORM_REMOTE_ORIGIN=dev` wird akzeptiert.
5. PROD konvergiert seinen Stack und verifiziert ihn.
6. DEV meldet das Ergebnis.

## Checks

```bash
# Darf dieser Host PROD provisionieren?
bun run src/cli/setup-guard.ts --mode prod --root .

# Auf PROD: direkter Aufruf muss abbrechen
sudo bash deploy/setup.sh --env prod
# → PROD cannot provision itself

# Nach dem Lauf
bun run verify:prod
```

## Fehlerbilder

| Symptom | Ursache | Lösung |
|---|---|---|
| `PROD cannot provision itself` | Aufruf auf PROD ohne `--remote` | Auf DEV ausführen |
| `triggered by DEV` | `PLATFORM_REMOTE_ORIGIN` fehlt | Nur über `setup.sh --env all` starten |
| SSH verweigert | Key/User/Host falsch | `PROD_SSH_*` prüfen, Key auf PROD hinterlegen |
| halb konfiguriert | Abbruch mitten im Lauf | erneut ausführen; Apply ist idempotent |
