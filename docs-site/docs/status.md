---
sidebar_position: 3
title: Status & offene Punkte
description: "Aktueller Betriebsstand von TEST und PROD, Verifikationsergebnisse und offene Punkte."
---

# Status & offene Punkte

**Stand:** 07.12.2026, 02:00 CET  
**Kurzfassung:** PROD ist live und gesund. TEST ist verifiziert. Offen sind vor allem echte
PROD-Tests, DNS/TLS für die Plattform-Subdomains, Offsite-Backup/Restore und die Reparatur der
Uptime-Kuma-Monitore.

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
| PROD Backups | täglich 01:30 nach `/var/backups/mariadb`; 30 Tagesläufe + 5 Pre-Deploy-Dumps |
| Uptime Kuma | Monitore für Gitea/Coolify sind falsch konfiguriert; keine Benachrichtigungen |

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
| TLS | gültig bis 2027-02-16 |

### PROD-Login

![PROD-Login](/img/reports/01-prod-login.png)

### TEST-Portal nach Login

![TEST-Portal-Dashboard](/img/reports/09-portal-dashboard.png)

### Coolify auf TEST

![Coolify-Dashboard](/img/reports/07-service-coolify.png)

### Uptime Kuma – aktueller Monitoring-Gap

![Uptime-Kuma-Dashboard](/img/reports/08-service-uptime-kuma.png)

## Offene Punkte

Die maßgebliche, detaillierte Checkliste steht in
[`docs/roadmap/07-open-items.md`](https://github.com/403access/custom-infra/blob/main/docs/roadmap/07-open-items.md).

### Priorität 1 – vor dem nächsten Produktionsschritt

- [ ] Echten Login mit einem PROD-Benutzer testen (Dokumente, Personalbereich, Rechnungen).
- [ ] Eine echte Rechnung inkl. ZUGFeRD/X-Rechnung auf PROD erzeugen und archivieren.
- [ ] Offsite-Backup (`BACKUP_REMOTE`) konfigurieren und einen vollständigen Restore in einer
      leeren Umgebung testen.
- [ ] Uptime-Kuma-Monitore reparieren: URLs auf `http://172.20.3.1:3000/api/healthz` und
      `http://172.20.3.1:8000/api/health`, PROD-Monitor aufnehmen, Mail-Alert einrichten.
- [ ] PROD-Reboot in einem Wartungsfenster testen.

### Priorität 2 – Plattform und Zugriff

- [ ] Wildcard-DNS `*.servicetest.richard-fischer.de` in Netcup anlegen (oder drei A-Records) und
      `sudo bash /opt/platform/deploy/ops/issue-certs.sh dev` ausführen.
      Siehe [Wildcard-DNS](operations/dns-wildcard).
- [ ] 2FA in Coolify und Gitea aktivieren; Secrets im Passwortmanager ablegen.
- [ ] Gitea-Token und Webhook-Secret einmal probeweise rotieren.
- [ ] DB-Migrationsprozess für PROD festlegen und testen. Der App-Deploy führt keine Migrationen
      aus.
- [ ] Alten Coolify-Compose-Service (`khn9…`) und den deaktivierten `bestellportal`-Vhost nach
      Ablauf des Rollback-Fensters entfernen.

### Priorität 3 – Aufräumen und Beobachten

- [ ] TEST-Systemseite auf das container-aware Status-Skript von PROD umstellen.
- [ ] Backup-Retention und Plattenverbrauch beobachten (`/var/backups/mariadb` wächst ~87 MB/Tag).
- [ ] PR-Vorschauen entscheiden oder eine separate, zustandslose Preview-App planen.
- [ ] Entscheiden, ob `bestellung.richard-fischer.de` dauerhaft nur der 301 bleibt.

## Berichte und Quellen

- [PROD-Statusbericht mit Screenshots](https://github.com/403access/custom-infra/blob/main/docs/reports/2026-12-07-prod-status.md)
- [Setup-Report PROD](https://github.com/403access/custom-infra/blob/main/docs/setup-report-2026-12-07-prod.md)
- [Setup-Report TEST](https://github.com/403access/custom-infra/blob/main/docs/setup-report-2026-12-06.md)
- [Produktion (PROD) – Runbook](operations/production)
- [Roadmap](roadmap)
