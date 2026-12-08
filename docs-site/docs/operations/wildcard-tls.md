---
sidebar_position: 13
title: Wildcard-TLS für servicetest
description: "DNS-01-Wildcard-Zertifikat für servicetest.richard-fischer.de und *.servicetest.richard-fischer.de über die Netcup-API."
---

# Wildcard-TLS für servicetest

:::info Status
**Nicht verwendet und historisch.** Für PR-Vorschauen wird ein eigenes HTTP-01-Zertifikat pro
Preview gewählt; die Plattform liegt auf `intern`, `*.servicetest` dient nur noch Previews auf PROD.
Diese Seite bleibt als Alternative dokumentiert.
:::

Ziel: ein einzelnes Let's-Encrypt-Zertifikat für

```text
servicetest.richard-fischer.de
*.servicetest.richard-fischer.de
```

Damit sind alle Preview-Namen `pr-<ID>.servicetest.richard-fischer.de` und optional auch
`coolify.`, `gitea.` und `uptime.` per HTTPS erreichbar.

## Warum DNS-01?

Eine Wildcard kann nicht per HTTP-01 validiert werden. Let's Encrypt verlangt einen TXT-Record
`_acme-challenge.servicetest.richard-fischer.de`. Die Zone `richard-fischer.de` liegt bei Netcup;
deshalb braucht der Certbot-Lauf Schreibzugriff auf diese Zone.

## Voraussetzungen

| Voraussetzung | Prüfen |
|---|---|
| DNS-Wildcard zeigt auf PROD | `dig +short test.servicetest.richard-fischer.de A` → `159.195.210.155` |
| Netcup-API-Zugang | `/root/.netcup-api` existiert, Modus `0600`, drei Variablen |
| Port 80/443 erreichbar | `curl -I https://servicetest.richard-fischer.de/` |
| Certbot/venv | `python3 -m venv` verfügbar; `python3-venv` ggf. nachinstallieren |

### Netcup-API-Datei

Im Netcup-CCP unter **Master Data → API** einen API-Key und ein API-Passwort erzeugen. Die
Kundennummer steht in den Stammdaten.

Auf TEST:

```bash
sudo install -m 600 /dev/null /root/.netcup-api
sudo nano /root/.netcup-api
```

Inhalt:

```ini
NETCUP_CUSTOMER_ID=123456
NETCUP_API_KEY=...
NETCUP_API_PASSWORD=...
```

Prüfen, ohne die Werte auszugeben:

```bash
sudo stat -c '%a %U:%G %n' /root/.netcup-api
sudo grep -oE '^[A-Z_]+' /root/.netcup-api
```

:::warning
Die Netcup-API-Zugangsdaten erlauben DNS-Änderungen an der Zone `richard-fischer.de`. Sie gehören
nicht ins Repository und nicht in Chat/Logs. Nach der Einrichtung im Passwortmanager ablegen und
bei Bedarf rotieren.
:::

## Isolierte Certbot-Umgebung

Das System-Certbot 4.0.0 hat kein Netcup-Plugin. Deshalb wird eine eigene venv mit eigenem
Config-Verzeichnis verwendet. Die bestehenden Zertifikate und der bestehende `certbot.timer`
bleiben unberührt.

```bash
sudo apt-get update
sudo apt-get install -y python3-venv
sudo python3 -m venv /opt/certbot-wildcard
sudo /opt/certbot-wildcard/bin/pip install --upgrade pip
sudo /opt/certbot-wildcard/bin/pip install certbot certbot-dns-netcup
```

Credentials-Datei für das Plugin:

```bash
sudo install -m 600 -d /etc/letsencrypt-wildcard
sudo install -m 600 /dev/null /etc/letsencrypt-wildcard/netcup.ini
sudo nano /etc/letsencrypt-wildcard/netcup.ini
```

```ini
dns_netcup_customer_id = 123456
dns_netcup_api_key = ...
dns_netcup_api_password = ...
dns_netcup_propagation_seconds = 120
dns_netcup_ttl = 300
```

## Zertifikat ausstellen

```bash
sudo /opt/certbot-wildcard/bin/certbot certonly \
  --config-dir /etc/letsencrypt-wildcard \
  --work-dir /var/lib/letsencrypt-wildcard \
  --logs-dir /var/log/letsencrypt-wildcard \
  --authenticator dns-netcup \
  --dns-netcup-credentials /etc/letsencrypt-wildcard/netcup.ini \
  --cert-name servicetest-wildcard \
  -d servicetest.richard-fischer.de \
  -d '*.servicetest.richard-fischer.de' \
  --email <admin-mail> \
  --agree-tos --non-interactive
```

Ergebnis:

```text
/etc/letsencrypt-wildcard/live/servicetest-wildcard/fullchain.pem
/etc/letsencrypt-wildcard/live/servicetest-wildcard/privkey.pem
```

Prüfen:

```bash
sudo /opt/certbot-wildcard/bin/certbot certificates \
  --config-dir /etc/letsencrypt-wildcard

openssl x509 -in /etc/letsencrypt-wildcard/live/servicetest-wildcard/fullchain.pem \
  -noout -subject -ext subjectAltName -dates
```

Erwartet: SAN enthält `servicetest.richard-fischer.de` und
`*.servicetest.richard-fischer.de`.

## nginx für Vorschauen auf HTTPS

Die Preview-Domain bleibt `pr-<ID>.servicetest.richard-fischer.de`; der Router mappt weiterhin auf
den zufälligen App-Port. Der 80er-Block macht nur noch ACME und Redirect:

```nginx
# /etc/nginx/sites-available/preview
map $host $portal_preview_port {
    default "";
    include /etc/nginx/conf.d/portal-preview-ports.map;
}

server {
    listen 80;
    listen [::]:80;
    server_name ~^pr-(?<prid>\d+)\.servicetest\.richard-fischer\.de$;

    location /.well-known/acme-challenge/ {
        root /var/www/hub;
    }
    location / {
        return 301 https://$host$request_uri;
    }
}

server {
    listen 443 ssl;
    listen [::]:443 ssl;
    http2 on;
    server_name ~^pr-(?<prid>\d+)\.servicetest\.richard-fischer\.de$;

    ssl_certificate     /etc/letsencrypt-wildcard/live/servicetest-wildcard/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt-wildcard/live/servicetest-wildcard/privkey.pem;
    include snippets/tls.conf;
    include snippets/sicherheit.conf;
    add_header X-Robots-Tag "noindex, nofollow" always;

    client_max_body_size 25m;

    location / {
        if ($portal_preview_port = "") {
            return 503;
        }
        proxy_pass http://127.0.0.1:$portal_preview_port;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto https;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_read_timeout 120s;
    }
}
```

Aktivieren:

```bash
sudo nginx -t
sudo systemctl reload nginx
```

## Previews auf HTTPS prüfen

Die Previews laufen receiver-basiert (`fischer-preview-deploy` auf intern). In der
Standardvariante erzeugt der Receiver pro PR ein eigenes HTTP-01-Zertifikat; bei der
Wildcard-Variante würde stattdessen das oben gezeigte Wildcard-Zertifikat verwendet. In beiden
Fällen gilt:

| Einstellung | Wert |
|---|---|
| URL-Template | `https://pr-{{pr_id}}.servicetest.richard-fischer.de` |
| `COOKIE_SECURE` | `true` |
| `APP_PORTS` | `127.0.0.1::80` |
| `PREVIEW_SEED` | `true` |

Danach einen neuen PR öffnen oder einen `synchronized`-Push erzeugen; der Receiver baut die
Preview neu auf.

## Optional: bestehende Vhosts konsolidieren

Das Wildcard-Zertifikat deckt auch `servicetest.richard-fischer.de`, `coolify.`, `gitea.` und
`uptime.` ab. Wenn gewünscht, können die bestehenden Vhosts auf die Wildcard-Pfade umgestellt
werden:

- `/etc/nginx/sites-available/portal` (`servicetest`)
- `/etc/nginx/sites-available/platform` (`coolify`, `gitea`, `uptime`)

Das ist **optional**. Für die PR-Vorschauen reicht der Preview-Vhost. Die bestehenden
Einzelzertifikate bleiben sonst unverändert und werden weiter über den System-Certbot erneuert.

## Automatische Erneuerung

```ini
# /etc/systemd/system/certbot-wildcard.service
[Unit]
Description=Renew the servicetest wildcard certificate
After=network-online.target
Wants=network-online.target

[Service]
Type=oneshot
ExecStart=/bin/sh -c '/opt/certbot-wildcard/bin/certbot renew --config-dir /etc/letsencrypt-wildcard --work-dir /var/lib/letsencrypt-wildcard --logs-dir /var/log/letsencrypt-wildcard --deploy-hook "systemctl reload nginx"'
```

```ini
# /etc/systemd/system/certbot-wildcard.timer
[Unit]
Description=Daily renewal check for the servicetest wildcard certificate

[Timer]
OnCalendar=*-*-* 03:15:00
RandomizedDelaySec=3600
Persistent=true

[Install]
WantedBy=timers.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now certbot-wildcard.timer
sudo systemctl start certbot-wildcard.service
sudo /opt/certbot-wildcard/bin/certbot renew --dry-run \
  --config-dir /etc/letsencrypt-wildcard \
  --work-dir /var/lib/letsencrypt-wildcard \
  --logs-dir /var/log/letsencrypt-wildcard
sudo systemctl list-timers certbot-wildcard.timer
```

Der System-`certbot.timer` bleibt unabhängig, weil das Wildcard-Zertifikat in einem separaten
Config-Verzeichnis liegt.

## Prüfen

```bash
# Zertifikat und SAN
openssl s_client -servername pr-<ID>.servicetest.richard-fischer.de \
  -connect pr-<ID>.servicetest.richard-fischer.de:443 </dev/null 2>/dev/null \
  | openssl x509 -noout -subject -ext subjectAltName -dates

# Preview
curl -I https://pr-<ID>.servicetest.richard-fischer.de/
```

Ein vollständiger Test: PR nach `develop` öffnen, warten bis die Preview gesund ist, HTTPS-URL
aufrufen und mit `preview-admin` anmelden.

## Fallback: manuelle DNS-Challenge

Falls kein API-Zugang bereitgestellt werden kann:

```bash
sudo /opt/certbot-wildcard/bin/certbot certonly \
  --config-dir /etc/letsencrypt-wildcard \
  --work-dir /var/lib/letsencrypt-wildcard \
  --logs-dir /var/log/letsencrypt-wildcard \
  --manual --preferred-challenges dns \
  --cert-name servicetest-wildcard \
  -d servicetest.richard-fischer.de \
  -d '*.servicetest.richard-fischer.de'
```

Certbot zeigt zwei TXT-Werte für `_acme-challenge.servicetest.richard-fischer.de`. Beide im
Netcup-CCP anlegen, Propagation abwarten, dann bestätigen. Die Erneuerung ist damit **manuell**
(etwa alle 90 Tage). Der API-Weg ist für den Dauerbetrieb vorzuziehen.

## Sicherheit und Rollback

- `/root/.netcup-api` und `/etc/letsencrypt-wildcard/netcup.ini` sind `0600 root:root`.
- API-Zugang nur für DNS-Änderungen verwenden; bei Verdacht rotieren.
- Rollback auf HTTP: Preview-Vhost auf den alten 80er-Block zurücksetzen,
  `preview_url_template` auf `http://…` und `COOKIE_SECURE=false` setzen, nginx neu laden.
  Das Zertifikat kann liegen bleiben.
- Das Wildcard-Zertifikat deckt alle Subdomains ab; ein kompromittierter Key betrifft alle
  Preview- und Plattformnamen. Key sicher aufbewahren.

## Fehlerbilder

| Symptom | Ursache | Lösung |
|---|---|---|
| `dns-netcup` nicht gefunden | venv/Plugin fehlt | `pip install certbot-dns-netcup` in `/opt/certbot-wildcard` |
| DNS-01 schlägt fehl | API-Rechte, TTL oder Propagation | Netcup-API-Key, Zone und `propagation_seconds` prüfen |
| `NXDOMAIN`/falscher Name | Wildcard-DNS fehlt | `dig` gegen Netcup, Record prüfen |
| nginx startet nicht | Zertifikatspfad oder Map fehlt | `nginx -t`, Pfade und Map-Datei prüfen |
| Preview 502 | App-Container/Seed noch nicht bereit | Container-Logs und Health abwarten |
| Preview 503 | Preview-Stack fehlt oder ist gestoppt | `ls /srv/fischer-portal-preview/pr-<ID>`; Receiver-Log auf intern |
| Login über HTTPS schlägt fehl | `COOKIE_SECURE`/Template noch HTTP | Coolify-Preview-Env und Template prüfen |

## Verwandte Seiten

- [PR-Vorschauen (Coolify)](previews)
- [DNS und TLS](dns-tls)
- [Wildcard-DNS für servicetest](dns-wildcard)
- [Produktion (PROD)](production)
