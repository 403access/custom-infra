---
sidebar_position: 4
title: Installation
description: "Installation und Inbetriebnahme der Plattform auf TEST und des Portals auf PROD."
---

# Installation

:::note Aktueller Stand
Die Plattform wurde am 06.12.2026 auf **TEST** installiert und am 07.12.2026 um das produktive
Portal auf **PROD** ergänzt. TEST und PROD sind getrennte Hosts; PROD betreibt nur das Portal.
Die konkreten Läufe sind in den
[Setup-Berichten](https://github.com/403access/custom-infra/tree/main/docs) dokumentiert.
:::

## Voraussetzungen

| Was | Detail |
|---|---|
| TEST-Server | Debian/Ubuntu, systemd, feste IP, `sudo`, Docker-fähig; aktuell 2 vCPU / 3.8 GiB |
| PROD-Server | Debian/Ubuntu, Host-nginx auf 80/443, Docker + Compose; aktuell 4 vCPU / 7.8 GiB |
| TEST → PROD | SSH-Key des Deploy-Users `fadmin`, passwortloses `sudo` für die Deploy-Schritte |
| DNS | `servicetest.richard-fischer.de` und `service.richard-fischer.de`; Plattform-Subdomains über die Wildcard `*.servicetest…`, siehe [DNS und TLS](operations/dns-tls) |
| Firewall | nur 80/443 öffentlich; Admin-Ports per VPN/SSH-Tunnel |
| Mail (optional) | Relay für Uptime-Kuma-Alarme |
| Sentry | nur auf Hosts mit ~8–16 GiB RAM; auf dem aktuellen TEST-Host deaktiviert |

## 1. Repository auf TEST bereitstellen

```bash
sudo mkdir -p /opt/platform
sudo chown "$USER" /opt/platform
git clone https://github.com/403access/custom-infra.git /opt/platform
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
- `KUMA_ADMIN_PASSWORD`
- auf TEST: `PROD_SSH_HOST`, `PROD_SSH_USER`, `PROD_DEPLOY_PATH`
- Sentry nur bei `SENTRY_ENABLED=true`: `SENTRY_ADMIN_EMAIL`, `SENTRY_ADMIN_PASSWORD`

Validieren:

```bash
bun run validate:config --env all
```

## 3. TEST installieren

```bash
sudo bash deploy/setup.sh --env dev
```

Phasen:

1. **Preflight** – Tools, Docker, Ports, Adresspool, Erreichbarkeit.
2. **Netzwerke** – `platform`, `coolify`.
3. **Coolify** – offizieller Installer, Admin, Registration zu.
4. **Gitea** – Container, Admin, OAuth-App.
5. **Uptime Kuma** – Container, Admin, Monitors, Benachrichtigung.
6. **Sentry** – nur wenn `SENTRY_ENABLED=true`.
7. **Integrationen** – Coolify-Source, Webhooks, Kuma, optional Sentry-Projekt/DSN.
8. **Verifikation** – Health und Cross-System-Pfade.

Der Befehl ist idempotent. Ein zweiter Lauf meldet „keine Änderungen“ statt Duplikate zu erzeugen.

## 4. PROD bereitstellen

PROD wird **nicht** vom Laptop provisioniert. Der Provisionierungsweg führt von TEST über SSH.
Für das Portal existiert zusätzlich die `main`-Pipeline: Ein Pull-Request-Merge nach `main` baut
das Image auf TEST und überträgt es per `docker save | ssh docker load` nach PROD.

```bash
# von TEST aus, nur für die Provisionierung
sudo bash deploy/setup.sh --env prod
```

:::warning PROD ist bewusst minimal
Auf PROD laufen keine Plattformdienste. Gitea, Coolify, Uptime Kuma und Sentry bleiben auf TEST.
Der produktive Stack besteht aus Host-nginx, Portal-App und MariaDB 11.4. Details und Rollback:
[Produktion (PROD)](operations/production).
:::

## 5. Ergebnis prüfen

```bash
bun run verify:dev
```

Erwartet: alle konfigurierten TEST-Dienste `OK` und der Webhook vorhanden. Sentry wird nur geprüft,
wenn `SENTRY_ENABLED=true`. `verify:prod` ist nur für eine vollständige Plattform auf PROD gedacht
und für den aktuellen minimalen PROD-Host nicht anwendbar.

Zusätzliche PROD-Checks:

```bash
curl -fsS -o /dev/null -w '%{http_code}\n' https://service.richard-fischer.de/
curl -fsS -o /dev/null -w '%{http_code} %{redirect_url}\n' https://bestellung.richard-fischer.de/
```

## Teil-Läufe

```bash
sudo bash deploy/setup.sh --env dev              # nur TEST
sudo bash deploy/setup.sh --env prod             # von TEST: PROD remote
sudo bash deploy/setup.sh --env prod --dry-run   # nur Plan
sudo bash deploy/setup.sh --env all --skip-verify
```

## Nach der Installation

1. Passwörter im Passwortmanager ablegen.
2. `/data/coolify/source/.env` und `/data/.platform/` extern sichern.
3. Backup-Ziel konfigurieren und ersten Lauf testen: [Backup](operations/backup).
4. Firewall prüfen: [Security](operations/security).
5. Uptime-Kuma-Monitore prüfen (5/5 grün); Mail-Alert noch einrichten.
6. Wildcard-DNS/TLS für die Plattform-Subdomains nachziehen: [DNS und TLS](operations/dns-tls).
