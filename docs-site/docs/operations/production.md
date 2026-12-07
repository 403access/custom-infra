---
sidebar_position: 9
title: Produktion (PROD)
description: "Runbook für das produktive Fischer Portal: Architektur, Deploy, Rollback und Checks."
---

# Produktion (PROD)

Dieses Runbook beschreibt den produktiven Fischer-Portal-Betrieb seit dem Cutover am **07.12.2026**.
PROD läuft bewusst minimal: Host-nginx als Edge, dahinter ein Docker-Compose-Stack aus Portal-App
und MariaDB. Gitea, Coolify, Uptime Kuma und Sentry laufen nur auf TEST; Sentry ist dort derzeit
deaktiviert.

Ausführlicher Migrationsbericht:
[`docs/setup-report-2026-12-07-prod.md`](https://github.com/403access/custom-infra/blob/main/docs/setup-report-2026-12-07-prod.md).

## Architektur

```mermaid
flowchart TB
  Dev[Developer] -->|PR merge main| Gitea[Gitea TEST]
  Gitea -->|signed webhook| Receiver[Deploy-Receiver TEST :8099]
  Receiver -->|build on TEST| Image[Container-Image]
  subgraph PROD["PROD host · service.richard-fischer.de"]
    Nginx[Host-nginx :80/:443]
    App[Portal-App 127.0.0.1:8088]
    DB[(MariaDB 11.4)]
    Nginx -->|proxy| App
    App --> DB
    Alias[bestellung.richard-fischer.de] -->|301| Nginx
  end
  Image -->|docker save + ssh docker load| App
  Internet[Internet] --> Nginx
```

| Komponente | Wert |
|---|---|
| Host | `service` / `159.195.210.155`, Debian 13 |
| Öffentliche URL | `https://service.richard-fischer.de` |
| TLS | Zertifikat `bestellung.richard-fischer.de` (SAN: `service.richard-fischer.de`) |
| Compose-Projekt | `fischer-portal-prod` |
| Container | `fischer-portal-prod-app-1`, `fischer-portal-prod-db-1` |
| App-Port | `127.0.0.1:8088` → Container `:80` (nicht öffentlich) |
| Datenbank | `mariadb:11.4`, Volume `/srv/fischer-portal-prod/live-db` |
| Live-Daten | `/var/lib/bestellportal` (Dokumente, Bilder, Rechnungen, Sessions, Status) |
| Env | `/srv/fischer-portal-prod/live.env` (0600) |
| nginx-Vhost | `/etc/nginx/sites-available/portal` |

Die App-Container laufen mit `restart: unless-stopped`; Docker und nginx sind enabled. Ein Reboot
startet das Portal ohne manuelle Schritte.

## DNS und `bestellung`-Alias

`service.richard-fischer.de` und `bestellung.richard-fischer.de` sind **zwei eigene A-Records** in
der Netcup-Zone (`root-dns.netcup.net`), beide auf `159.195.210.155`:

| Name | Typ | Ziel | TTL |
|---|---|---|---|
| `service.richard-fischer.de` | A | `159.195.210.155` | 86400 |
| `bestellung.richard-fischer.de` | A | `159.195.210.155` | 86400 |
| `*.richard-fischer.de` | A | `202.61.233.63` | 86400 |

Der Wildcard-Record zeigt auf den anderen Webhost (`202.61.233.63`). Der Alias funktioniert nur,
weil `bestellung` als **expliziter A-Record** den Wildcard überstimmt. Es ist **kein CNAME**.

Das TLS-Zertifikat liegt unter `/etc/letsencrypt/live/bestellung.richard-fischer.de/`:
`CN=bestellung.richard-fischer.de`, SAN `bestellung.richard-fischer.de` und
`service.richard-fischer.de`, gültig 18.11.2026–16.02.2027. Beide Namen nutzen dasselbe Zertifikat.

nginx (`/etc/nginx/sites-enabled/portal`) macht daraus drei Stufen:

1. Port 80 für beide Namen → `301 https://$host$request_uri`
2. Port 443 `service.richard-fischer.de` → `proxy_pass http://127.0.0.1:8088`
3. Port 443 `bestellung.richard-fischer.de` → `301 https://service.richard-fischer.de/bestellung/`

Redirect-Kette:

```text
http://bestellung.richard-fischer.de/          → 301 https://bestellung.richard-fischer.de/
https://bestellung.richard-fischer.de/         → 301 https://service.richard-fischer.de/bestellung/
https://service.richard-fischer.de/bestellung/ → 200
```

Prüfen:

```bash
dig +short bestellung.richard-fischer.de A
dig +short random-test-98765.richard-fischer.de A   # zeigt das Wildcard-Ziel 202.61.233.63
echo | openssl s_client -connect bestellung.richard-fischer.de:443 \
  -servername bestellung.richard-fischer.de 2>/dev/null \
  | openssl x509 -noout -subject -ext subjectAltName
curl -sS -o /dev/null -w '%{http_code} %{redirect_url}\n' https://bestellung.richard-fischer.de/
```

Wichtig: Die Records haben 24 h TTL. Soll `bestellung` auf einen anderen Host zeigen, muss der
explizite A-Record geändert werden – der Wildcard greift dafür nicht.

## Deploy: PR-Merge auf `main`

1. Pull Request nach `main` im Gitea-Repo `Richard-Fischer/fischer-portal` mergen.
   Direkte Pushes auf `main` werden von Gitea abgelehnt.
2. Der Push-Hook ruft `http://62.83.133.82:8099/hooks/gitea` auf.
3. `fischer-prod-webhook.service` prüft die HMAC-Signatur und startet
   `/usr/local/sbin/fischer-prod-deploy <commit>`.
4. Das Skript klont/fetcht `main` nach `/srv/fischer-portal-src`, baut
   `fischer-portal-app:<commit>-<zeit>`, überträgt das Image per `docker save | ssh docker load`
   nach PROD, taggt `fischer-portal-app:prod` und startet nur den App-Container neu.
5. Es wartet bis zu 120 s auf HTTP 200 auf `127.0.0.1:8088`. Schlägt das fehl, wird
   `fischer-portal-app:previous` zurückgerollt.

Deploys sind per `flock` serialisiert. Der Build läuft immer auf TEST; PROD baut nie selbst.

### Deploy-Sequenz

```mermaid
sequenceDiagram
  autonumber
  participant Dev as Entwickler
  participant Gitea as Gitea (TEST)
  participant Receiver as Deploy-Receiver (TEST)
  participant Build as Build (TEST)
  participant PROD as PROD-Compose
  Dev->>Gitea: PR nach main mergen
  Gitea->>Receiver: signierter Push-Webhook
  Receiver->>Receiver: HMAC, Repo und Branch prüfen
  Receiver->>Build: fischer-prod-deploy <commit>
  Build->>Build: main fetchen und Image bauen
  Build->>PROD: docker save | ssh docker load
  PROD->>PROD: :prod taggen, nur app neu erstellen
  Note over PROD: MariaDB-Volume, Dateien und live.env bleiben unverändert
  PROD-->>Build: HTTP 200 auf 127.0.0.1:8088
  alt Healthcheck erfolgreich
    Build-->>Dev: deploy ok
  else Healthcheck fehlgeschlagen
    Build->>PROD: Image :previous zurückrollen
    Build-->>Dev: deploy failed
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
| Compose-Datei | `/srv/fischer-portal-prod/docker-compose.yml` | unverändert; nur das Image wird ersetzt |

Daraus folgen drei Grenzen:

1. **Keine Schema-Migration.** `sql/schema.sql` wird nicht automatisch angewendet. Vor einem Release
   mit Schemaänderungen einen Dump ziehen, die Migration ausführen und das Ergebnis prüfen.
2. **Kein Pre-Deploy-Dump.** Der Deploy-Pfad legt keine eigene Sicherung an. Backups macht der
   Netcup-Administrator auf Provider-Ebene; vor einem riskanten Release dort einen frischen
   Snapshot anfordern.
3. **Code-Rollback schützt keine Daten.** `fischer-portal-app:previous` rollt nur das Image zurück;
   bereits geschriebene Daten bleiben. Ein Daten-Rollback ist ein separater Restore.

Details, Ablaufdiagramm und die Zuordnung „was wird neu erstellt, was bleibt unberührt“ stehen unter
[Push bis Deploy](../workflows/push-to-deploy).

### Deploy beobachten

```bash
ssh fadmin@62.83.133.82
sudo journalctl -u fischer-prod-webhook -f
```

Erfolg: `deploy ok: fischer-portal-app:<commit>-<zeit>`.
Fehler: `deploy failed; rolling back to previous image`.

### Manuell deployen

```bash
ssh fadmin@62.83.133.82
sudo /usr/local/sbin/fischer-prod-deploy          # aktueller main
sudo /usr/local/sbin/fischer-prod-deploy <sha>    # bestimmter Commit
```

## Rollback

### App-Rollback (Normalfall)

```bash
ssh fadmin@159.195.210.155
sudo docker tag fischer-portal-app:previous fischer-portal-app:prod
sudo docker compose -p fischer-portal-prod \
  -f /srv/fischer-portal-prod/docker-compose.yml \
  --env-file /srv/fischer-portal-prod/live.env up -d --no-deps app
```

Die Datenbank wird bei einem App-Deploy nicht angefasst.

### Voller Rollback auf den Host-Stack

Nur nötig, wenn Docker aufgegeben werden muss. Dabei gehen Schreibzugriffe seit dem Cutover
verloren, sofern sie nicht vorher aus dem Container-Dump zurückgespielt werden.

1. Container-DB dumpen und Compose-Projekt stoppen.
2. Dump in die Host-MariaDB importieren (oder das Pre-Cutover-Backup nehmen).
3. `bestellportal`-Vhost aktivieren, `portal` entfernen, `nginx -t && systemctl reload nginx`.
4. `mariadb`, `php8.4-fpm`, `fischer-rechnung`, `fischer-pruefer-zugferd`,
   `fischer-pruefer-xrechnung` enablen und starten.
5. Host-Status-Skripte und Timer wiederherstellen.

Das Pre-Cutover-Backup liegt unter `/root/fischer-pre-prod-infra-20261207-005211` (DB, Host-Config,
Inventory, Checksummen).

## Backups

Backups macht der Netcup-Administrator auf Provider-Ebene; das Projekt betreibt keine eigenen
Backup-Skripte oder Timer mehr. Das vollständige Server-Backup umfasst das DB-Volume
`/srv/fischer-portal-prod/live-db`, `/var/lib/bestellportal`, `live.env`, die Compose-Datei und die
Host-Konfiguration.

| Was | Wo | Verantwortlich |
|---|---|---|
| Server-Backup PROD | Netcup | Administrator |
| Historische Pre-Cutover-Sicherung | `/root/fischer-pre-prod-infra-20261207-005211` | einmalig, aufbewahren |
| Staging-Kopie | `/srv/fischer-portal-prod/staging-*` | nach Cutover gestoppt, nur Rollback-Fenster |

Restore: Administrator mit Host und Wiederherstellungspunkt beauftragen, danach App und Datenbank
verifizieren. Details: [Backup (Netcup)](backup).

## Status-Seite

`portal-status.timer` schreibt alle 5 Minuten `/var/lib/bestellportal/status/system.json`
(`root:bestellportal`, `0640`). Die System-Seite liest dieses JSON. Dienste werden als
`im Container` gemeldet, wenn die Compose-Container laufen.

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

# Container
sudo docker ps --filter label=com.docker.compose.project=fischer-portal-prod

# Datenbank
DB=$(sudo docker ps -q --filter label=com.docker.compose.project=fischer-portal-prod \
  --filter label=com.docker.compose.service=db)
sudo docker exec "$DB" sh -c \
  'mariadb -uroot -p"$MARIADB_ROOT_PASSWORD" -N bestellportal -e "SHOW TABLES"' | wc -l
```

Erwartet: 200, 301 auf `/bestellung/`, zwei `healthy`-Container, 78 Tabellen.

## Fehlerbehebung

| Symptom | Prüfen |
|---|---|
| PR-Merge auf `main` deployt nicht | Gitea-Hook im neuen Repo aktiv? `journalctl -u fischer-prod-webhook`; UFW `:8099` von `172.19.0.0/16` erlaubt? |
| Receiver antwortet 401 | Hook-Secret in `/etc/fischer-prod-deploy.env` und im Gitea-Hook müssen identisch sein |
| Deploy bricht ab | `journalctl -u fischer-prod-webhook`; SSH-Key `/root/.ssh/fischer-prod-deploy`, PROD-Platz in `/srv` |
| Öffentlich 502 | App-Container gesund? `docker ps`; `curl 127.0.0.1:8088`; `nginx -t` |
| Status-Seite leer | `portal-status.service` und Dateirechte `system.json` prüfen |
| Backup/Restore nötig | Provider-Aufgabe | Netcup-Administrator mit Host und Zeitpunkt beauftragen |

## Offene Punkte

Siehe [`docs/roadmap/07-open-items.md`](https://github.com/403access/custom-infra/blob/main/docs/roadmap/07-open-items.md).
Kurz: echter Login-/Rechnungstest auf PROD, Restore-Probe mit dem Netcup-Administrator, Rotationsplan für
Gitea-Token und Webhook-Secret, Altlasten nach dem Rollback-Fenster entfernen.

## Kommandos

Eine Sammlung der geprüften Betriebs-, Debug- und Prüfkommandos steht unter
[Kommandos & Zugänge](cheatsheet).

Welche Daten wo liegen und wie sie vor/nach der Migration gespeichert wurden:
[Datenhaltung & Datenfluss](data-storage).

Automatische Vorschauen für Pull Requests: [PR-Vorschauen (Coolify)](previews).
