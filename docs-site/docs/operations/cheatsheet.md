---
sidebar_position: 10
title: Kommandos & Zugänge
description: "Geprüfte Betriebs-, Debug- und Zugriffskommandos für TEST und PROD."
---

# Kommandos & Zugänge

Diese Seite sammelt die Kommandos, die beim Aufbau und Betrieb von TEST/PROD tatsächlich gebraucht
wurden. Sie ergänzt das Runbook [Produktion (PROD)](production).

:::warning Secrets
Das private SSH-Key wird **nie** gelesen, kopiert oder ausgegeben. Es wird ausschließlich per
`ssh -i <pfad>` verwendet. Env-Dateien mit Passwörtern (`live.env`, `staging.env`,
`/etc/fischer-prod-deploy.env`, `/opt/platform/config/environments/dev.env`) nicht ungefiltert
ausgeben – nur einzelne, redigierte Schlüssel oder Längen prüfen.
:::

## Zugänge und Inventar

| | TEST | PROD |
|---|---|---|
| Host | `servicetest` / `62.83.133.82` | `service` / `159.195.210.155` |
| SSH-User | `fadmin` | `fadmin` |
| Portal-URL | `https://servicetest.richard-fischer.de` | `https://service.richard-fischer.de` |
| Portal-Port intern | Coolify-App | `127.0.0.1:8088` |
| Deployment | Coolify-App `Fischer Portal (Git)` (`unybh02lltjm3wfy6eig3bh0`), Branch `develop` | Compose `fischer-portal-prod`, Image `fischer-portal-app:prod` |
| Deploy-Empfänger | `fischer-prod-webhook.service`, `:8099` | – |
| Deploy-Key | `/root/.ssh/fischer-prod-deploy` | autorisiert für `fadmin` |
| Repo | Gitea `Richard-Fischer/fischer-portal` | `main` = Produktion, `develop` = TEST |

:::warning Branch-Schutz
`main` ist geschützt: direkte Pushes werden von Gitea abgelehnt, Force-Push ist deaktiviert.
Änderungen kommen ausschließlich über einen Pull Request nach `main`. `develop` ist direkt
pushbar und deployt TEST automatisch.
:::

Lokaler SSH-Aufruf (Key nur per Pfad):

```bash
KEY=credentials/fischer-entwickler_ed25519
KNOWN=credentials/known_hosts.txt

ssh -i "$KEY" -o IdentitiesOnly=yes -o BatchMode=yes -o StrictHostKeyChecking=yes \
  -o UserKnownHostsFile="$KNOWN" -o UpdateHostKeys=no -o ServerAliveInterval=30 \
  fadmin@62.83.133.82

ssh -i "$KEY" -o IdentitiesOnly=yes -o BatchMode=yes -o StrictHostKeyChecking=yes \
  -o UserKnownHostsFile="$KNOWN" -o UpdateHostKeys=no -o ServerAliveInterval=30 \
  fadmin@159.195.210.155
```

Root-Kommandos auf den Hosts laufen über `sudo -n bash -s` bzw. `sudo -n <cmd>`. Der Deploy-User
`fadmin` hat kein interaktives Passwort-Sudo.

## Lokaler Zugriff ohne öffentlichen Port

```bash
# PROD-App direkt (nur 127.0.0.1:8088 auf PROD)
ssh -N -L 8088:127.0.0.1:8088 fadmin@159.195.210.155

# damalige Staging-Kopie (inzwischen gestoppt)
ssh -N -L 8089:127.0.0.1:8089 fadmin@159.195.210.155
```

Danach `http://127.0.0.1:8088/` bzw. `http://127.0.0.1:8089/` im Browser öffnen. Der öffentliche
Port 8088 ist nicht exponiert; nginx bleibt der einzige Edge.

## Deploy und Webhook

```bash
# aktuellen main deployen
ssh fadmin@62.83.133.82 'sudo /usr/local/sbin/fischer-prod-deploy'

# bestimmten Commit deployen
ssh fadmin@62.83.133.82 'sudo /usr/local/sbin/fischer-prod-deploy <sha>'

# Deploy live beobachten
ssh fadmin@62.83.133.82 'sudo journalctl -u fischer-prod-webhook -f'

# letzte Deploys
ssh fadmin@62.83.133.82 'sudo journalctl -u fischer-prod-webhook --since "1 hour ago" --no-pager | tail -60'

# Receiver-Gesundheit (TEST, lokal und aus dem Gitea-Container)
curl -sS http://127.0.0.1:8099/health
docker exec gitea sh -c 'wget -qO- -T 5 http://172.20.0.1:8099/health'
```

Gitea-Hook prüfen (Credentials liegen in `/opt/platform/config/environments/dev.env`; nicht
ausgeben):

```bash
set -a; . /opt/platform/config/environments/dev.env; set +a
curl -sS -u "$GITEA_ADMIN_USER:$GITEA_ADMIN_PASSWORD" \
  'http://127.0.0.1:3000/api/v1/repos/Richard-Fischer/fischer-portal/hooks?limit=10' |
  python3 -c 'import json,sys; [print(h["id"],h["active"],h["events"],h["config"]["url"]) for h in json.load(sys.stdin)]'
```

Wichtig: Gitea blockiert Webhook-Ziele außerhalb von `webhook.ALLOWED_HOST_LIST`. Der Hook zeigt
deshalb auf die öffentliche TEST-IP (`http://62.83.133.82:8099/hooks/gitea`), nicht auf
`172.20.0.1`. UFW erlaubt `:8099` nur aus den Docker-Bridges `172.19.0.0/16` und `172.20.0.0/16`.

```bash
# UFW-Regeln für den Receiver
sudo ufw status | grep 8099
```

## PROD prüfen

```bash
# öffentlich
curl -sS -o /dev/null -w '%{http_code}\n' https://service.richard-fischer.de/
curl -sS https://service.richard-fischer.de/ | grep -oE '<title>[^<]+' | head -1
curl -sS -o /dev/null -w '%{http_code}\n' https://service.richard-fischer.de/assets/portal.css
curl -sS -o /dev/null -w '%{http_code} %{redirect_url}\n' https://bestellung.richard-fischer.de/

# Container und App
sudo docker ps --format '{{.Names}}\t{{.Status}}\t{{.Image}}' | grep fischer-portal-prod
curl -sS -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8088/
sudo docker inspect fischer-portal-prod-app-1 --format 'image={{.Config.Image}} started={{.State.StartedAt}}'
sudo docker compose -p fischer-portal-prod \
  -f /srv/fischer-portal-prod/docker-compose.yml \
  --env-file /srv/fischer-portal-prod/live.env logs --tail 100 app

# Datenbank
DB=$(sudo docker ps -q --filter label=com.docker.compose.project=fischer-portal-prod \
  --filter label=com.docker.compose.service=db)
sudo docker exec "$DB" sh -c \
  'mariadb -uroot -p"$MARIADB_ROOT_PASSWORD" -N bestellportal -e "SHOW TABLES"' | wc -l

# nginx, TLS, Firewall
sudo nginx -t
sudo certbot certificates | grep -E 'Certificate Name|Domains|Expiry'
sudo ufw status | head -20
```

Auf PROD ist **kein `jq` installiert**. JSON mit `python3 -m json.tool` oder einem kurzen
`python3 -c` lesen.

## Backup und Status

```bash
# manuell sichern
sudo /usr/local/sbin/backup-mariadb.sh

# Sicherungen prüfen
sudo ls -lh /var/backups/mariadb | tail -8
sudo gzip -t /var/backups/mariadb/bestellportal_<datum>.sql.gz

# Pre-Cutover-Backup prüfen
cd /root/fischer-pre-prod-infra-20261207-005211
sudo sha256sum -c SHA256SUMS
sudo tar -tzf host-config.tar.gz >/dev/null && echo tar-ok

# Status-JSON (System-Seite)
sudo /usr/local/sbin/portal-status.py
python3 - <<'PY'
import json
d = json.load(open('/var/lib/bestellportal/status/system.json'))
print('dienste:', d['dienste'])
print('letzteSicherung:', d['letzteSicherung'])
print('laeufe:', len(d['laeufe']), 'sicherungen:', len(d['sicherungen']))
PY

# Timer
sudo systemctl list-timers backup-mariadb.timer portal-status.timer --no-pager
```

## Host-Dienste und Boot-Verhalten

```bash
for s in nginx docker mariadb php8.4-fpm fischer-rechnung \
         fischer-pruefer-zugferd fischer-pruefer-xrechnung; do
  printf '%-28s %s/%s\n' "$s" "$(systemctl is-enabled $s 2>/dev/null)" "$(systemctl is-active $s 2>/dev/null)"
done
```

Erwartet auf PROD: `nginx` und `docker` `enabled/active`, alle `mariadb`/`php8.4-fpm`/`fischer-*`
`disabled/inactive`. Die Compose-Container haben `restart: unless-stopped`, Docker ist enabled –
ein Reboot startet das Portal ohne manuelle Schritte.

## Git-Stand auf TEST

Der Deploy-Checkout liegt unter `/srv/fischer-portal-src` und wird vom Receiver verwaltet. Für
manuelle Pushes einen eigenen Klon verwenden:

```bash
git clone https://gitea.servicetest.richard-fischer.de/Richard-Fischer/fischer-portal.git
cd fischer-portal
git fetch origin
for b in main develop; do
  printf '%-8s %s %s\n' "$b" "$(git rev-parse --short origin/$b)" "$(git log -1 --format=%s origin/$b)"
done
```

Push aus diesem Klon, ohne den Token im Klartext zu zeigen:

```bash
set -a; . /opt/platform/config/environments/dev.env; set +a
umask 077
printf 'http://%s:%s@127.0.0.1:3000\n' "$GITEA_ADMIN_USER" "$GITEA_ADMIN_PASSWORD" > /tmp/gitea-creds
git config credential.helper 'store --file=/tmp/gitea-creds'
git push origin develop
git config --unset credential.helper
rm -f /tmp/gitea-creds
```

## Staging (historisch)

Die Staging-Kopie lief auf `127.0.0.1:8089` mit einer Kopie der Live-DB und der Live-Daten. Sie ist
nach dem Cutover gestoppt; die Daten liegen unter `/srv/fischer-portal-prod/staging-*` und
`staging.env` (0600). Zum erneuten Hochfahren:

```bash
cd /srv/fischer-portal-prod
sudo docker compose -p fischer-portal-staging \
  -f docker-compose.yml --env-file staging.env up -d
```

Danach per SSH-Tunnel `8089` öffnen. **Nie** mit echten Daten destruktiv testen.

## Nützliche Einzelprüfungen

```bash
# Image-Tags auf PROD
sudo docker images --format '{{.Repository}}:{{.Tag}}\t{{.CreatedSince}}' | grep fischer-portal-app

# App-Logs
sudo docker logs --tail 100 fischer-portal-prod-app-1

# Rechnungsdienst im Container
sudo docker exec fischer-portal-prod-app-1 curl -sS --max-time 10 http://127.0.0.1:8090/status

# Plattenplatz
df -h /; du -sh /var/backups/mariadb

# nginx-Vhosts
ls -la /etc/nginx/sites-enabled
```

## Weiterführend

- [Produktion (PROD)](production) – Architektur, Deploy, Rollback, Backups
- [Setup-Report PROD](https://github.com/403access/custom-infra/blob/main/docs/setup-report-2026-12-07-prod.md)
- [Offene Punkte](https://github.com/403access/custom-infra/blob/main/docs/roadmap/07-open-items.md)
