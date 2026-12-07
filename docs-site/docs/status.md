---
sidebar_position: 3
title: Status & offene Punkte
description: "Aktueller Betriebsstand von TEST und PROD, Verifikationsergebnisse und offene Punkte."
---

# Status & offene Punkte

**Stand:** 07.12.2026  
**Kurzfassung:** PROD ist live und gesund. TEST ist verifiziert, die Uptime-Kuma-Monitore sind
repariert und **5/5 grün**, die Plattform-Subdomains sind per HTTPS erreichbar. Offen sind vor
allem echte PROD-Tests, Offsite-Backup/Restore, der Mail-Alert und die Security-Check-Warnungen.

## Umgebungen

| | TEST | PROD |
|---|---|---|
| Host | `servicetest` / `62.83.133.82` | `service` / `159.195.210.155` |
| OS / Ressourcen | Debian 13, 2 vCPU, 3.8 GiB | Debian 13, 4 vCPU, 7.8 GiB, 125 GB |
| Portal | `https://servicetest.richard-fischer.de` | `https://service.richard-fischer.de` |
| Runtime | Coolify-App, Branch `develop` | Docker Compose `fischer-portal-prod`, `main` |
| Edge | nginx | Host-nginx 1.26.3 |
| Plattformdienste | Gitea, Coolify, Uptime Kuma, Deploy-Receiver | keine |
| Sentry | `SENTRY_ENABLED=false` | nicht installiert |

## Was live ist

| Komponente | Zustand |
|---|---|
| PROD Portal-App | `fischer-portal-prod-app-1`, healthy, `fischer-portal-app:prod` |
| PROD MariaDB | `fischer-portal-prod-db-1`, healthy, `mariadb:11.4` |
| PROD nginx | nginx `portal`-Vhost aktiv, HTTP → HTTPS, `bestellung.*` → 301 |
| TEST Coolify | App `Fischer Portal (Git)`, Branch `develop`, Deployments grün |
| TEST Deploy-Receiver | `fischer-prod-webhook.service`, aktiv, `:8099/health` → `ok` |
| PROD Pipeline | `main`-Push → Build auf TEST → `docker save \| ssh docker load` → Compose-Restart |
| PROD Backups | täglich 01:30 nach `/var/backups/mariadb`; 30 Tagesläufe + 5 Pre-Deploy-Dumps aus dem Legacy-Ablauf, nur lokal; der aktuelle Deploy dumpt nicht |
| Uptime Kuma | **5/5 Monitore grün** (Gitea, Coolify, Coolify realtime, Portal TEST, Portal PROD); kein Mail-Kanal |
| TEST Plattform-Subdomains | `gitea.`, `coolify.`, `uptime.` per HTTPS erreichbar, Wildcard-TLS bis 2027-03-07 |

## Verifikation (07.12.2026)

| Check | Ergebnis |
|---|---|
| `https://service.richard-fischer.de/` | 200, Login-Seite |
| `https://bestellung.richard-fischer.de/` | 301 → `/bestellung/` |
| `https://servicetest.richard-fischer.de/` | 200, TESTSYSTEM-Banner |
| PROD-App auf `127.0.0.1:8088` | 200 |
| PROD-Datenbank | 78 Tabellen |
| Container | App und DB `healthy` |
| Rechnungsdienst im Container | `/status` erreichbar auf `:8090` |
| Deploy-Pipeline | viermal verifiziert, inkl. Rollback-Pfad |
| Uptime Kuma | 5/5 Monitore online, inkl. `Portal PROD` (200) |
| TEST Plattform-Subdomains | `coolify`/`gitea`/`uptime` per HTTPS erreichbar, TLS gültig bis 2027-03-07 |
| Backups | TEST: letzte Plattform- und Portal-Backups mit `sha256sum -c` OK; PROD nur lokal |
| Security-Check TEST | 7× OK, 2× WARN (öffentliche Admin-Ports) |
| TLS | gültig bis 2027-02-16 |

### PROD-Login

![PROD-Login](/img/reports/01-prod-login.png)

### TEST-Portal nach Login

![TEST-Portal-Dashboard](/img/reports/09-portal-dashboard.png)

### Coolify auf TEST

![Coolify-Dashboard](/img/reports/07-service-coolify.png)

### Uptime Kuma – fünf Monitore online

![Uptime-Kuma-Dashboard](/img/reports/08-service-uptime-kuma.png)

## Offene Punkte

Die maßgebliche, detaillierte Checkliste steht in
[`docs/roadmap/07-open-items.md`](https://github.com/403access/custom-infra/blob/main/docs/roadmap/07-open-items.md).

### Priorität 1 – vor dem nächsten Produktionsschritt

- [ ] Echten Login mit einem PROD-Benutzer testen (Dokumente, Personalbereich, Rechnungen).
- [ ] Eine echte Rechnung inkl. ZUGFeRD/X-Rechnung auf PROD erzeugen und archivieren.
- [ ] Offsite-Backup nachrüsten und einen vollständigen Restore in einer leeren Umgebung testen:
      `BACKUP_REMOTE` für das Plattform-Backup; TEST-Portal- und PROD-Backup brauchen einen
      separaten Offsite-Schritt.
- [ ] Security-Check-Warnungen beheben: öffentliche Admin-Ports `2222/3000/3001/8000` sowie
      `6001/6002/8088/8099` einschränken oder bewusst dokumentieren.
- [ ] Uptime-Kuma-Mail-Alert einrichten (SMTP-Auth ergänzen) und mit einer Testmail prüfen. Die
      Monitore sind repariert (fünf online, inkl. `Portal PROD`); offen ist nur der Alarmkanal.
      Das Skript dafür ist [`deploy/ops/configure-smtp.sh`](operations/email); es konfiguriert
      Gitea, Kuma und Coolify gemeinsam.
- [ ] PROD-Reboot in einem Wartungsfenster testen.

### Priorität 2 – Plattform und Zugriff

- [x] Wildcard-DNS `*.servicetest.richard-fischer.de` und TLS für `coolify.`, `gitea.` und
      `uptime.` (Zertifikat bis 2027-03-07, Auto-Renew aktiv).
- [ ] 2FA in Coolify und Gitea aktivieren; Secrets im Passwortmanager ablegen.
- [ ] Gitea-Token und Webhook-Secret einmal probeweise rotieren.
- [ ] DB-Migrationsprozess für PROD festlegen und testen. Der App-Deploy führt keine Migrationen
      aus.
- [ ] Alten Coolify-Compose-Service (`khn9…`) und den deaktivierten `bestellportal`-Vhost nach
      Ablauf des Rollback-Fensters entfernen. Stand 07.12.2026: `app-khn9…`/`db-khn9…` existieren
      noch als gestoppte Container.

### Priorität 3 – Aufräumen und Beobachten

- [ ] TEST-Systemseite auf das container-aware Status-Skript von PROD umstellen.
- [ ] PROD-Statusseite im Browser mit einem echten Benutzer prüfen (Dienste, Sicherungen, Ordnergrößen).
- [ ] Backup-Retention und Plattenverbrauch beobachten (`/var/backups/mariadb` wächst ~87 MB/Tag).
- [ ] Testalarm bei Deploy-/Receiver-Fehler an denselben Mail-Kanal senden.
- [ ] Uptime-Kuma-Monitore für MariaDB und den Rechnungsdienst (`:8090/status`) ergänzen.
- [ ] Rollback-Fenster terminieren (Enddatum und Verantwortlichen festlegen).
- [x] PR-Vorschauen sind aktiv: PR nach `develop` → Coolify-Preview mit eigenem HTTP-01-Zertifikat;
      am 07.12.2026 mit PR #9 inklusive Login und Aufräumen geprüft.
- [ ] Entscheiden, ob `bestellung.richard-fischer.de` dauerhaft nur der 301 bleibt.

## Berichte und Quellen

- [PROD-Statusbericht mit Screenshots](https://github.com/403access/custom-infra/blob/main/docs/reports/2026-12-07-prod-status.md)
- [Setup-Report PROD](https://github.com/403access/custom-infra/blob/main/docs/setup-report-2026-12-07-prod.md)
- [Setup-Report TEST](https://github.com/403access/custom-infra/blob/main/docs/setup-report-2026-12-06.md)
- [Produktion (PROD) – Runbook](operations/production)
- [Roadmap](roadmap)
