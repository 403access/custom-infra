---
sidebar_position: 3
title: Status & offene Punkte
description: "Aktueller Betriebsstand: Plattform auf intern, TEST und PROD als Coolify-Services auf dem PROD-Host."
---

# Status & offene Punkte

**Stand:** 08.12.2026  
**Kurzfassung:** Die Migration ist abgeschlossen. Die Plattform läuft auf `intern`; TEST und PROD
laufen als Coolify-Services auf dem PROD-Host, Builds laufen auf PROD mit lokaler Registry. Push-
und PR-Webhooks sind verifiziert, Previews funktionieren inklusive Cleanup, `servicetest` ist
öffentlich mit TLS erreichbar. Der alte `servicetest`-VPS ist stillgelegt.

## Umgebungen

| | TEST | PROD |
|---|---|---|
| Plattform | `intern` (Gitea, Coolify, Uptime Kuma, Doku, Receiver) | `intern` |
| Portal-Host | PROD-Host `service` / `159.195.210.155` | PROD-Host `service` / `159.195.210.155` |
| Portal-URL | `https://servicetest.richard-fischer.de` | `https://service.richard-fischer.de` |
| Runtime | Coolify-Service `fischer-portal-test-coolify`, `127.0.0.1:8089` | Coolify-Service `fischer-portal-prod-coolify`, `127.0.0.1:8088` |
| Build | Receiver (intern) → Build auf PROD → Registry → Coolify | dito |
| Edge | Host-nginx (80/443) | Host-nginx (80/443) |
| Sentry | `SENTRY_ENABLED=false` | nicht installiert |

## Was live ist

| Komponente | Zustand |
|---|---|
| PROD Portal | `app-n8jzy5b4…` healthy, `fischer-portal-prod-coolify`, `127.0.0.1:8088` |
| PROD MariaDB | `fischer-portal-prod-db-1` healthy, 78 Tabellen |
| TEST Portal | `app-6bwcqrc…` healthy, `fischer-portal-test-coolify`, `127.0.0.1:8089` |
| TEST Daten | `/srv/fischer-portal-test/{data,live-db}` |
| nginx | `service`/`bestellung` (PROD), `servicetest` (TEST), HTTP → HTTPS |
| Receiver | `fischer-deploy-webhook.service` auf intern, `:8099/health` → ok |
| Gitea-Hook | Hook 6: `push` + `pull_request`, HMAC |
| Deploy-Historie | `http://deploys.intern.richard-fischer.de/` |
| Previews | receiver-basiert, `pr-<ID>.servicetest…`, Cleanup bei PR-Ende |
| Uptime Kuma | 5/5 Monitore grün (Gitea, Coolify, Coolify realtime, Portal TEST, Portal PROD) |
| Alter Testserver | `servicetest` / `62.83.133.82` stillgelegt |

## Verifikation (08.12.2026)

| Check | Ergebnis |
|---|---|
| `https://service.richard-fischer.de/` | 200, Login-Seite |
| `https://servicetest.richard-fischer.de/` | 200, eigenes TLS-Zertifikat |
| PROD-App `127.0.0.1:8088` / TEST-App `127.0.0.1:8089` | 200 |
| PROD-Datenbank | 78 Tabellen |
| Push-Webhook | `develop` → Build `8a176de9…`, danach `5c35b2f4…`, TEST redeployed |
| PR-Webhook | PR #11: Preview deployt, HTTPS 200, Cleanup nach Close |
| Deploy-Historie | `test`, `prod`, `preview-11` Einträge |
| TLS | `service`/`bestellung` bis 2027-02-16; `servicetest` bis 2027-03-08; Previews pro PR |
| Alter VPS | Port 22 geschlossen, Deploy-Key entfernt |

## Offene Punkte

### Priorität 1 – Betrieb und Sicherheit

- [ ] Echten Login mit einem PROD-Benutzer testen (Dokumente, Personalbereich, Rechnungen).
- [ ] Eine echte Rechnung inkl. ZUGFeRD/X-Rechnung auf PROD erzeugen und archivieren.
- [ ] Coolify-Sentinel für den PROD-Server deaktivieren (PROD darf intern nicht erreichen; sonst
      „out of sync“).
- [ ] Security-Check-Warnungen beheben: öffentliche Admin-Ports und Zugriffe bewerten.
- [ ] Uptime-Kuma-Mail-Alert einrichten (SMTP) und mit einer Testmail prüfen.
- [ ] PROD-Reboot in einem Wartungsfenster testen (automatischer 04:30-Reboot nach Kernel-Updates).

### Priorität 2 – Zugriff und Secrets

- [ ] VPN + Split-DNS für `*.intern.richard-fischer.de` → `192.168.16.10` (Admin).
- [ ] Alte `*.servicetest`-DNS-Einträge löschen und Netcup-Vertrag des alten VPS kündigen (Admin).
- [ ] 2FA in Coolify und Gitea aktivieren; Secrets im Passwortmanager ablegen.
- [ ] Gitea-Token, Webhook-Secret und Coolify-Token gemäß Plan rotieren.
- [ ] DB-Migrationsprozess für PROD festlegen und testen (der App-Deploy führt keine Migrationen aus).

### Priorität 3 – Aufräumen und Beobachten

- [ ] Restore-Weg mit dem Netcup-Administrator einmal proben.
- [ ] Testalarm bei Deploy-/Receiver-Fehler an den Mail-Kanal senden.
- [ ] Uptime-Kuma-Monitore für MariaDB und den Rechnungsdienst (`:8090/status`) ergänzen.
- [ ] Alten gestoppten PROD-App-Container/Compose-Stack nach Ablauf des Rollback-Fensters entfernen.
- [ ] Entscheiden, ob `bestellung.richard-fischer.de` dauerhaft nur der 301 bleibt.

## Berichte und Quellen

- [Phase 0 – Backup](https://github.com/403access/custom-infra/blob/main/docs/reports/2026-12-08-phase0-backup.md)
- [Phase 4/5 – Deploy-Pfad und TEST-Stack](https://github.com/403access/custom-infra/blob/main/docs/reports/2026-12-08-phase4-5-deploy-test.md)
- [Plattform-Fixes – Proxy, Docs, Reboot](https://github.com/403access/custom-infra/blob/main/docs/reports/2026-12-08-platform-fixes-proxy-docs-reboot.md)
- [Coolify-Hybrid – TEST](https://github.com/403access/custom-infra/blob/main/docs/reports/2026-12-08-coolify-hybrid-test.md)
- [Previews – Phase 2](https://github.com/403access/custom-infra/blob/main/docs/reports/2026-12-08-previews-phase2.md)
- [Produktion (PROD) – Runbook](operations/production)
- [Roadmap](roadmap)
