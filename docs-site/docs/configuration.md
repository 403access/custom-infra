---
sidebar_position: 4
title: Konfiguration
---

# Konfiguration

Alle Einstellungen liegen in zwei Dateien:

| Datei | Wo | Zweck |
|---|---|---|
| `config/environments/dev.env` | DEV | DEV-Stack und PROD-Ziel |
| `config/environments/prod.env` | DEV und PROD | PROD-Stack |

Die echten Dateien sind per `.gitignore` ausgeschlossen. Die Beispiele
(`*.example.env`) sind vollständig kommentiert und enthalten nur Platzhalter.

## Regeln

1. `ENVIRONMENT` muss zur Datei und zum Zielserver passen.
2. `DEPLOY_ORIGIN` ist immer `dev`. PROD akzeptiert Automatisierung nur von DEV.
3. `SERVER_IP` ist die feste Adresse; interne URLs werden daraus abgeleitet.
4. `PUBLIC_DOMAIN` ist ein DNS-Suffix ohne Schema/Pfad. Subdomains:
   `gitea.`, `coolify.`, `uptime.`, `sentry.`.
5. Ports müssen eindeutig sein. `80`, `443`, `8080` sind für den Coolify-Proxy reserviert.
6. Secrets gehören in die Datei (Modus `0600`) oder in die Prozessumgebung.

## Wichtige Variablen

### Allgemein

| Variable | Default | Bedeutung |
|---|---|---|
| `ENVIRONMENT` | – | `dev` oder `prod` |
| `DEPLOY_ORIGIN` | `dev` | immer `dev` |
| `PUBLIC_DOMAIN` | – | DNS-Suffix, z. B. `platform.example.com` |
| `PUBLIC_SCHEME` | `https` | URLs in Doku und Sentry |
| `SERVER_IP` | – | feste Server-IP |
| `TIMEZONE` | `UTC` | Zeitzone für alle Dienste |
| `DATA_DIR` | `/data` | persistentes Datenverzeichnis |
| `DOCKER_ADDRESS_POOL_BASE` | `172.20.0.0/14` | Docker-Netzbereich |
| `DOCKER_ADDRESS_POOL_SIZE` | `24` | Subnetzgröße |

### Gitea

| Variable | Default | Bedeutung |
|---|---|---|
| `GITEA_IMAGE` | `gitea/gitea:1.24` | gepinnte Version |
| `GITEA_HTTP_PORT` / `GITEA_SSH_PORT` | `3000` / `2222` | Ports |
| `GITEA_ADMIN_USER` | `platform-admin` | Admin (nicht `admin`) |
| `GITEA_ADMIN_EMAIL` | – | Admin-Mail |
| `GITEA_ADMIN_PASSWORD` | – | starkes Passwort, >= 12 Zeichen |
| `GITEA_DISABLE_REGISTRATION` | `true` | keine Selbstregistrierung |
| `GITEA_REQUIRE_SIGNIN` | `true` | nichts ist anonym sichtbar |
| `GITEA_DEFAULT_BRANCH` | `main` | Default-Branch |
| `GITEA_TEST_REPO` | `platform-smoke` | Smoke-Repo, leer = keines |
| `GITEA_WEBHOOK_ORGS` | `all` | `all`, Liste oder leer |

### Coolify

| Variable | Default | Bedeutung |
|---|---|---|
| `COOLIFY_IMAGE` | `ghcr.io/coollabsio/coolify:4.5.2` | gepinnte Version |
| `COOLIFY_PORT` | `8000` | UI/API-Port |
| `COOLIFY_AUTOUPDATE` | `false` | bewusste Updates |
| `COOLIFY_ROOT_USERNAME` / `_EMAIL` | `admin` / – | erster Admin |
| `COOLIFY_ROOT_PASSWORD` | – | starkes Passwort |
| `COOLIFY_API_TOKEN` | leer | wird beim ersten Apply erzeugt |

### Uptime Kuma

| Variable | Default | Bedeutung |
|---|---|---|
| `KUMA_IMAGE` | `louislam/uptime-kuma:2` | Major 2 |
| `KUMA_PORT` | `3001` | UI-Port |
| `KUMA_ADMIN_USER` | `admin` | Admin |
| `KUMA_ADMIN_PASSWORD` | – | starkes Passwort |
| `KUMA_INTERVAL` | `60` | Prüfintervall in Sekunden |

### Sentry

| Variable | Default | Bedeutung |
|---|---|---|
| `SENTRY_ENABLED` | `true` | `false` lässt Sentry auf kleinen Hosts komplett aus |
| `SENTRY_IMAGE` | `getsentry/sentry:24.12.0` | Release-Tag des Wrapper-Stacks |
| `SENTRY_PORT` | `9000` | Web-Port |
| `SENTRY_HOME` | `/opt/sentry-self-hosted` | Installationsverzeichnis |
| `SENTRY_ADMIN_EMAIL` | – | erster Superuser |
| `SENTRY_ADMIN_PASSWORD` | – | starkes Passwort |
| `SENTRY_API_TOKEN` | leer | wird beim ersten Apply erzeugt |
| `SENTRY_ORGANIZATION` | `platform` | Organisations-Slug |
| `SENTRY_PROJECT` | `applications` | Projekt-Slug |
| `SENTRY_TEAM` | `platform` | Team-Slug |
| `SENTRY_DSN` | leer | wird nach dem Apply eingetragen |

### Mail (optional)

| Variable | Default | Bedeutung |
|---|---|---|
| `SMTP_HOST` | leer | leer = Mail aus |
| `SMTP_PORT` | `25` | Relay-Port |
| `SMTP_TLS` | `none` | `none`, `starttls`, `tls` |
| `SMTP_TLS_VERIFY` | `true` | Zertifikat prüfen |
| `SMTP_FROM` / `SMTP_FROM_NAME` | – / `Platform` | Absender |
| `MAIL_ALERT_TO` | leer | Empfänger der Kuma-Alarme |

### Backups

| Variable | Default | Bedeutung |
|---|---|---|
| `BACKUP_DIR` | `/var/backups/platform` | Ziel, nicht in `DATA_DIR` |
| `BACKUP_KEEP` | `7` | Anzahl lokaler Backups |
| `BACKUP_REMOTE` | leer | optionales rsync-Ziel |

### PROD-Ziel (nur DEV)

| Variable | Default | Bedeutung |
|---|---|---|
| `PROD_SSH_HOST` | – | PROD-Server |
| `PROD_SSH_USER` | `deploy` | Deploy-User |
| `PROD_SSH_PORT` | `22` | SSH-Port |
| `PROD_DEPLOY_PATH` | `/opt/platform` | Zielverzeichnis |

## Secrets

- Werte werden nie geloggt: `safeJson` und `redact` ersetzen bekannte Secrets und typische
  Token-Muster.
- Der Plan enthält nur Referenzen (`secretSource: coolify-gitea-source`), nie Werte.
- OAuth-Client-Secret und Webhook-Secret werden unter `/data/.platform/` mit Modus `0600`
  gespeichert, weil APIs sie nicht erneut ausgeben.
- Rotation: [Secret-Rotation](workflows/secret-rotation).
