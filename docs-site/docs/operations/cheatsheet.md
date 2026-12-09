---
sidebar_position: 10
title: Kommandos & Zugänge
description: "Geprüfte Betriebs-, Debug- und Zugriffskommandos für TEST und PROD."
---

# Kommandos & Zugänge

Diese Seite sammelt die Kommandos, die beim Aufbau und Betrieb von Plattform, TEST und PROD
tatsächlich gebraucht wurden. Sie ergänzt das Runbook [Produktion (PROD)](production).

:::warning Secrets
Das private SSH-Key wird **nie** gelesen, kopiert oder ausgegeben. Es wird ausschließlich per
`ssh -i <pfad>` verwendet. Env-Dateien mit Passwörtern (`live.env`, `test.env`,
`/etc/fischer-deploy.env`) nicht ungefiltert ausgeben – nur einzelne, redigierte Schlüssel oder
Längen prüfen.
:::

## Zugänge und Inventar

| | TEST | PROD |
|---|---|---|
| Plattform | `intern` (Gitea/Coolify) | `intern` |
| Portal-URL | `https://servicetest.richard-fischer.de` | `https://service.richard-fischer.de` |
| Portal-Host | PROD (`159.195.210.155`) | PROD (`159.195.210.155`) |
| Portal-Port intern | `127.0.0.1:8089` (Coolify-Service) | `127.0.0.1:8088` (Coolify-Service) |
| Deployment | Coolify-Service `fischer-portal-test-coolify` | Coolify-Service `fischer-portal-prod-coolify` |
| Build/Deploy | Receiver → Build auf PROD → Registry → Coolify | dito |
| Deploy-Empfänger | `fischer-deploy-webhook.service` (intern, `:8099`) | dito |
| Repo | Gitea `Richard-Fischer/fischer-portal` | `main` = PROD, `develop` = TEST |

Der alte `servicetest`-VPS (`62.83.133.82`) ist stillgelegt; TEST läuft auf PROD.
Die Plattform (Gitea, Coolify, Uptime, Doku) liegt auf `intern`.

:::warning Branch-Schutz
`main` ist geschützt: direkte Pushes werden von Gitea abgelehnt, Force-Push ist deaktiviert.
Änderungen kommen ausschließlich über einen Pull Request nach `main`. `develop` ist direkt
pushbar und deployt TEST automatisch.
:::

Lokaler SSH-Aufruf (Key nur per Pfad):

```bash
# intern (Plattform)
KEY=host-report/keys/intern_ed25519
KNOWN=host-report/keys/intern_known_hosts
ssh -i "$KEY" -o IdentitiesOnly=yes -o BatchMode=yes -o StrictHostKeyChecking=yes \
  -o UserKnownHostsFile="$KNOWN" devuser@intern.richard-fischer.de

# PROD (Betrieb)
KEY=credentials/fischer-entwickler_ed25519
KNOWN=credentials/known_hosts.txt
ssh -i "$KEY" -o IdentitiesOnly=yes -o BatchMode=yes -o StrictHostKeyChecking=yes \
  -o UserKnownHostsFile="$KNOWN" fadmin@159.195.210.155
```

Auf intern werden Root-Kommandos über `su -` ausgeführt (devuser hat kein sudo). Auf PROD nutzt
`fadmin` `sudo -n`.

## Lokaler Zugriff

VPN auf macOS (natives OpenVPN, nicht der WatchGuard-/OpenVPN-Connect-Client):

```bash
sudo /opt/homebrew/opt/openvpn/sbin/openvpn \
  --config ~/Downloads/wg-vpn/fischer-intern.ovpn
# macOS-Passwort, Auth-Username `omolnar`, VPN-Passwort, AuthPoint bestätigen

ifconfig utun7 | grep "inet 10.111"                    # 10.111.1.2
netstat -rn -f inet | grep 192.168.16                  # 10.111.1.1, utun7
dscacheutil -q host -a name intern.richard-fischer.de  # 192.168.16.10
```

Im VPN sind `intern.richard-fischer.de` und `*.intern.richard-fischer.de` direkt erreichbar; die
Web-UIs (Gitea, Coolify, Uptime, Doku, Deploys) laufen über HTTPS, ein Tunnel ist nicht nötig.
Der SSH-Zugang zu intern steht oben unter „Zugänge und Inventar“; Root-Kommandos dort über `su -`.

Außerhalb des VPN die Web-UIs über einen SSH-Tunnel auf `devuser@intern.richard-fischer.de`
verwenden; die Ports sind Gitea 3000, Coolify 8000, Uptime 3001, Doku 8090. Die Portal-Ports
`8088`/`8089` liegen nur auf dem PROD-Host und sind dort per `curl`/`docker` zu prüfen; PROD
erlaubt keine TCP-Forwards.

## Deploy und Webhook

```bash
# auf intern (root): deployen
/usr/local/sbin/fischer-deploy prod <sha>
/usr/local/sbin/fischer-deploy test <sha>

# Logs
journalctl -u fischer-deploy-webhook -f        # intern
tail -f /var/log/fischer-build-deploy.log      # PROD

# Historie
# http://deploys.intern.richard-fischer.de/ (per VPN/SOCKS)

# Receiver-Gesundheit (intern, lokal und aus dem Gitea-Container)
curl -sS http://127.0.0.1:8099/health
docker exec gitea sh -c 'wget -qO- http://host.docker.internal:8099/health'
```

Gitea-Hook prüfen (auf intern als root; Token aus `/etc/fischer-deploy.env`, nicht ausgeben):

```bash
set -a; . /etc/fischer-deploy.env; set +a
curl -sS -H "Authorization: token $GITEA_TOKEN" \
  'http://127.0.0.1:3000/api/v1/repos/Richard-Fischer/fischer-portal/hooks' |
  jq -r '.[] | "\(.id) active=\(.active) events=\(.events|join(",")) url=\(.config.url)"'
```

Gitea erreicht den Receiver über `host.docker.internal:8099`; UFW erlaubt `:8099` nur aus
`172.16.0.0/12`.

```bash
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
sudo docker ps --format '{{.Names}}\t{{.Status}}\t{{.Image}}' | grep -E 'app-n8jzy5b4|fischer-portal-prod-db-1'
curl -sS -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8088/

# App-Logs (Coolify-Container)
sudo docker logs --tail 100 app-n8jzy5b4eewedw1vgoh9frpu

# Rechnungsdienst im App-Container
sudo docker exec app-n8jzy5b4eewedw1vgoh9frpu curl -sS --max-time 10 http://127.0.0.1:8090/status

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

## Status

```bash
# Status-JSON (System-Seite)
sudo /usr/local/sbin/portal-status.py
python3 - <<'PY'
import json
d = json.load(open('/var/lib/bestellportal/status/system.json'))
print('dienste:', d['dienste'])
PY

# Timer
sudo systemctl list-timers portal-status.timer --no-pager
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

## Git-Stand und manuelle Pushes

Der Deploy-Checkout liegt unter `/srv/fischer-portal-src` und wird vom Receiver verwaltet. Für
manuelle Pushes einen eigenen Klon über den Token/Tunnel verwenden:

```bash
ssh -N -L 127.0.0.1:13000:127.0.0.1:3000 devuser@intern.richard-fischer.de
TOKEN="$(cat ~/.config/gitea/intern-token)"
git clone "http://oauth2:$TOKEN@127.0.0.1:13000/Richard-Fischer/fischer-portal.git"
cd fischer-portal
git fetch origin
for b in main develop; do
  printf '%-8s %s %s\n' "$b" "$(git rev-parse --short origin/$b)" "$(git log -1 --format=%s origin/$b)"
done
```

Push aus diesem Klon, ohne den Token im Klartext auszugeben:

```bash
umask 077
printf 'http://oauth2:%s@127.0.0.1:13000\n' "$(cat ~/.config/gitea/intern-token)" > /tmp/gitea-creds
git config credential.helper 'store --file=/tmp/gitea-creds'
git push origin develop
git config --unset credential.helper
rm -f /tmp/gitea-creds
```

## Testsystem (PROD-Host)

TEST läuft als Coolify-Service `fischer-portal-test-coolify` auf `127.0.0.1:8089` und ist über
`https://servicetest.richard-fischer.de` erreichbar. Eine separate Staging-Kopie gibt es nicht
mehr. Der Service liest `/srv/fischer-portal-test/{test.env,data,live-db}`; die Daten sind
synthetisch. **Nie** mit echten Daten destruktiv testen.

## Nützliche Einzelprüfungen

```bash
# Image-Tags auf PROD
sudo docker images --format '{{.Repository}}:{{.Tag}}\t{{.CreatedSince}}' | grep fischer-portal-app

# App-Logs
sudo docker logs --tail 100 fischer-portal-prod-app-1

# Rechnungsdienst im Container
sudo docker exec fischer-portal-prod-app-1 curl -sS --max-time 10 http://127.0.0.1:8090/status

# Plattenplatz
df -h /; du -sh /var/lib/bestellportal

# nginx-Vhosts
ls -la /etc/nginx/sites-enabled
```

## Weiterführend

- [Produktion (PROD)](production) – Architektur, Deploy, Rollback, Status
- [Setup-Report PROD](https://github.com/403access/custom-infra/blob/main/docs/setup-report-2026-12-07-prod.md)
- [Offene Punkte](https://github.com/403access/custom-infra/blob/main/docs/roadmap/07-open-items.md)
