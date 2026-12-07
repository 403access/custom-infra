---
sidebar_position: 12
title: PR-Vorschauen (Coolify)
description: "Automatische, isolierte Coolify-Preview-Deployments für Pull Requests nach develop."
---

# PR-Vorschauen (Coolify)

Jeder Pull Request nach `develop` erzeugt automatisch eine eigene Coolify-Preview. Die Preview
läuft im selben Compose-Muster wie TEST, aber mit eigenem Port, eigener Datenbank und eigenen
Dateien. Es werden **keine Produktionsdaten** kopiert.

## Ablauf

```text
Pull Request nach develop (opened/synchronized/reopened)
  → Gitea pull_request-Webhook
  → Coolify legt ApplicationPreview an und deployt den PR-Branch
  → Preview-App veröffentlicht einen zufälligen Host-Port
  → portal-preview-router trägt den Port in die nginx-Map ein
  → http://pr-<PR-ID>.servicetest.richard-fischer.de
```

Beim Schließen oder Mergen des Pull Requests entfernt Coolify die Preview-Container. Der Router
nimmt den Port aus der nginx-Map, sobald der Container nicht mehr läuft. Die Host-Verzeichnisse
`db-pr-<ID>` und `bestellportal-pr-<ID>` werden nach einer Karenzzeit von 60 Minuten entfernt
(`PREVIEW_CLEANUP_AFTER_MIN`).

## URL und Login

| | |
|---|---|
| URL | `http://pr-<PR-ID>.servicetest.richard-fischer.de` (HTTPS folgt mit dem Wildcard-Zertifikat) |
| Benutzer | `preview-admin` |
| Passwort | Coolify-Env `PREVIEW_ADMIN_PASSWORD` (Scope „Preview“) |
| Datenbank | eigene MariaDB, Schema beim ersten Start angelegt |
| Dateien | eigenes, leeres Verzeichnis |

Die Preview ist **HTTP**, nicht HTTPS. Ein Wildcard-Zertifikat für
`*.servicetest.richard-fischer.de` ist noch offen. Deshalb ist `COOKIE_SECURE=false` nur für
Previews gesetzt.

## Isolierung

| Ressource | Pfad / Wert |
|---|---|
| DB-Daten | `/srv/fischer-portal-stack/db-pr-<PR-ID>` |
| Dateien | `/var/lib/bestellportal-pr-<PR-ID>` |
| DB-Init | `/srv/fischer-portal-stack/db-init-pr-<PR-ID>` (leer; Schema kommt vom Entrypoint) |
| App-Port | `127.0.0.1:<zufälliger Port>` |
| Compose-Netz | `unybh02lltjm3wfy6eig3bh0-<PR-ID>` |

Der Entrypoint führt bei `PREVIEW_SEED=true` aus:

1. Warten auf die Preview-Datenbank.
2. `sql/schema.sql` einspielen, falls die DB leer ist.
3. `lager`/`filialen`-Minimaldatensatz für `aach` anlegen.
4. Benutzer `preview-admin` mit `PREVIEW_ADMIN_PASSWORD` anlegen (Admin, Filialkontext, kein 2FA).

## Komponenten

| Komponente | Ort |
|---|---|
| Router-Skript | `/usr/local/sbin/portal-preview-router` |
| Router-Unit | `portal-preview-router.service` + `.timer` (alle 10 s) |
| nginx-Map | `/etc/nginx/conf.d/portal-preview-ports.map` |
| nginx-Vhost | `/etc/nginx/sites-available/preview` |
| Coolify-Env (Preview) | `APP_PORTS=127.0.0.1::80`, `COOKIE_SECURE=false`, `PREVIEW_SEED=true`, `PREVIEW_ADMIN_PASSWORD` |
| Coolify-Env (Haupt-App) | `APP_PORTS=127.0.0.1:8088:80`, `COOKIE_SECURE=true`, `PREVIEW_SEED=false` |

Der Router liest laufende Container mit dem Label `coolify.pullRequestId`, ermittelt den
veröffentlichten Port von `80/tcp` und schreibt daraus die nginx-Map. Nur bei Änderungen wird
nginx neu geladen.

## Prüfen

```bash
# Preview öffentlich
curl -sS -o /dev/null -w '%{http_code}\n' http://pr-<ID>.servicetest.richard-fischer.de/

# Container und Port
sudo docker ps --filter label=coolify.pullRequestId=<ID> \
  --format '{{.Names}}\t{{.Status}}\t{{.Ports}}'

# Router-Map
sudo cat /etc/nginx/conf.d/portal-preview-ports.map
sudo systemctl status portal-preview-router.timer --no-pager

# Preview-Datenbank
DB=$(sudo docker ps -q --filter label=coolify.pullRequestId=<ID> \
  --filter label=com.docker.compose.service=db-pr-<ID>)
sudo docker exec "$DB" sh -c \
  'mariadb -uroot -p"$MARIADB_ROOT_PASSWORD" -N bestellportal -e "SHOW TABLES"' | wc -l
```

## Fehlerbilder

| Symptom | Prüfen |
|---|---|
| `503` auf der Preview-URL | Läuft der Preview-Container? Steht die Domain in der Router-Map? |
| `502` | App-Container gesund? `docker logs app-…-pr-<ID>`; Seed-Log prüfen |
| Login schlägt fehl | `PREVIEW_ADMIN_PASSWORD` im Preview-Scope gesetzt? `preview-admin` in der Preview-DB? |
| Preview bleibt nach PR-Ende | Coolify-Preview-Status und Container prüfen; ggf. Preview in Coolify löschen |
| Router aktualisiert nicht | `journalctl -u portal-preview-router`; Docker-Label `coolify.pullRequestId` prüfen |

## Grenzen

- Vorschauen gibt es für Pull Requests nach **`develop`**. Pull Requests nach `main` sind
  Release-PRs; der Stand wurde bereits auf TEST geprüft.
- Previews sind **HTTP** und enthalten ausschließlich Testdaten. Keine echten Kunden- oder
  Produktionsdaten in einer Preview erfassen. Das Wildcard-TLS-Zertifikat ist unter
  [Wildcard-TLS für servicetest](wildcard-tls) vorbereitet.
- Die Preview-Datenbank wird beim ersten Start neu aufgebaut; Änderungen in einer Preview sind
  wegwerfbar.
