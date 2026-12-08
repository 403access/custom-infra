---
sidebar_position: 3
title: Security
description: "Netzwerk-, SSH- und Secret-Härtung für TEST und PROD."
---

# Security

## Netzwerk

### TEST

| Port | Dienst | Exposition |
|---|---|---|
| 80/443 | nginx-Edge-Proxy | öffentlich |
| 8000 | Coolify UI/API | gefiltert, nur per SSH-Tunnel/VPN |
| 3000 | Gitea HTTP | gefiltert, nur über nginx |
| 2222 | Gitea SSH | öffentlich, nur Key-Auth |
| 3001 | Uptime Kuma | gefiltert, nur per SSH-Tunnel/VPN |
| 9000 | Sentry | deaktiviert |
| 8099 | Deploy-Receiver | nur aus den Docker-Bridges `172.19.0.0/16` und `172.20.0.0/16` |
| 6001/6002/3306 | Coolify Realtime / Datenbanken | gefiltert |

### PROD

| Port | Dienst | Exposition |
|---|---|---|
| 80/443 | Host-nginx | öffentlich |
| 8088 | Portal-App | nur `127.0.0.1`, kein öffentlicher Port |
| 3306 | MariaDB | nur im Compose-Netz, nicht veröffentlicht |
| 22 | SSH | key-only für `fadmin` |

## Sichere Defaults

- Gitea-Registrierung aus, Anmeldung erforderlich.
- Coolify-Registrierung aus, erster Admin vom Installer erzeugt.
- Kuma-Setup-Seite sofort geschlossen.
- Sentry: Superuser nur für Administratoren, Projektzugriff über Teams (wenn aktiviert).
- Keine Docker-Socket-Mounts außer bei bewusst betriebenen Tools.
- PROD-Portal und MariaDB sind nicht öffentlich exponiert.

## Secrets

- Dateien mit Modus `0600`, Besitzer `root`.
- Keine Secrets in Git, Tickets, Chats oder Logs.
- `safeJson`/`redact` entfernen bekannte Werte und Token-Muster aus Ausgaben.
- Wichtige Dateien: `/etc/fischer-deploy.env`, `/srv/fischer-portal-prod/live.env`,
  `/srv/fischer-portal-test/test.env`, `~/.config/gitea/intern-token`.
- Rotation: [Secret-Rotation](../workflows/secret-rotation).

## SSH

Der menschliche Login ist getrennt: intern `devuser` (Root über `su -`), PROD `fadmin` mit
Key-Auth und passwortlosem `sudo`. Der Deploy-User `fischerdeploy` auf PROD darf nur
`/usr/local/sbin/fischer-build-deploy` und die Preview-Skripte per sudo ausführen. Der Deploy-Key
liegt nur auf intern unter `/root/.ssh/fischer-deploy`; der private Key wird nie gelesen, kopiert
oder ausgegeben.

```bash
# Deploy-Key auf intern (nur per Pfad verwenden)
sudo ls -l /root/.ssh/fischer-deploy
```

### Coolify-SSH (intern)

Auf intern gibt es keinen separaten `deploy`-User. Coolify provisioniert den localhost per SSH als
`root`, aber **nur aus den Docker-Bridges** (`Match Address 172.18/19/20.0.0/16`,
`PermitRootLogin prohibit-password`). Öffentliches root-Login bleibt deaktiviert; fail2ban
ignoriert die Docker-Bereiche, UFW erlaubt Port 22 von dort. Details, Prüfbefehle und der Rückbau
stehen in [Host- und Integrationsänderungen](host-changes).

## Updates

- Images pinnen, bewusst aktualisieren.
- Sicherheitsupdates des Hosts automatisch einspielen.
- Sentry-Release-Notes vor jedem Upgrade lesen (falls aktiviert).
- PROD-App-Updates laufen ausschließlich über die `main`-Pipeline, nicht über manuelle
  Container-Bastelei.

## Prüfen und härten

```bash
# Nur prüfen (Exit 1 bei Fehlern)
sudo bash deploy/ops/security-check.sh dev
sudo bash deploy/ops/security-check.sh prod --json

# Dateirechte setzen (Standard)
sudo bash deploy/ops/harden.sh

# SSH-Passwortlogin deaktivieren (erst nach Key-Login-Test!)
sudo bash deploy/ops/harden.sh --ssh

# Firewall-Empfehlungen anzeigen (ändert nichts)
sudo bash deploy/ops/harden.sh --firewall
```

## Checkliste vor Go-Live

- [ ] Firewall: nur 80/443 öffentlich.
- [ ] Alle Admin-Passwörter im Passwortmanager.
- [ ] `config/environments/*.env` Modus `0600`.
- [ ] Netcup-Backup durch den Administrator bestätigt und Restore-Weg dokumentiert.
- [ ] `bun run verify:dev` grün und PROD-Portal öffentlich erreichbar.
- [ ] E2E auf TEST grün.
- [ ] 2FA in Coolify und Gitea aktiviert (offener Punkt).
