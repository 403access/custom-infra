---
sidebar_position: 9
title: Produktion (PROD)
description: "Runbook für das produktive Fischer Portal: Architektur, Deploy über Receiver/Coolify, Rollback und Checks."
---

# Produktion (PROD)

PROD läuft auf dem PROD-Host (`service.richard-fischer.de`): Host-nginx als Edge, dahinter der
Coolify-Service `fischer-portal-prod-coolify` mit dem Portal-App-Container
(`127.0.0.1:8088`) und die bestehende MariaDB `fischer-portal-prod-db-1`. Der Build läuft auf
PROD, der Receiver auf `intern`. Die Plattform (Gitea, Coolify, Uptime Kuma, Doku) läuft auf
`intern`; der alte Testserver `servicetest` ist stillgelegt.

## Architektur

```mermaid
flowchart TB
  Dev[Developer] -->|PR merge main| Gitea[Gitea intern]
  Gitea -->|signed webhook| Receiver[Deploy-Receiver intern :8099]
  Receiver -->|git archive + build| Build[Build auf PROD]
  Build --> Registry[Registry 127.0.0.1:5000]
  Receiver -->|Coolify-API| Coolify[Coolify intern]
  Coolify -->|pull :prod| App[PROD Portal 127.0.0.1:8088]
  subgraph PROD["PROD host · service.richard-fischer.de · 159.195.210.155"]
    Nginx[Host-nginx :80/:443]
    App
    DB[(MariaDB 11.4 live-db)]
    Nginx -->|proxy| App
    App --> DB
    Alias[bestellung.richard-fischer.de] -->|301| Nginx
  end
  Internet[Internet] --> Nginx
```

| Komponente | Wert |
|---|---|
| Host | `service` / `159.195.210.155`, Debian 13 |
| Öffentliche URL | `https://service.richard-fischer.de` |
| TLS | Zertifikat `bestellung.richard-fischer.de` (SAN: `service.richard-fischer.de`) |
| Deployment | Coolify-Service `fischer-portal-prod-coolify`, App `app-n8jzy5b4…` |
| App-Port | `127.0.0.1:8088` → Container `:80` (nicht öffentlich) |
| Datenbank | `fischer-portal-prod-db-1` (Compose-Projekt `fischer-portal-prod`), MariaDB 11.4 |
| DB-Volume | `/srv/fischer-portal-prod/live-db` |
| Live-Daten | `/var/lib/bestellportal` (Dokumente, Bilder, Rechnungen, Sessions, Status) |
| Env | `/srv/fischer-portal-prod/live.env` (0600) |
| nginx-Vhost | `/etc/nginx/sites-available/portal` |
| Fallback | alter Compose-Stack `fischer-portal-prod` (App gestoppt, DB läuft) |

Die Container laufen mit `restart: unless-stopped`; Docker und nginx sind enabled. Ein Reboot startet
das Portal ohne manuelle Schritte.

## DNS und `bestellung`-Alias

`service.richard-fischer.de` und `bestellung.richard-fischer.de` sind **zwei eigene A-Records** in
der Netcup-Zone, beide auf `159.195.210.155`:

| Name | Typ | Ziel | TTL |
|---|---|---|---|
| `service.richard-fischer.de` | A | `159.195.210.155` | 86400 |
| `bestellung.richard-fischer.de` | A | `159.195.210.155` | 86400 |
| `*.richard-fischer.de` | A | `202.61.233.63` | 86400 |

Der Wildcard-Record zeigt auf den anderen Webhost. Der Alias funktioniert nur, weil `bestellung`
als **expliziter A-Record** den Wildcard überstimmt. Es ist **kein CNAME**.

Das TLS-Zertifikat liegt unter `/etc/letsencrypt/live/bestellung.richard-fischer.de/`:
`CN=bestellung.richard-fischer.de`, SAN `bestellung.richard-fischer.de` und
`service.richard-fischer.de`, gültig 18.11.2026–16.02.2027. Beide Namen nutzen dasselbe Zertifikat.

nginx (`/etc/nginx/sites-enabled/portal`) macht daraus drei Stufen:

1. Port 80 für beide Namen → `301 https://$host$request_uri`
2. Port 443 `service.richard-fischer.de` → `proxy_pass http://127.0.0.1:8088`
3. Port 443 `bestellung.richard-fischer.de` → `301 https://service.richard-fischer.de/bestellung/`

```text
http://bestellung.richard-fischer.de/          → 301 https://bestellung.richard-fischer.de/
https://bestellung.richard-fischer.de/         → 301 https://service.richard-fischer.de/bestellung/
https://service.richard-fischer.de/bestellung/ → 200
```

## Deploy: PR-Merge auf `main`

1. Pull Request nach `main` im Gitea-Repo `Richard-Fischer/fischer-portal` mergen.
   Direkte Pushes auf `main` werden von Gitea abgelehnt.
2. Gitea Hook 6 (`push`) ruft den Receiver auf `intern` mit HMAC auf.
3. `fischer-deploy-webhook.service` prüft die Signatur und startet
   `/usr/local/sbin/fischer-deploy prod <commit>`.
4. Der Coordinator holt den Commit aus dem lokalen Gitea und streamt ein `git archive` per SSH
   zum PROD-Host.
5. `fischer-build-deploy` baut `fischer-portal-app:prod`, pusht das Image in die lokale Registry
   `127.0.0.1:5000` und aktualisiert `:previous`.
6. Der Coordinator triggert `fischer-portal-prod-coolify`; Coolify zieht `:prod` und erstellt nur
   den App-Container neu.
7. Healthcheck auf `127.0.0.1:8088`; die Datenbank wird nicht angefasst.

Deploys sind per `flock` serialisiert. PROD baut nie aus Git; es empfängt Source-Archive und Images
von `intern`.

### Deploy-Sequenz

```mermaid
sequenceDiagram
  autonumber
  participant Dev as Entwickler
  participant Gitea as Gitea (intern)
  participant Receiver as Deploy-Receiver (intern)
  participant Build as Build (PROD)
  participant Registry as Registry (PROD)
  participant Coolify as Coolify (intern)
  participant PROD as PROD-Service
  Dev->>Gitea: PR nach main mergen
  Gitea->>Receiver: signierter Push-Webhook
  Receiver->>Receiver: HMAC, Repo und Branch prüfen
  Receiver->>Build: git archive + fischer-build-deploy <commit>
  Build->>Build: Image bauen
  Build->>Registry: :prod und :previous pushen
  Receiver->>Coolify: POST /deploy
  Coolify->>PROD: :prod ziehen, nur App neu erstellen
  Note over PROD: MariaDB live-db, Dateien und live.env bleiben unverändert; Healthcheck 127.0.0.1:8088
  PROD-->>Coolify: healthy
  alt Healthcheck erfolgreich
    Coolify-->>Dev: deploy ok
  else Healthcheck fehlgeschlagen
    Receiver->>Registry: :previous als :prod
    Receiver->>Coolify: erneut deployen
    Coolify-->>Dev: deploy failed
  end
```

### Was passiert mit den Daten?

Ein App-Deploy ersetzt nur den Container. Die persistenten Daten liegen außerhalb des Images:

| Datum | Ort | Beim Deploy |
|---|---|---|
| Datenbank | Bind-Mount `/srv/fischer-portal-prod/live-db` | unverändert |
| Initial-Dump | `/srv/fischer-portal-prod/live-db-init` | nur bei leerer DB gelesen; nie erneut importiert |
| Dokumente, Bilder, Rechnungen, Sessions, Status | Bind-Mount `/var/lib/bestellportal` | unverändert |
| Konfiguration | `/srv/fischer-portal-prod/live.env` | unverändert |
| Compose-Datei (Fallback) | `/srv/fischer-portal-prod/docker-compose.yml` | unverändert |

Daraus folgen drei Grenzen:

1. **Keine Schema-Migration.** `sql/schema.sql` wird nicht automatisch angewendet.
2. **Kein Pre-Deploy-Dump.** Der Deploy-Pfad legt keine eigene Sicherung an; Backups macht der
   Netcup-Administrator auf Provider-Ebene.
3. **Code-Rollback schützt keine Daten.** `:previous` rollt nur das Image zurück; bereits
   geschriebene Daten bleiben.

### Deploy beobachten

```bash
# intern
journalctl -u fischer-deploy-webhook -f

# PROD
tail -f /var/log/fischer-build-deploy.log

# Historie
# http://deploys.intern.richard-fischer.de/ (per VPN/SOCKS)
```

### Manuell deployen

```bash
# intern
/usr/local/sbin/fischer-deploy prod <sha>
```

## Rollback

### App-Rollback (Normalfall)

```bash
# PROD: :previous als :prod in die Registry schieben
sudo docker tag fischer-portal-app:previous 127.0.0.1:5000/fischer-portal-app:prod
sudo docker push 127.0.0.1:5000/fischer-portal-app:prod
# danach den Coolify-Service neu deployen (UI oder API)
```

### Fallback auf den alten Compose-Stack

Nur nötig, wenn der Coolify-Service nicht startet. Die Datenbank bleibt unverändert.

```bash
# Coolify-App stoppen (UI oder docker stop app-n8jzy5b4…)
sudo docker compose -p fischer-portal-prod \
  -f /srv/fischer-portal-prod/docker-compose.yml \
  --env-file /srv/fischer-portal-prod/live.env up -d --no-deps --force-recreate app
```

## Backups

Backups macht der Netcup-Administrator auf Provider-Ebene; das Projekt betreibt keine eigenen
Backup-Skripte oder Timer. Das vollständige Server-Backup umfasst das DB-Volume
`/srv/fischer-portal-prod/live-db`, `/var/lib/bestellportal`, `live.env`, die Compose-Datei und die
Host-Konfiguration.

| Was | Wo | Verantwortlich |
|---|---|---|
| Server-Backup PROD | Netcup | Administrator |
| Historische Pre-Cutover-Sicherung | `/root/fischer-pre-prod-infra-20261207-005211` | einmalig, aufbewahren |

Restore: Administrator mit Host und Wiederherstellungspunkt beauftragen, danach App und Datenbank
verifizieren. Details: [Backup (Netcup)](backup).

## Status-Seite

Sofern installiert, schreibt `portal-status.timer` alle 5 Minuten
`/var/lib/bestellportal/status/system.json` (`root:bestellportal`, `0640`). Die System-Seite liest
dieses JSON.

```bash
sudo /usr/local/sbin/portal-status.py
sudo systemctl list-timers portal-status.timer
```

## Gesundheitschecks

```bash
# App direkt
curl -fsS -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8088/

# Öffentlich
curl -fsS -o /dev/null -w '%{http_code}\n' https://service.richard-fischer.de/
curl -sS -o /dev/null -w '%{http_code} %{redirect_url}\n' https://bestellung.richard-fischer.de/

# Container (Coolify-App und bestehende DB)
sudo docker ps --format '{{.Names}}\t{{.Status}}' | grep -E 'app-n8jzy5b4|fischer-portal-prod-db-1'

# Datenbank
DB=fischer-portal-prod-db-1
sudo docker exec "$DB" sh -c \
  'mariadb -uroot -p"$MARIADB_ROOT_PASSWORD" -N bestellportal -e "SHOW TABLES"' | wc -l
```

Erwartet: 200, 301 auf `/bestellung/`, zwei `healthy`-Container, 78 Tabellen.

## Fehlerbehebung

| Symptom | Prüfen |
|---|---|
| PR-Merge auf `main` deployt nicht | Gitea Hook 6 aktiv? `journalctl -u fischer-deploy-webhook` (intern); UFW `:8099`? |
| Receiver antwortet 401 | Hook-Secret in `/etc/fischer-deploy.env` und im Gitea-Hook müssen identisch sein |
| Deploy bricht ab | Build-Log `/var/log/fischer-build-deploy.log`; Registry; PROD-Platz in `/srv` |
| Öffentlich 502 | App-Container gesund? `docker ps`; `curl 127.0.0.1:8088`; `nginx -t` |
| Status-Seite leer | `portal-status.service` und Dateirechte `system.json` prüfen |
| Backup/Restore nötig | Provider-Aufgabe; Netcup-Administrator mit Host und Zeitpunkt beauftragen |

## Offene Punkte

Siehe [`docs/roadmap/07-open-items.md`](https://github.com/403access/custom-infra/blob/main/docs/roadmap/07-open-items.md).
Kurz: echter Login-/Rechnungstest auf PROD, Restore-Probe mit dem Netcup-Administrator, Rotationsplan
für Gitea-Token und Webhook-Secret, Altlasten nach dem Rollback-Fenster entfernen.

## Kommandos

Eine Sammlung der geprüften Betriebs-, Debug- und Prüfkommandos steht unter
[Kommandos & Zugänge](cheatsheet).

Welche Daten wo liegen: [Datenhaltung & Datenfluss](data-storage).

Automatische Vorschauen für Pull Requests: [PR-Vorschauen](previews).
