# PR previews with per-preview HTTP-01 TLS

Status: **implemented and verified end to end.** Coolify creates the preview, the container runs,
`portal-preview-router` issues the HTTP-01 certificate, and the preview is reachable over HTTPS.
Verified on 2026-12-07 with PR #9, including login and cleanup after the PR was closed.

Goal: every pull request to `develop` gets

```text
https://pr-<PR-ID>.servicetest.richard-fischer.de
```

with its own certificate, database, files and login, and no production data.

## Flow

```text
PR to develop
  → Gitea pull_request webhook
  → Coolify creates an ApplicationPreview
  → preview app on a random 127.0.0.1 port
  → preview MariaDB + files under *-pr-<id>
  → portal-preview-router finds the port
  → certbot webroot issues a certificate for pr-<id>.servicetest…
  → nginx 443 server block points to the preview port
  → https://pr-<id>.servicetest.richard-fischer.de
```

On PR close/merge:

```text
Coolify removes containers
  → router removes the nginx map entry
  → after 15 min: TLS config + certificate removed
  → after 60 min: preview data directories removed
```

## Components

| Component | Purpose |
|---|---|
| `deploy/portal/preview-router.ts` | Bun controller: discovery, certbot, nginx map, TLS config, cleanup |
| `portal-preview-router.service` | oneshot service, runs every 10 s |
| `portal-preview-router.timer` | triggers the service |
| `/etc/nginx/conf.d/portal-preview-ports.map` | preview host → random port |
| `/etc/nginx/conf.d/portal-main-port.map` | `servicetest` → main app random port |
| `/etc/nginx/sites-available/preview` | port 80 ACME + HTTPS redirect |
| `/etc/nginx/sites-available/preview-<ID>` | generated per-preview TLS server block |
| `/etc/letsencrypt/live/pr-<ID>.servicetest…` | per-preview certificate |

The main TEST app and every preview publish a random loopback port (`127.0.0.1::80`). The router
maps the main port and the preview ports, so no fixed `8088` port is required.

## Preview data

- DB: `/srv/fischer-portal-stack/db-pr-<ID>`
- Files: `/var/lib/bestellportal-pr-<ID>`
- Network: `unybh02lltjm3wfy6eig3bh0-<ID>`
- Login: `preview-admin`
- Password: Coolify preview env `PREVIEW_ADMIN_PASSWORD`

`PREVIEW_SEED=auto` detects a preview from `SERVICE_NAME_APP=app-pr-<ID>` and then applies
`sql/schema.sql`, creates a minimal `lager`/`filialen` row and the preview admin. No production data
is copied.

## Certificates

Each preview gets its own Let's Encrypt certificate via HTTP-01:

```bash
certbot certonly --webroot -w /var/www/hub \
  --cert-name pr-<ID>.servicetest.richard-fischer.de \
  -d pr-<ID>.servicetest.richard-fischer.de \
  --non-interactive --agree-tos --keep-until-expiring
```

No wildcard and no Netcup API are needed. Limitations:

- one certificate per preview,
- Let's Encrypt rate limit: about 50 certificates per registered domain per week,
- issuance takes 10–60 seconds after the container starts,
- long-lived PRs rely on the normal certbot renewal (the cert remains in `/etc/letsencrypt`),
- certificate names appear in public Certificate Transparency logs.

## Resolved: Coolify preview deployment

Coolify 4.5.2 created empty `SERVICE_NAME_DB` environment rows on Compose deploys. The invalid
encrypted values caused an HTTP 500 on the application page and made the preview job fail before
creating containers or the network. `deploy/ops/clean-coolify-empty-env.sh` removes those rows, and
`coolify-empty-env-cleanup.timer` runs it every 30 seconds. The script only deletes empty or
`SERVICE_NAME_*` rows with invalid payloads, repairs plain booleans and leaves unknown values
untouched.

```bash
sudo install -m 755 deploy/ops/clean-coolify-empty-env.sh /usr/local/sbin/clean-coolify-empty-env
sudo install -m 644 deploy/systemd/coolify-empty-env-cleanup.service /etc/systemd/system/
sudo install -m 644 deploy/systemd/coolify-empty-env-cleanup.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now coolify-empty-env-cleanup.timer
```

## Tests

```bash
bun test tests/preview
```

The tests cover:

- new preview → certbot, map, TLS config and nginx reload,
- existing certificate → no reissue,
- stale preview → cert/config/state cleanup,
- certbot failure → no TLS config,
- main app port mapping.

## Checks

```bash
sudo bash deploy/ops/check-preview.sh <ID>
curl -sS -o /dev/null -w '%{http_code}\n' https://pr-<ID>.servicetest.richard-fischer.de/
openssl s_client -servername pr-<ID>.servicetest.richard-fischer.de \
  -connect pr-<ID>.servicetest.richard-fischer.de:443 </dev/null 2>/dev/null \
  | openssl x509 -noout -subject -ext subjectAltName -dates
sudo systemctl status portal-preview-router.timer --no-pager
sudo journalctl -u portal-preview-router.service -n 50 --no-pager
```

## Related

- [PR previews (German runbook)](https://github.com/403access/custom-infra/blob/main/docs-site/docs/operations/previews.md)
- [Wildcard TLS (alternative, not used)](wildcard-tls.md)
- [Production runbook](https://github.com/403access/custom-infra/blob/main/docs-site/docs/operations/production.md)
