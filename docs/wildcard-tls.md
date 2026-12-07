# Wildcard TLS for servicetest

Status: **DNS wildcard exists, TLS wildcard not yet issued.** PR previews currently use HTTP.
Issuance requires Netcup DNS API credentials in `/root/.netcup-api` (mode `0600`) on TEST.

Goal: a single Let's Encrypt certificate for

```text
servicetest.richard-fischer.de
*.servicetest.richard-fischer.de
```

This covers every `pr-<id>.servicetest.richard-fischer.de` preview and can optionally replace the
individual certificates for `coolify.`, `gitea.` and `uptime.`.

## Why DNS-01

Wildcard certificates cannot be validated over HTTP-01. Let's Encrypt requires a TXT record at
`_acme-challenge.servicetest.richard-fischer.de`. The `richard-fischer.de` zone is hosted at Netcup,
so the issuance needs DNS write access.

## Prerequisites

| Item | Check |
|---|---|
| Wildcard DNS | `dig +short test.servicetest.richard-fischer.de A` → `62.83.133.82` |
| Netcup API file | `/root/.netcup-api`, mode `0600`, three variables |
| Ports 80/443 | `curl -I https://servicetest.richard-fischer.de/` |
| Python venv | `python3 -m venv` works; install `python3-venv` if needed |

Create the Netcup API file (do not paste secrets into chat or Git):

```bash
sudo install -m 600 /dev/null /root/.netcup-api
sudo nano /root/.netcup-api
```

```ini
NETCUP_CUSTOMER_ID=123456
NETCUP_API_KEY=...
NETCUP_API_PASSWORD=...
```

Verify without printing values:

```bash
sudo stat -c '%a %U:%G %n' /root/.netcup-api
sudo grep -oE '^[A-Z_]+' /root/.netcup-api
```

The Netcup API key allows DNS changes for `richard-fischer.de`. Keep it in the password manager and
rotate it if exposed.

## Isolated Certbot environment

System Certbot 4.0.0 has no Netcup plugin. Use a dedicated venv and a separate config directory so
the existing certificates and `certbot.timer` are untouched.

```bash
sudo apt-get update
sudo apt-get install -y python3-venv
sudo python3 -m venv /opt/certbot-wildcard
sudo /opt/certbot-wildcard/bin/pip install --upgrade pip
sudo /opt/certbot-wildcard/bin/pip install certbot certbot-dns-netcup
```

Plugin credentials:

```bash
sudo install -d -m 700 /etc/letsencrypt-wildcard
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

## Issue the certificate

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

Result:

```text
/etc/letsencrypt-wildcard/live/servicetest-wildcard/fullchain.pem
/etc/letsencrypt-wildcard/live/servicetest-wildcard/privkey.pem
```

Verify the SAN:

```bash
openssl x509 -in /etc/letsencrypt-wildcard/live/servicetest-wildcard/fullchain.pem \
  -noout -subject -ext subjectAltName -dates
```

## Nginx preview vhost over HTTPS

The preview router still maps `pr-<id>` to a random app port. Port 80 only handles ACME and the
redirect:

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

```bash
sudo nginx -t
sudo systemctl reload nginx
```

## Switch Coolify previews to HTTPS

For the Coolify app `Fischer Portal (Git)`:

| Setting | Value |
|---|---|
| `preview_url_template` | `https://pr-{{pr_id}}.{{domain}}` |
| Preview env `COOKIE_SECURE` | `true` |
| Preview env `APP_PORTS` | `127.0.0.1::80` (unchanged) |
| Preview env `PREVIEW_SEED` | `true` (unchanged) |

Create a new PR or push a `synchronized` update. Existing previews are rebuilt on their next deploy.

## Optional: consolidate existing vhosts

The wildcard certificate also covers `servicetest.richard-fischer.de`, `coolify.`, `gitea.` and
`uptime.`. You can point these vhosts at the wildcard paths:

- `/etc/nginx/sites-available/portal`
- `/etc/nginx/sites-available/platform`

This is optional. Preview TLS only needs the preview vhost.

## Automatic renewal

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
```

The system `certbot.timer` remains independent because the wildcard certificate has its own config
directory.

## Verification

```bash
openssl s_client -servername pr-<ID>.servicetest.richard-fischer.de \
  -connect pr-<ID>.servicetest.richard-fischer.de:443 </dev/null 2>/dev/null \
  | openssl x509 -noout -subject -ext subjectAltName -dates

curl -I https://pr-<ID>.servicetest.richard-fischer.de/
```

Full test: open a PR to `develop`, wait for the preview, open the HTTPS URL and log in as
`preview-admin`.

## Manual TXT fallback

If no API access is available:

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

Add both TXT values for `_acme-challenge.servicetest.richard-fischer.de` in the Netcup panel, wait
for propagation, then continue. Renewal is manual (about every 90 days). The API path is preferred.

## Security and rollback

- `/root/.netcup-api` and `/etc/letsencrypt-wildcard/netcup.ini` are `0600 root:root`.
- The Netcup API key controls DNS for the zone; rotate it if exposed.
- Rollback to HTTP: restore the 80-only preview vhost, set `preview_url_template` to `http://…`
  and `COOKIE_SECURE=false`, then reload nginx. The certificate can remain on disk.
- A compromised wildcard key affects all preview and platform subdomains. Protect the key.

## Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| `dns-netcup` not found | venv/plugin missing | `pip install certbot-dns-netcup` in `/opt/certbot-wildcard` |
| DNS-01 fails | API permissions/TTL/propagation | Check key, zone, `dns_netcup_propagation_seconds` |
| nginx fails to start | cert path or map missing | `nginx -t`, check paths and map file |
| Preview 502 | app/seed not ready | Check container logs and health |
| Preview 503 | router map empty | Check `portal-preview-router` and container labels |
| HTTPS login fails | `COOKIE_SECURE`/template still HTTP | Update Coolify preview env and template |

## Related

- [PR previews](https://github.com/403access/custom-infra/blob/main/docs-site/docs/operations/previews.md)
- [DNS and TLS](https://github.com/403access/custom-infra/blob/main/docs-site/docs/operations/dns-tls.md)
- [Wildcard DNS](https://github.com/403access/custom-infra/blob/main/docs-site/docs/operations/dns-wildcard.md)
