---
sidebar_position: 3
title: Installation
---

# Installation

## Voraussetzungen

| Was | Detail |
|---|---|
| Server | Ubuntu/Debian, systemd, feste IP, `sudo` |
| DEV → PROD | SSH-Key des Deploy-Users, passwortloses `sudo` für die Setup-Schritte |
| DNS | `gitea.`, `coolify.`, `uptime.` (und optional `sentry.`) zeigen auf die jeweilige Umgebung; Details: [DNS und TLS](operations/dns-tls) |
| Firewall | nur 80/443 öffentlich; Admin-Ports per VPN/Tunnel |
| Docker-Adresspool | frei wählbarer Bereich, der keine LAN/VPN-Route überlappt |
| Mail (optional) | Relay, das die Server-IP akzeptiert |

## 1. Repository auf DEV bereitstellen

```bash
sudo mkdir -p /opt/platform
sudo chown "$USER" /opt/platform
git clone <repository> /opt/platform
cd /opt/platform
```

## 2. Konfiguration anlegen

```bash
cp config/environments/dev.example.env  config/environments/dev.env
cp config/environments/prod.example.env config/environments/prod.env
chmod 600 config/environments/*.env
$EDITOR config/environments/dev.env config/environments/prod.env
```

Pflichtwerte:

- `SERVER_IP`, `PUBLIC_DOMAIN`
- `GITEA_ADMIN_EMAIL`, `GITEA_ADMIN_PASSWORD`
- `COOLIFY_ROOT_EMAIL`, `COOLIFY_ROOT_PASSWORD`
- `KUMA_ADMIN_PASSWORD`, `SENTRY_ADMIN_EMAIL`, `SENTRY_ADMIN_PASSWORD`
- auf DEV: `PROD_SSH_HOST`, `PROD_SSH_USER`, `PROD_DEPLOY_PATH`

Validieren:

```bash
bun run validate:config --env all
```

## 3. Ein Befehl

```bash
sudo bash deploy/setup.sh --env all
```

Phasen:

1. **Preflight** – Tools, Ports, Adresspool, Erreichbarkeit.
2. **Netzwerke** – `platform`, `coolify`.
3. **Coolify** – offizieller Installer, Admin, Registration zu.
4. **Gitea** – Container, Admin, OAuth-App.
5. **Uptime Kuma** – Container, Admin, Monitors, Benachrichtigung.
6. **Sentry** – offizieller Self-Hosted-Stack, Superuser.
7. **Integrationen** – Coolify-Source, Webhooks, Kuma, Sentry-Projekt/DSN.
8. **Verifikation** – Health und Cross-System-Pfade.

## 4. Ergebnis prüfen

```bash
bun run verify:dev
bun run verify:prod
```

Erwartet: alle vier Dienste `OK`, Webhook vorhanden, Sentry-Projekt erreichbar.

## Teil-Läufe

```bash
sudo bash deploy/setup.sh --env dev              # nur DEV
sudo bash deploy/setup.sh --env prod             # von DEV: PROD remote
sudo bash deploy/setup.sh --env prod --dry-run   # nur Plan
sudo bash deploy/setup.sh --env all --skip-verify
```

## Nach der Installation

1. Passwörter im Passwortmanager ablegen.
2. `/data/coolify/source/.env` und `/data/sentry/.env` extern sichern.
3. Backup-Ziel konfigurieren und ersten Lauf testen: [Backup](operations/backup).
4. Firewall prüfen: [Security](operations/security).
5. Sentinel-Monitors im Kuma-UI sichten.
