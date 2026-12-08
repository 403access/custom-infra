---
sidebar_position: 5
title: Konfiguration
description: "Konfigurationsdateien, Umgebungsvariablen und Secrets der Plattform."
---

# Konfiguration

Das Repository nutzt `config/environments/{dev,prod}.env` für die Plattform-Provisionierung.
Der Portal-Deploy/Receiver nutzt zusätzlich `/etc/fischer-deploy.env` auf intern; die
Portal-Services lesen ihre Werte aus der Coolify-Environment.

| Datei | Wo | Zweck |
|---|---|---|
| `config/environments/dev.env` | intern/Repo | Plattform-Provisionierung TEST |
| `config/environments/prod.env` | intern/Repo | Plattform-Provisionierung (historisch) |

Die echten Dateien sind per `.gitignore` ausgeschlossen. Die Beispiele
(`*.example.env`) sind vollständig kommentiert und enthalten nur Platzhalter. Die produktiven
Werte liegen auf intern in `/etc/fischer-deploy.env` (Deploy/Receiver, `0600`) und in der
Coolify-Environment; die Plattform-Provisionierung nutzt die Repo-Dateien
`config/environments/*.env` auf intern.

Die aktuelle Belegung:

| Variable | TEST | PROD |
|---|---|---|
| `PUBLIC_DOMAIN` | `servicetest.richard-fischer.de` | `service.richard-fischer.de` |
| `SERVER_IP` | `159.195.210.155` | `159.195.210.155` |
| `ENVIRONMENT` | `dev` | `prod` |
| `SENTRY_ENABLED` | `false` | `false` |
| `PROD_SSH_USER` | `fischerdeploy` | – |

## Regeln

1. `ENVIRONMENT` muss zur Datei und zum Zielserver passen.
2. `DEPLOY_ORIGIN` ist immer `dev` (Environment-Wert der Plattform). PROD akzeptiert
   Automatisierung nur von intern.
3. `SERVER_IP` ist die feste Adresse; interne URLs werden daraus abgeleitet.
4. `PUBLIC_DOMAIN` ist ein DNS-Suffix ohne Schema/Pfad. Subdomains:
   `gitea.`, `coolify.`, `uptime.`, `sentry.`.
5. Ports müssen eindeutig sein. `80`/`443` gehören dem Host-nginx; Coolify 4.5.2 bringt keinen
   eigenen Proxy mit. `8080` ist der interne Coolify-Webhook-Port.
6. Secrets gehören in die Datei (Modus `0600`) oder in die Prozessumgebung.

## Wichtige Variablen

### Allgemein

| Variable | Default | Bedeutung |
|---|---|---|
| `ENVIRONMENT` | – | `dev` oder `prod` |
| `DEPLOY_ORIGIN` | `dev` | immer `dev` |
| `PUBLIC_DOMAIN` | – | DNS-Suffix, z. B. `servicetest.richard-fischer.de` |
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
| `SENTRY_ENABLED` | `true` | `false` lässt Sentry auf kleinen Hosts komplett aus; aktuell auf TEST und PROD `false` |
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
| `SMTP_USER` | leer | SMTP-Anmeldung, i. d. R. die Mailadresse |
| `SMTP_PASSWORD` | leer | SMTP-Passwort; nur auf dem Server, Datei `0600` |
| `SMTP_FROM` / `SMTP_FROM_NAME` | – / `Platform` | Absender |
| `MAIL_ALERT_TO` | leer | Empfänger der Kuma-Alarme |

Die Werte werden am einfachsten mit [`deploy/ops/configure-smtp.sh`](operations/email) gesetzt. Das
Skript konfiguriert ausschließlich Gitea, Uptime Kuma und Coolify; es installiert keinen
systemweiten Mailserver und öffnet keinen SMTP-Port.

### Backups

Backups werden vom Netcup-Administrator auf Provider-Ebene erstellt. Es gibt **keine**
`BACKUP_DIR`-, `BACKUP_KEEP`- oder `BACKUP_REMOTE`-Variablen mehr; unbekannte `BACKUP_*`-Einträge
in einer alten Environment-Datei werden ignoriert und können entfernt werden. Details:
[Backup (Netcup)](operations/backup).

### PROD-Ziel (nur TEST)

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

## PROD-Portal

Der PROD-Stack wird nicht vollständig aus `prod.env` betrieben. Seine Laufzeitwerte liegen separat:

| Datei / Variable | Zweck |
|---|---|
| `/srv/fischer-portal-prod/live.env` | App-, Datenbank- und Compose-Secrets (Modus `0600`) |
| `/etc/fischer-deploy.env` | Deploy-Key, PROD-Ziel, Gitea-Token und Webhook-Secret auf intern |
| `/srv/fischer-portal-prod/docker-compose.yml` | Fallback: App + MariaDB, Port `127.0.0.1:8088` |
| `/etc/nginx/sites-available/portal` | Öffentlicher Vhost für `service.richard-fischer.de` |

Der reguläre PROD-Betrieb läuft über den Coolify-Service `fischer-portal-prod-coolify`; die
Compose-Datei bleibt als Fallback. Siehe [Produktion (PROD)](operations/production).

## Sentry

Sentry ist im Zielbild enthalten, aber auf dem aktuellen TEST-Host wegen des RAM-Bedarfs
abgeschaltet (`SENTRY_ENABLED=false`). Solange der Wert `false` ist, werden keine
Sentry-Container, kein Projekt und kein DSN erzeugt. Die zugehörigen Variablen bleiben in der
Beispieldatei dokumentiert, damit eine spätere Aktivierung ohne Modelländerung möglich ist.
