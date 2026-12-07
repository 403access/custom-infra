---
sidebar_position: 12
title: PR-Vorschauen (Coolify + HTTP-01)
description: "Automatische, isolierte Coolify-Preview-Deployments für Pull Requests nach develop – inklusive per-Preview-HTTP-01-Zertifikaten."
---

# PR-Vorschauen (Coolify + HTTP-01)

:::info Status
Die Preview-Infrastruktur und der HTTP-01-TLS-Controller sind implementiert und mit einem manuell
gestarteten Preview-Stack verifiziert. Der **Coolify-Preview-Job** für diese Compose-App schlägt
aktuell jedoch vor dem Start der Container fehl (siehe „Bekanntes Problem“). Bis das behoben ist,
werden PR-Vorschauen nicht automatisch erzeugt.
:::

Ziel: Jeder Pull Request nach `develop` bekommt eine isolierte Vorschau unter

```text
https://pr-<PR-ID>.servicetest.richard-fischer.de
```

mit eigenem Zertifikat, eigener Datenbank, eigenen Dateien und ohne Produktionsdaten.

## Ablauf

```text
Pull Request nach develop (opened / synchronized / reopened)
  │
  ▼
Gitea pull_request-Webhook
  │
  ▼
Coolify legt eine ApplicationPreview an und startet den Preview-Build
  │
  ├─ App-Container mit zufälligem Host-Port
  ├─ MariaDB-Container mit eigenem Datenverzeichnis
  └─ eigene Dateien unter /var/lib/bestellportal-pr-<ID>
  │
  ▼
portal-preview-router (Bun, systemd-Timer)
  ├─ findet den veröffentlichten Port
  ├─ trägt pr-<ID> → Port in die nginx-Map ein
  ├─ stellt per certbot --webroot ein HTTP-01-Zertifikat aus
  └─ schreibt einen nginx-443-Server-Block
  │
  ▼
https://pr-<ID>.servicetest.richard-fischer.de
```

## Komponenten

| Komponente | Ort / Aufgabe |
|---|---|
| Gitea-Hook | Repo-Hook 5, Events `push` + `pull_request` |
| Coolify | App `Fischer Portal (Git)`, Preview-Deployments aktiviert |
| Preview-Compose | `docker-compose.yml`, zufälliger Loopback-Port (`127.0.0.1::80`) |
| Preview-DB | MariaDB im Compose-Stack, Schema wird beim Start angelegt |
| Preview-Seed | `PREVIEW_SEED=auto` erkennt `SERVICE_NAME_APP=app-pr-<ID>` |
| TLS-Controller | `/opt/portal-preview/preview-router.ts` (Bun) |
| Certbot | `/usr/bin/certbot certonly --webroot -w /var/www/hub` |
| nginx-Map | `/etc/nginx/conf.d/portal-preview-ports.map` |
| nginx-Vhost | `/etc/nginx/sites-available/preview` (80 → HTTPS, ACME) |
| Per-Preview-TLS | `/etc/nginx/sites-available/preview-<ID>` (vom Controller erzeugt) |
| Zertifikate | `/etc/letsencrypt/live/pr-<ID>.servicetest.richard-fischer.de/` |
| Timer | `portal-preview-router.timer`, alle 10 s |

## Datenisolation

| Ressource | Pfad / Wert |
|---|---|
| DB-Daten | `/srv/fischer-portal-stack/db-pr-<ID>` |
| Dateien | `/var/lib/bestellportal-pr-<ID>` |
| Compose-Netz | `unybh02lltjm3wfy6eig3bh0-<ID>` |
| App-Port | zufälliger Port auf `127.0.0.1` |
| Admin-Login | `preview-admin` |
| Admin-Passwort | Coolify-Env `PREVIEW_ADMIN_PASSWORD` (Scope Preview) |

Beim ersten Start führt der Entrypoint aus:

1. Warten auf die Preview-Datenbank.
2. `sql/schema.sql` einspielen, falls die DB leer ist.
3. Minimalen `lager`/`filialen`-Datensatz für `aach` anlegen.
4. `preview-admin` mit dem Passwort aus `PREVIEW_ADMIN_PASSWORD` anlegen.

Es werden **keine Produktionsdaten** kopiert.

## Zertifikate: HTTP-01 pro Preview

Es gibt **kein Wildcard-Zertifikat**. Jede Preview bekommt ein eigenes Let's-Encrypt-Zertifikat für
den exakten Namen `pr-<ID>.servicetest.richard-fischer.de`:

```bash
certbot certonly --webroot -w /var/www/hub \
  --cert-name pr-<ID>.servicetest.richard-fischer.de \
  -d pr-<ID>.servicetest.richard-fischer.de \
  --non-interactive --agree-tos --keep-until-expiring
```

Der Host-nginx beantwortet `/.well-known/acme-challenge/` für alle `pr-*`-Namen über den
Wildcard-DNS-Record. Deshalb ist **kein Netcup-API-Zugang** nötig.

Vorteile:

- kein DNS-API-Zugang,
- keine Wildcard-Kosten,
- jedes Preview-Zertifikat ist exakt auf seinen Hostnamen beschränkt.

Grenzen:

- ein Zertifikat pro Preview,
- Let's Encrypt limitiert neue Zertifikate auf ca. **50 pro registrierter Domain und Woche**,
- Ausstellung dauert nach dem Container-Start etwa 10–60 Sekunden,
- langlebige PRs brauchen eine normale Zertifikatserneuerung (der System-Certbot übernimmt das,
  solange die Preview-Datei existiert),
- Zertifikate erscheinen in Certificate Transparency.

## Bekanntes Problem: Coolify-Preview-Job

Beim Test mit PR #6 wurde die `ApplicationPreview` angelegt und der Preview-Compose-Stack
funktionierte manuell (App + DB healthy, HTTPS 200, Login möglich). Der **Coolify-Deployment-Job**
selbst brach jedoch vor dem Start der Preview-Container ab:

- die Preview-Container wurden nicht erzeugt,
- das Preview-Netz wurde nicht angelegt,
- die Coolify-Deployment-Logs waren vollständig redigiert (`<REDACTED>`).

Manuell gestartet mit dem von Coolify erzeugten Compose funktionierte derselbe Stack. Damit ist der
HTTP-01-TLS-Teil verifiziert; offen ist der Coolify-Preview-Deployment-Schritt für diese
zustandsbehaftete Compose-App. Bis zur Klärung werden keine automatischen Previews erzeugt.

## Tests

Der TLS-Controller ist mit Bun-Unit-Tests abgedeckt:

```bash
bun test tests/preview
```

Getestet werden:

- neue Preview ohne Zertifikat → certbot-Aufruf, Map, TLS-Config, nginx-Reload,
- vorhandenes Zertifikat → keine erneute Ausstellung,
- veraltete Preview → Zertifikat/Config/State werden entfernt,
- certbot-Fehler → keine TLS-Config,
- Haupt-App-Port → eigener nginx-Map-Eintrag.

## Prüfen

```bash
# HTTPS und Zertifikat
curl -sS -o /dev/null -w '%{http_code}\n' https://pr-<ID>.servicetest.richard-fischer.de/
openssl s_client -servername pr-<ID>.servicetest.richard-fischer.de \
  -connect pr-<ID>.servicetest.richard-fischer.de:443 </dev/null 2>/dev/null \
  | openssl x509 -noout -subject -ext subjectAltName -dates

# Container und Port
sudo docker ps --filter label=coolify.pullRequestId=<ID> \
  --format '{{.Names}}\t{{.Status}}\t{{.Ports}}'

# Controller
sudo cat /etc/nginx/conf.d/portal-preview-ports.map
sudo systemctl status portal-preview-router.timer --no-pager
sudo journalctl -u portal-preview-router.service -n 50 --no-pager

# Zertifikat
sudo certbot certificates | grep -A3 'pr-<ID>'
```

## Aufräumen

- PR schließen/mergen → Coolify entfernt die Preview-Container.
- Router entfernt den Port aus der nginx-Map.
- Nach 15 Minuten ohne Container entfernt der Controller TLS-Config und Zertifikat.
- Nach 60 Minuten entfernt er die Datenverzeichnisse.

## Fehlerbilder

| Symptom | Prüfen |
|---|---|
| `503` auf der Preview-URL | Container läuft? Steht die Domain in der nginx-Map? |
| `502` | App-Container gesund? Seed-Log prüfen |
| TLS-Fehler / unbekannter Name | Per-Preview-TLS-Config und Zertifikat vorhanden? |
| Login schlägt fehl | `PREVIEW_ADMIN_PASSWORD` im Preview-Scope gesetzt? |
| Kein Zertifikat | `journalctl -u portal-preview-router`; DNS und Port 80 prüfen |
| Rate Limit | Zu viele neue Previews in einer Woche; ältere PRs schließen |

## Grenzen

- Automatische Previews sind aktuell durch den Coolify-Preview-Job blockiert (siehe oben).
- `develop` und `main` bleiben unabhängig deployt: `develop` auf TEST, `main` auf PROD. Ein
  Preview- oder Develop-Merge ändert PROD nicht; ein Main-Merge ändert TEST nicht.
- Previews gibt es für PRs nach `develop`. PRs nach `main` sind Release-PRs und nutzen den bereits
  auf TEST geprüften Stand.
- Preview-Daten sind wegwerfbar; keine echten Kunden- oder Produktionsdaten erfassen.

## Verwandte Seiten

- [Produktion (PROD)](production)
- [Datenhaltung & Datenfluss](data-storage)
- [Kommandos & Zugänge](cheatsheet)
- [Wildcard-TLS (Alternative, nicht verwendet)](wildcard-tls)
