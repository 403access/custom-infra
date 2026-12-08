# Phase 4–5 – Deploy-Pfad und TEST-Stack auf PROD

**Datum:** 08.12.2026, 03:30–03:40 CET
**Hosts:** `intern` (Plattform/Receiver), PROD-Host (Build + TEST-Stack)
**Bezug:** [ADR 0006](../adr/0006-consolidate-test-onto-prod-host.md) ·
[Runbook](../runbooks/consolidate-test-server.md)

## Ergebnis

Der Deploy-Pfad läuft jetzt vollständig ohne `servicetest`:

```
git push → Gitea (intern)
        → Deploy-Receiver (intern :8099, HMAC)
        → SSH (fischerdeploy@PROD)
        → fischer-build-deploy (PROD, systemd-Scope)
        → docker build auf PROD
        ├─ main    → fischer-portal-prod (app neu, DB unverändert)
        └─ develop → fischer-portal-test (app neu, DB unverändert)
```

## Komponenten

| Ort | Komponente | Details |
|---|---|---|
| intern | `fischer-deploy-webhook.service` | Bun 1.4.5, `/opt/fischer-deploy/webhook-server.ts`, `:8099` |
| intern | `/usr/local/sbin/fischer-deploy` | holt Commit aus lokalem Gitea, `git archive` → SSH |
| intern | `/etc/fischer-deploy.env` | HMAC-Secret, Gitea-Token, SSH-Key-Pfad (0600) |
| intern | `/root/.ssh/fischer-deploy` | eigener Key, Public Key auf PROD |
| intern | Gitea Hook 4 | `http://host.docker.internal:8099/hooks/gitea`, push |
| intern | Gitea Hook 5 | Coolify behält PR-Events, **kein** `push` mehr |
| PROD | User `fischerdeploy` | uid 996, kein sudo außer Build-Skript |
| PROD | `/usr/local/sbin/fischer-build-deploy` | validiert Target/Commit, baut, deployt, rollt zurück |
| PROD | `/etc/sudoers.d/fischerdeploy-build` | nur `fischer-build-deploy *` |
| PROD | `/srv/fischer-build/{prod,test}` | Build-Kontexte, letzte 5 werden behalten |
| PROD | `/var/log/fischer-build-deploy.log` | Build-/Deploy-Protokoll |

## TEST-Stack auf PROD

Der vorbereitete Staging-Stack wurde zum TEST-Stack:

| Ressource | Wert |
|---|---|
| Compose-Projekt | `fischer-portal-test` |
| Verzeichnis | `/srv/fischer-portal-test` |
| App-Port | `127.0.0.1:8089` |
| Daten | `/srv/fischer-portal-test/data` (91 MB Testdaten) |
| DB | `/srv/fischer-portal-test/live-db` (initialisiert) |
| Env | `/srv/fischer-portal-test/test.env` (0600) |
| Limits | App 768 MB / 1 CPU, DB 512 MB / 1 CPU |
| Hostname | `servicetest.richard-fischer.de` (nginx-HTTP-Vhost) |
| Swap | 4 GB `/swapfile` auf PROD ergänzt |

PROD selbst bleibt unverändert: eigener Compose-Stack, eigene DB, eigene Volumes, Port 8088.

## Nachweise

| Prüfung | Ergebnis |
|---|---|
| TEST-Deploy `develop` `23086d868e41` | Build auf PROD, `:test`, Container healthy, HTTP 200 auf 8089 |
| TEST über nginx (`Host: servicetest…`) | HTTP 200, Testsystem-Banner sichtbar |
| PROD-Deploy `main` `222ea27e03c4` | Build auf PROD, `:prod`, Container healthy, HTTP 200 auf 8088 |
| Extern `https://service.richard-fischer.de` | 200 |
| Rollback-Tags | `fischer-portal-app:previous` / `:previous-test` |
| Build-Isolation | `systemd-run --scope MemoryMax=4G CPUQuota=200%` |

## Sicherheit

- Receiver nur intern/Docker erreichbar; UFW erlaubt 8099 ausschließlich aus `172.16.0.0/12`.
- Gitea-Token: `write:repository` für `olivermolnar`, Datei 0600, nicht im Repository.
- Deploy-Key auf PROD: eigener User `fischerdeploy`, sudo nur für das Build-Skript.
- Build-Skript validiert `prod|test` und Commit-SHA; keine freien Argumente.
- PROD-Deploy fasst DB, `/var/lib/bestellportal`, `live.env` und Compose nicht an.

## Offen (Phase 6–7)

1. **DNS (erledigt):** `servicetest.richard-fischer.de` zeigt jetzt auf
   `159.195.210.155` (Netcup, TTL 24 h).
2. **TLS (erledigt):** Certbot-Zertifikat für `servicetest.richard-fischer.de`
   ausgestellt (gültig bis 2027-03-08), HTTP→HTTPS-Redirect aktiv.
3. **End-to-End-Webhook:** erster echter Push auf `develop`/`main`; der manuelle
   Coordinator-Pfad ist bereits erfolgreich getestet.
4. **Stilllegung `servicetest` (erledigt):** finales Backup off-host archiviert,
   Container/Timer gestoppt, Docker deaktiviert, alter PROD-Key entfernt, Host
   `62.83.133.82` abgeschaltet. Offen nur noch Netcup-Vertrag/DNS (Admin).

## Aufgabe für den Admin (DNS)

Bitte im Netcup-DNS ändern:

| Eintrag | Alt | Neu | TTL |
|---|---|---|---|
| `servicetest.richard-fischer.de` A | `62.83.133.82` | `159.195.210.155` | 300 |

Nach dem Cutover können `gitea.servicetest…`, `coolify.servicetest…`, `uptime.servicetest…`,
`infra.servicetest…` und die Preview-Wildcard `*.servicetest…` gelöscht werden; die Plattform
läuft unter `*.intern.richard-fischer.de`. Der alte Testserver `62.83.133.82` wird danach
stillgelegt.

## Finales Test-Backup

Vor der Stilllegung wurde der Test-Stack gesichert:

| Artefakt | Größe |
|---|---|
| `bestellportal-test-db.sql.gz` | 25 KB |
| `bestellportal-test-data.tgz` (`/var/lib/bestellportal`) | 84 MB |
| `bestellportal-legacy-srv.tgz` (`/srv/bestellportal`) | 3.2 MB |
| `SHA256SUMS` | — |

Off-Host-Kopie: `credentials/collected-2026-12-08/final-test/` (97 MB), Checksummen geprüft.

