# nginx edge proxy

Coolify 4.5.2 no longer installs a `coolify-proxy` container. On the test server the already
installed nginx therefore owns 80/443 and fronts:

- `coolify.<domain>` → `127.0.0.1:8000` (plus `/app/` → `127.0.0.1:6001` for realtime)
- `gitea.<domain>` → `127.0.0.1:3000`
- `uptime.<domain>` → `127.0.0.1:3001`

`nginx-platform.conf` is the exact file installed as `/etc/nginx/sites-available/platform` and
symlinked into `sites-enabled/`. Install it with:

```bash
sudo install -m 644 deploy/edge/nginx-platform.conf /etc/nginx/sites-available/platform
sudo ln -sfn /etc/nginx/sites-available/platform /etc/nginx/sites-enabled/platform
sudo nginx -t && sudo systemctl reload nginx
```

It starts as HTTP only. After the DNS A records point at the server, run:

```bash
sudo bash deploy/ops/issue-certs.sh dev
```

certbot then adds TLS and the HTTP→HTTPS redirect to the same server blocks.

If Coolify’s own proxy is installed later, stop and disable nginx first; both cannot own 80/443.
