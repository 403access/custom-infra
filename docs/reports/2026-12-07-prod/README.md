# Service screenshots (TEST platform)

These screenshots show the authenticated TEST services used by the Fischer platform:

| File | Service | URL through the tunnel |
|---|---|---|
| `screenshots/06-service-gitea.png` | Gitea repository at capture time (`platform-admin/fischer-portal`); the canonical repo is now `Richard-Fischer/fischer-portal` | `http://127.0.0.1:13000` |
| `screenshots/07-service-coolify.png` | Coolify dashboard, project `Platform` | `http://127.0.0.1:18000` |
| `screenshots/08-service-uptime-kuma.png` | Uptime Kuma dashboard and current monitor state | `http://127.0.0.1:13001` |
| `screenshots/09-portal-dashboard.png` | Portal dashboard after login | `https://servicetest.richard-fischer.de/` |
| `screenshots/10-portal-system.png` | Portal System page (backups, disk, services) | `https://servicetest.richard-fischer.de/system` |
| `screenshots/11-portal-versionen.png` | Portal release notes / versions | `https://servicetest.richard-fischer.de/versionen` |

The portal screenshots (`01`–`03` and `09`–`11`) are taken directly over the public HTTPS
URLs and do not need a tunnel.

## Why a tunnel

The TEST services listen on `127.0.0.1:3000`, `127.0.0.1:8000` and `127.0.0.1:3001`. There are no
public DNS records or TLS certificates for `gitea.`, `coolify.` and `uptime.servicetest…`, so the
screenshots use local SSH forwards.

TEST has `AllowTcpForwarding no` in its SSH configuration. For the capture, a temporary drop-in was
added and removed afterwards:

```text
# /etc/ssh/sshd_config.d/99-fadmin-screenshot-tunnel.conf
Match User fadmin
    AllowTcpForwarding local
    PermitOpen 127.0.0.1:3000 127.0.0.1:8000 127.0.0.1:3001
```

```bash
sudo sshd -t
sudo systemctl reload ssh
# ... capture ...
sudo rm /etc/ssh/sshd_config.d/99-fadmin-screenshot-tunnel.conf
sudo systemctl reload ssh
```

Do not leave the drop-in enabled. It is only for screenshot capture.

## Credentials

Create an env file with mode `0600` containing the platform credentials. The wrapper accepts the
names from `/opt/platform/config/environments/dev.env` on TEST:

```bash
umask 077
ssh fadmin@62.83.133.82 \
  'sudo -n grep -E "^(GITEA_ADMIN_USER|GITEA_ADMIN_PASSWORD|COOLIFY_ROOT_EMAIL|COOLIFY_ROOT_PASSWORD|KUMA_ADMIN_USER|KUMA_ADMIN_PASSWORD)=" /opt/platform/config/environments/dev.env' \
  > /tmp/fischer-creds.env
```

The file is not committed. The script reads it, logs in, and keeps cookies in the temporary browser
context only.

## Run

```bash
cd docs/reports/2026-12-07-prod
FISCHER_CREDS=/tmp/fischer-creds.env ./capture-service-screenshots.sh
```

The wrapper starts the SSH tunnel (local `13000`, `18000`, `13001`), installs the local Playwright
dependency if needed, and writes the three PNGs into `screenshots/`.

Coolify shows a one-time welcome wizard even though the project already exists. The script clicks
**Skip setup** to reach the dashboard; this only dismisses the wizard, it does not change the
project or its deployments.

## Portal screenshots

The portal login page is public, but the authenticated pages need a session. TEST stores only
Argon2id password hashes, so there is no plaintext portal password to "grab". For a one-off capture,
create a temporary admin account on **TEST only**, take the screenshots, then delete it.

```bash
# on the machine that runs the browser
PW="$(openssl rand -hex 16)"
HASH="$(php -r 'echo password_hash($argv[1], PASSWORD_ARGON2ID);' "$PW")"

# on TEST: create a temporary admin in the branch scope (bypasses the 2FA prompt)
printf "INSERT INTO users (username, display_name, password_hash, admin, filiale_id, aktiv, must_change_pw, zwei_faktor) VALUES ('screenshot-admin', 'Screenshot Test', '%s', 1, 'aach', 1, 0, 0);\n" "$HASH" |
  ssh fadmin@62.83.133.82 \
    'sudo -n docker exec -i db-unybh02lltjm3wfy6eig3bh0-20261207T000220 sh -c '\''mariadb -uroot -p"$MARIADB_ROOT_PASSWORD" bestellportal'\'''

# capture
PORTAL_URL=https://servicetest.richard-fischer.de \
PORTAL_USER=screenshot-admin \
PORTAL_PASSWORD="$PW" \
bun capture-portal-screenshots.mjs screenshots

# cleanup
printf "DELETE FROM login_attempts WHERE username = 'screenshot-admin';\nDELETE FROM users WHERE username = 'screenshot-admin';\n" |
  ssh fadmin@62.83.133.82 \
    'sudo -n docker exec -i db-unybh02lltjm3wfy6eig3bh0-20261207T000220 sh -c '\''mariadb -uroot -p"$MARIADB_ROOT_PASSWORD" bestellportal'\'''
```

The `filiale_id` assignment is only there to avoid the mandatory 2FA setup for non-branch accounts;
`admin=1` keeps the admin pages reachable. **Never run this against PROD.** The account is deleted
after the capture.

`/verwaltung` and `/protokoll` are deliberately not captured: they contain real employee names,
login timestamps and audit data. The dashboard, System page and release notes are enough for the
report and contain no personal data.

The TEST System page still uses the host-based status script, so it shows container services as
`inactive`. PROD uses the container-aware script and reports `im Container`.

## Notes

- Gitea's configured `ROOT_URL` is the public `https://gitea.servicetest…` URL, but the repository
  page renders correctly through the HTTP tunnel. No DNS or TLS change is required for the capture.
- Uptime Kuma is shown **after the monitor repair**: five monitors are online (`Gitea`, `Coolify`,
  `Coolify realtime`, `Portal TEST`, `Portal PROD`). The old `ECONNREFUSED` entries remain in the
  event list as history. The code uses `host.docker.internal` (Docker host gateway) and updates
  existing monitors on apply.
- The script uses the system Chrome by default (`PLAYWRIGHT_CHANNEL=chrome`). Set
  `PLAYWRIGHT_CHANNEL=chromium` to use Playwright's bundled browser.
