---
sidebar_position: 4
title: Installation
description: "Installation und Inbetriebnahme der Plattform auf intern und der Portale auf dem PROD-Host."
---

# Installation

:::note Aktueller Stand
Die Plattform läuft seit dem 08.12.2026 auf **intern**; TEST und PROD laufen als Coolify-Services
auf dem **PROD-Host**. Der alte Testserver ist stillgelegt. Die konkreten Läufe sind in den
[Setup-Berichten](https://github.com/403access/custom-infra/tree/main/docs) dokumentiert.
:::

## Voraussetzungen

| Was | Detail |
|---|---|
| Plattform-Server | Debian/Ubuntu, systemd, feste IP, `sudo`, Docker-fähig; aktuell `intern` 2 vCPU / 3.8 GiB |
| PROD-Server | Debian/Ubuntu, Host-nginx auf 80/443, Docker; aktuell `service` 4 vCPU / 7.8 GiB |
| intern → PROD | SSH-Key des Deploy-Users `fischerdeploy`, passwortloses `sudo` nur für Build/Preview |
| DNS | `servicetest.`/`service.`/`bestellung.` auf den PROD-Host; `*.intern` für die Plattform, `*.servicetest` für Previews; siehe [DNS und TLS](operations/dns-tls) |
| Firewall | öffentlich nur SSH und 80/443 der Portale; Plattform-UIs und Admin-Ports per VPN/SSH-Tunnel |
| Mail (optional) | Relay für Uptime-Kuma-Alarme |
| Sentry | nur auf Hosts mit ~8–16 GiB RAM; auf dem aktuellen intern-Host deaktiviert |

## 1. Repository auf intern bereitstellen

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
- auf intern: `PROD_SSH_HOST`, `PROD_SSH_USER`, `PROD_DEPLOY_PATH`
- Sentry nur bei `SENTRY_ENABLED=true`: `SENTRY_ADMIN_EMAIL`, `SENTRY_ADMIN_PASSWORD`

Validieren:

```bash
bun run validate:config --env all
```

## 3. Plattform auf intern installieren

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

PROD wird **nicht** vom Laptop provisioniert. Der Provisionierungsweg führt von intern über SSH.
Für die Portale existiert zusätzlich die Pipeline: Ein Pull-Request-Merge nach `main` (bzw.
`develop` für TEST) lässt intern den Commit nach PROD streamen; PROD baut das Image, pusht in die
lokale Registry und Coolify deployt den App-Container.

```bash
# von intern aus, nur für die Plattform-Provisionierung
sudo bash deploy/setup.sh --env prod
```

:::warning PROD ist bewusst minimal
Auf PROD laufen keine Plattformdienste. Gitea, Coolify, Uptime Kuma und Sentry bleiben auf intern.
Der PROD-Host betreibt Host-nginx, die Coolify-Services für TEST/PROD und MariaDB 11.4. Details
und Rollback: [Produktion (PROD)](operations/production).
:::

## 5. Ergebnis prüfen

```bash
bun run verify:dev
```

Erwartet: alle konfigurierten Dienste `OK` und der Webhook vorhanden. Sentry wird nur geprüft,
wenn `SENTRY_ENABLED=true`. `verify:prod` ist nur für eine vollständige Plattform auf PROD gedacht
und für den aktuellen minimalen PROD-Host nicht anwendbar.

Zusätzliche PROD-Checks:

```bash
curl -fsS -o /dev/null -w '%{http_code}\n' https://service.richard-fischer.de/
curl -fsS -o /dev/null -w '%{http_code} %{redirect_url}\n' https://bestellung.richard-fischer.de/
```

## Teil-Läufe

```bash
sudo bash deploy/setup.sh --env dev              # Plattform auf intern
sudo bash deploy/setup.sh --env prod             # von intern: PROD remote
sudo bash deploy/setup.sh --env prod --dry-run   # nur Plan
sudo bash deploy/setup.sh --env all --skip-verify
```

## Nach der Installation

1. Passwörter im Passwortmanager ablegen.
2. Netcup-Backup für beide Server durch den Administrator bestätigen lassen:
   [Backup (Netcup)](operations/backup).
3. Firewall prüfen: [Security](operations/security).
4. Uptime-Kuma-Monitore prüfen (5/5 grün); Mail-Alert noch einrichten.
5. Wildcard-DNS für `*.intern` (Plattform) und `*.servicetest` (Previews) prüfen:
   [DNS und TLS](operations/dns-tls).
