---
sidebar_position: 5
title: Troubleshooting
---

# Troubleshooting

## Setup

| Symptom | Ursache | Lösung |
|---|---|---|
| `configuration file not found` | `*.env` fehlt | Beispiel kopieren, ausfüllen |
| `declares ENVIRONMENT=…` | falsche Datei | Datei und `--env` angleichen |
| `port … already in use` | fremder Prozess | Prozess beenden oder Port ändern |
| `DOCKER_ADDRESS_POOL_BASE contains SERVER_IP` | Pool überlappt Server | freien Bereich wählen |
| `PROD cannot provision itself` | direkter PROD-Aufruf | auf DEV ausführen |
| `triggered by DEV` | Remote-Marker fehlt | `setup.sh --env all` auf DEV |

## Gitea

| Symptom | Ursache | Lösung |
|---|---|---|
| Admin fehlt | Passwortregeln | starkes Passwort setzen, Apply |
| Webhook 401 | Secret mismatch | Apply erneut |
| `git clone` scheitert | Netzwerk/URL | `http://gitea:3000` intern prüfen |
| Registrierung offen | Env nicht angewandt | `setup.sh --env dev` |

## Coolify

| Symptom | Ursache | Lösung |
|---|---|---|
| UI 502 | Container startet | `docker logs coolify`, Health abwarten |
| `Invalid Root User` | Passwort zu schwach | starkes Passwort, Container neu erzeugen |
| Source fehlt | `gitea_apps` nicht geschrieben | Tinker-Log prüfen, Apply |
| Build `Could not resolve host: gitea` | Netzwerk fehlt | `docker network connect coolify gitea` |

## Uptime Kuma

| Symptom | Ursache | Lösung |
|---|---|---|
| Setup-Seite offen | Admin nicht erstellt | `40-uptime-kuma.sh` erneut |
| Kein Alarm | Mail fehlt | `SMTP_*` + `MAIL_ALERT_TO`, Apply |
| Monitor fehlt | Apply übersprungen | `apply` erneut |

## Sentry

| Symptom | Ursache | Lösung |
|---|---|---|
| `_health/` 502 | Web startet noch | 2–5 Minuten warten, Logs |
| Kein Token | Bootstrap fehlgeschlagen | `/data/.platform/sentry-api-token.json` löschen, Apply |
| 401 API | Token ungültig | Token rotieren |
| Keine Events | DSN fehlt | DSN in App setzen |

## Allgemein

```bash
docker ps --format 'table {{.Names}}\t{{.Status}}\t{{.Ports}}'
docker compose ls
bun run verify:dev --json
```

Logs:

```bash
docker logs --tail 200 gitea
docker logs --tail 200 coolify
docker logs --tail 200 uptime-kuma
docker compose --project-name sentry logs --tail 200 web
```
