---
sidebar_position: 3
title: Security
---

# Security

## Netzwerk

| Port | Dienst | Exposition |
|---|---|---|
| 80/443 | nginx-Edge-Proxy (Coolify-Proxy ist in 4.5.2 nicht installiert) | öffentlich |
| 8000 | Coolify UI/API | VPN oder SSH-Tunnel |
| 3000 | Gitea HTTP | intern / WAF |
| 2222 | Gitea SSH | nur für Entwickler |
| 3001 | Uptime Kuma | VPN oder SSH-Tunnel |
| 9000 | Sentry | VPN oder WAF mit TLS |
| 22 | SSH | nur Admin-Netze |

## Sichere Defaults

- Gitea-Registrierung aus, Anmeldung erforderlich.
- Coolify-Registrierung aus, erster Admin vom Installer erzeugt.
- Kuma-Setup-Seite sofort geschlossen.
- Sentry: Superuser nur für Administratoren, Projektzugriff über Teams.
- Keine Docker-Socket-Mounts außer bei bewusst betriebenen Tools.

## Secrets

- Dateien mit Modus `0600`, Besitzer `root`.
- Keine Secrets in Git, Tickets, Chats oder Logs.
- `safeJson`/`redact` entfernen bekannte Werte und Token-Muster aus Ausgaben.
- Rotation: [Secret-Rotation](../workflows/secret-rotation).

## SSH

```bash
# Deploy-User auf PROD
useradd -m -s /bin/bash deploy
mkdir -p /home/deploy/.ssh && chmod 700 /home/deploy/.ssh
# public key eintragen, dann:
visudo -f /etc/sudoers.d/platform-deploy
# deploy ALL=(root) NOPASSWD: /usr/bin/bash /opt/platform/deploy/setup.sh *
```

Der Deploy-User darf nur das Setup-Skript mit `sudo` ausführen, nicht beliebige Befehle.

### Testumgebung: Coolify-SSH

Auf dem Testsystem gibt es keinen separaten `deploy`-User. Coolify provisioniert den localhost per
SSH als `root`, aber **nur aus den Docker-Bridges** (`Match Address 172.18/19/20.0.0/16`,
`PermitRootLogin prohibit-password`). Öffentliches root-Login bleibt deaktiviert; der menschliche
Login ist `fadmin`. fail2ban ignoriert die Docker-Bereiche, UFW erlaubt Port 22 von dort. Details,
Prüfbefehle und der Rückbau stehen in [Host- und Integrationsänderungen](host-changes).

Für PROD ist weiterhin der eingeschränkte Deploy-User das Ziel; die Testumgebung ist bewusst
pragmatischer.

## Updates

- Images pinnen, bewusst aktualisieren.
- Sicherheitsupdates des Hosts automatisch einspielen.
- Sentry-Release-Notes vor jedem Upgrade lesen.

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
- [ ] Backup getestet und offsite kopiert.
- [ ] `bun run verify:dev` und `verify:prod` grün.
- [ ] E2E auf DEV grün.
