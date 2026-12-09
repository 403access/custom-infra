# intern-side platform scripts

These files run on `intern` and are the versioned source of truth for the deploy
receiver, the preview coordinator and the deploy-history page.

| File | Installed as |
|---|---|
| `webhook-server.ts` | `/opt/fischer-deploy/webhook-server.ts` (service `fischer-deploy-webhook`) |
| `history-server.ts` | `/opt/fischer-deploy/history-server.ts` (service `fischer-deploy-history`) |
| `fischer-preview.sh` | `/usr/local/sbin/fischer-preview` |
| `fischer-deploy-webhook.service` | `/etc/systemd/system/fischer-deploy-webhook.service` |
| `fischer-deploy-history.service` | `/etc/systemd/system/fischer-deploy-history.service` |

Install or update:

```bash
sudo install -d -m 0755 /opt/fischer-deploy
sudo install -m 0755 fischer-preview.sh /usr/local/sbin/fischer-preview
sudo install -m 0644 webhook-server.ts history-server.ts /opt/fischer-deploy/
sudo install -m 0644 fischer-deploy-webhook.service fischer-deploy-history.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl restart fischer-deploy-webhook fischer-deploy-history
```

The PROD-side preview scripts and the Compose file live in `deploy/prod/`:
`fischer-preview-deploy.sh`, `fischer-preview-remove.sh` and `preview-compose.yml`.

`fischer-preview` posts the preview URL as a single, self-updating comment on the
Gitea PR using `GITEA_TOKEN`/`GITEA_REPO` from `/etc/fischer-deploy.env`. The
comment id is cached in `/var/lib/fischer-deploy/preview-comment-pr-<ID>.id`, so
later force-pushes edit the same comment. The history page links every
`preview-<ID>` entry, shows whether the preview is still live and whether the
Gitea PR is open/merged/closed, and keeps build/coolify details in a collapsible
block. It reads `GITEA_TOKEN`/`GITEA_REPO` from `/etc/fischer-deploy.env` (the
service sets `EnvironmentFile`, with a file-read fallback in the code).
