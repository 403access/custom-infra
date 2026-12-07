---
sidebar_position: 5
title: Troubleshooting
description: "Symptom-, Ursache- und Lösungstabellen für Setup, Dienste und PROD-Pipeline."
---

# Troubleshooting

## Setup

| Symptom | Ursache | Lösung |
|---|---|---|
| `configuration file not found` | `*.env` fehlt | Beispiel kopieren, ausfüllen |
| `declares ENVIRONMENT=…` | falsche Datei | Datei und `--env` angleichen |
| `port … already in use` | fremder Prozess | Prozess beenden oder Port ändern |
| `DOCKER_ADDRESS_POOL_BASE contains SERVER_IP` | Pool überlappt Server | freien Bereich wählen |
| `PROD cannot provision itself` | direkter PROD-Aufruf | auf TEST ausführen |
| `triggered by DEV` | Remote-Marker fehlt | `setup.sh --env prod` auf TEST |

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
| Build `Could not resolve host: gitea` | Host-Validierung nach dem Klonen; `gitea` löst auf dem Host nicht auf | `127.0.0.1 gitea` in `/etc/hosts`; `00-preflight.sh` ergänzt es, siehe [Host-Änderungen](host-changes) |
| `Permission denied (publickey)` für `root@172.19.0.1` | root-SSH aus Docker-Bridges oder fail2ban | [Host-Änderungen](host-changes) prüfen; Docker-Bereiche in fail2ban/UFW erlauben |
| Gitea-Source `isConnected()` false | `refresh_token`/`expires_at` fehlen beim Personal Access Token | Provisioner/Apply prüfen, siehe [Host-Änderungen](host-changes) |

## Uptime Kuma

| Symptom | Ursache | Lösung |
|---|---|---|
| Setup-Seite offen | Admin nicht erstellt | `40-uptime-kuma.sh` erneut |
| Kein Alarm | Mail fehlt | [`configure-smtp.sh`](email), dann Testalarm |
| Monitor fehlt | Apply übersprungen | `apply` erneut |

## Sentry

Sentry ist auf dem aktuellen TEST-Host deaktiviert (`SENTRY_ENABLED=false`). Fehlerbilder treten
erst nach einer Aktivierung auf.

| Symptom | Ursache | Lösung |
|---|---|---|
| `_health/` 502 | Web startet noch | 2–5 Minuten warten, Logs |
| Kein Token | Bootstrap fehlgeschlagen | `/data/.platform/sentry-api-token.json` löschen, Apply |
| 401 API | Token ungültig | Token rotieren |
| Keine Events | DSN fehlt | DSN in App setzen |
| Keine Sentry-Container | `SENTRY_ENABLED=false` | bewusst; nur auf Hosts mit genug RAM aktivieren |

## PROD-Pipeline

| Symptom | Prüfen |
|---|---|
| PR-Merge auf `main` deployt nicht | Gitea-Hook aktiv? `journalctl -u fischer-prod-webhook`; UFW `:8099` von `172.19.0.0/16` erlaubt? |
| Receiver antwortet 401 | Hook-Secret in `/etc/fischer-prod-deploy.env` und im Gitea-Hook müssen identisch sein |
| Deploy bricht ab | `journalctl -u fischer-prod-webhook`; SSH-Key `/root/.ssh/fischer-prod-deploy`; Platz in `/srv` |
| Öffentlich 502 | App-Container gesund? `docker ps`; `curl 127.0.0.1:8088`; `nginx -t` |
| Status-Seite leer | `portal-status.service` und Rechte auf `system.json` prüfen |
| Restore nötig | Provider-Aufgabe | Netcup-Administrator mit Host und Wiederherstellungspunkt beauftragen |
| Uptime Kuma zeigt Gitea/Coolify down | Monitore zeigen auf `127.0.0.1` statt auf die Docker-Bridge; siehe [Status](../status) |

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
