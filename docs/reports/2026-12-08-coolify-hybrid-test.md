# Coolify-Hybrid für TEST – Build auf PROD, Deployment/Tracking über Coolify

**Datum:** 08.12.2026
**Hosts:** `intern` (Coolify, Gitea, Receiver), PROD-Host (Build, Registry, Stacks)
**Bezug:** [ADR 0006](../adr/0006-consolidate-test-onto-prod-host.md) ·
[Runbook](../runbooks/consolidate-test-server.md) ·
[Phase 4/5](2026-12-08-phase4-5-deploy-test.md)

## Ausgangslage

Coolify läuft auf `intern`, Gitea ebenfalls. Ein Coolify-Deployment auf dem
PROD-Host klont aber **auf PROD**:

- `gitea` löst nur im Docker-Netz von `intern` auf.
- `gitea.intern.richard-fischer.de` zeigt auf die NAT-Adresse von `intern`;
  Ports `3000` und `2222` sind von PROD aus geschlossen.

Eine Git-basierte Coolify-Ressource auf PROD scheitert daher am Clone. Zusätzlich
gilt: PROD empfängt nur (alle Verbindungen `intern → PROD`), es gibt keine
Verbindung `PROD → intern`.

## Lösung: Hybrid

Der Build bleibt auf PROD, Coolify übernimmt Deployment und Historie:

```text
develop push → Gitea (intern) → Receiver (intern)
  → SSH → Build auf PROD
  → Push nach 127.0.0.1:5000/fischer-portal-app:test (lokale Registry auf PROD)
  → bestehenden TEST-Stack (8089) per --force-recreate aktualisieren
  → Coolify-API (intern) → Service auf PROD (8091) neu deployen
```

Alle Schritte laufen von `intern` nach PROD. PROD baut, pusht lokal und wird
von Coolify über das lokale Registry-Image neu gestartet.

### Komponenten

| Ort | Komponente | Details |
|---|---|---|
| PROD | `fischer-registry` | `registry:2`, `127.0.0.1:5000`, Daten in `/srv/fischer-registry` |
| PROD | `fischer-build-deploy` | baut, taggt/pusht `127.0.0.1:5000/fischer-portal-app:<target>` und versioniert; `--force-recreate` für die App |
| intern | `fischer-deploy` | nach erfolgreichem Build `POST /api/v1/deploy?uuid=<service>` an Coolify |
| intern | `/etc/fischer-deploy.env` | `COOLIFY_URL`, `COOLIFY_TOKEN` (in Single Quotes), `COOLIFY_TEST_SERVICE` |
| intern | Coolify-Server `prod` | User `coolify`, Proxy **Custom (None)** |
| intern | Coolify-Service | `fischer-portal-test-coolify` (Docker Compose Empty), Image `127.0.0.1:5000/fischer-portal-app:test`, Port `8091`, Named Volumes, `PREVIEW_SEED=auto` |

### Warum eine lokale Registry?

Coolify führt bei Compose-Ressourcen immer `docker compose pull --ignore-buildable`
aus. Ein nur lokal vorhandenes Image (`fischer-portal-app:test`) würde beim Pull
scheitern. Das Registry auf `127.0.0.1:5000` macht das Image für Coolify
pullbar, ohne es öffentlich zu exponieren. Docker vertraut `127.0.0.0/8`
standardmäßig, daher war kein Daemon-Neustart nötig.

### Warum Docker Compose Empty?

Coolify kann Compose-Definitionen ohne Git-Quelle speichern („Docker Compose
Empty“ → User-defined Service). Damit entfällt der Clone auf PROD. Die Quelle
bleibt der bestehende Build-Pfad; Coolify deployt nur das fertige Image.

## Nachweise

| Prüfung | Ergebnis |
|---|---|
| Registry | `/v2/` 200, Push/Pull getestet |
| Build + Push | `:test` und versionierter Tag in `127.0.0.1:5000` |
| Coolify-API-Trigger | `{"deployments":[{"message":"Service fischer-portal-test-coolify started..."}]}` |
| Coolify-Service 8091 | Container healthy, Image `sha256:f50b64…`, HTTP 200 |
| Receiver-TEST 8089 | per `--force-recreate` auf dasselbe Image aktualisiert, HTTP 200 |
| PROD 8088 | unverändert, HTTP 200 |
| Registry-Digest | `sha256:f50b64c39e4878688793a6bb861fc61d6df7e3fec7bfe11aa9ec55fc5900f269` |

## TEST-Cutover (erledigt)

Der Coolify-Service nutzt jetzt die echten Testdaten und Port 8089:

- App-Daten: `/srv/fischer-portal-test/data`
- DB: `/srv/fischer-portal-test/live-db` (+ `live-db-init`)
- Der alte Receiver-Stack `fischer-portal-test` wurde gestoppt und entfernt.
- Das Build-Skript baut für TEST nur noch und pusht; der Coordinator triggert Coolify.
- Nachweis: App healthy, Image `sha256:7f2156…`, 78 Tabellen, `8089` 200, `8088` 200.

## Deploy-Historie

Coolify 4.5.2 speichert für User-defined Services keine Deployment-Historie
(`application_deployment_queues` betrifft nur Applications; eine
`service_deployment_queues`-Tabelle gibt es nicht). Deshalb schreibt der
Coordinator nach jedem Build eine Zeile nach
`/var/lib/fischer-deploy/history.jsonl`:

```json
{"ts":"…","target":"test","commit":"23086d868e41","build":"ok","coolify":"ok"}
```

Ein kleiner Bun-Dienst (`fischer-deploy-history.service`, `127.0.0.1:8095`)
rendert die Seite; nginx liefert sie unter
`http://deploys.intern.richard-fischer.de/` (intern/VPN). Der Commit ist mit
Gitea verlinkt; die Seite zeigt Zeit, Ziel, Commit, Build- und Coolify-Status.

## Stilllegung `servicetest`

- Finales Backup off-host archiviert und per Checksummen geprüft.
- Timer und Container auf `servicetest` gestoppt, Docker deaktiviert.
- Alter Deploy-Key `fischer-prod-deploy@servicetest` auf PROD entfernt.
- Host `62.83.133.82` per `shutdown -h now` abgeschaltet (Port 22 closed).
- Offen (Admin/Netcup): alte `*.servicetest`-DNS-Einträge löschen und Vertrag
  kündigen.

## PROD-Cutover (erledigt)

Die PROD-App (8088) ist jetzt ein Coolify-Service
(`fischer-portal-prod-coolify`, UUID `n8jzy5b4eewedw1vgoh9frpu`), der nur den
app-Container verwaltet und dem bestehenden Netzwerk `fischer-portal-prod_default`
beitritt. Die DB `fischer-portal-prod-db-1` bleibt unverändert.

- App-only-Compose, `DB_HOST=db`, `/var/lib/bestellportal`, `TESTSYSTEM=false`.
- Vor dem Wechsel: `:previous` = aktuelles `:prod`, DB-Dump
  `/root/prod-pre-cutover-2026-12-08-1436.sql.gz` (78 Tabellen, gzip ok).
- Alter App-Container `fischer-portal-prod-app-1` gestoppt; Coolify-App
  `app-n8jzy5b4…` healthy auf 8088.
- Nachweis: `8088` 200, `https://service.richard-fischer.de/` 200, 78 Tabellen,
  Deploy-Historie `prod 222ea27e03c4 build=ok coolify=ok`.
- Rollback: `:previous` → `:prod` + Redeploy, oder alter Compose-Stack
  (`fischer-portal-prod`) mit unveränderter DB.

## Offen

1. **Admin:** VPN/Split-DNS für `*.intern`, alte `*.servicetest`-DNS-Einträge
   löschen, Netcup-Vertrag für den alten VPS kündigen.
2. **Webhook-End-to-End:** echter Push auf `develop`/`main` (der manuelle
   Coordinator-Pfad ist für TEST und PROD verifiziert; der PR-Webhook für
   Previews ist ebenfalls verifiziert).
3. **Token-Rotation:** Die ersten Coolify-API-Tokens wurden durch Shell-Parsing
   (`|`) bzw. durch Terminalausgabe kompromittiert; das aktive Token wurde neu
   erstellt und in Single Quotes gespeichert.

## Sicherheit

- Registry und Coolify-Token bleiben lokal auf PROD bzw. intern.
- Coolify erreicht PROD ausschließlich über den `coolify`-SSH-User
  (`docker`-Gruppe, `NOPASSWD`); PROD initiiert keine Verbindung zurück.
- `fail2ban` auf PROD ignoriert die Egress-IPs von intern, damit
  Validierungs-/Deploy-Verbindungen den Receiver nicht aussperren.
