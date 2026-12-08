# CLAUDE.md

Project instructions for coding agents working in `custom-infra`.

## What this repository is

This is the platform repository: the intern platform stack (Gitea, Coolify, Uptime Kuma, Sentry,
deploy receiver), the Coolify-backed TEST and PROD services on the PROD host, and the runbooks.
The Fischer Portal application lives in the **Gitea** repository
`Richard-Fischer/fischer-portal`, not here.

- `develop` → TEST: receiver on intern streams the commit to PROD; PROD builds the image, pushes it
  to the local registry `127.0.0.1:5000`, and Coolify deploys `fischer-portal-test-coolify`.
- PR merge to `main` → PROD automatically through the same pipeline with
  `fischer-portal-prod-coolify` and the `:prod` image tag.
- PR previews deploy isolated stacks at `pr-<id>.servicetest…` and are removed when the PR closes.
- A merge in the GitHub repository `403access/custom-infra` only runs CI and publishes the docs.
  It does **not** deploy PROD.

## Deployment contract (do not regress)

- Only the app container is recreated on PROD. The database volume
  `/srv/fischer-portal-prod/live-db`, `/var/lib/bestellportal`, `live.env` and the Compose file
  remain untouched.
- The deploy runs **no schema migration** and creates **no pre-deploy database dump**.
- The automatic `:previous` rollback restores the image only; data written by a bad release stays.
- `/srv/fischer-portal-prod/live-db-init` is only read when initialising an empty database.
- The authoritative runbooks are
  [`docs-site/docs/workflows/push-to-deploy.md`](docs-site/docs/workflows/push-to-deploy.md) and
  [`docs-site/docs/operations/production.md`](docs-site/docs/operations/production.md).

## Documentation changes

Every Mermaid block under `docs-site/docs/` must be registered in
`docs/workflows/manifest.json`. After changing a diagram:

```bash
UPDATE_SNAPSHOTS=1 bun test tests/docs
bun test tests/docs tests/workflows
bun run docs:build
```

Add or update the matching `tests/workflows/*.test.ts` tokens when behaviour changes.

## Repository etiquette

- The working tree may be shared with another agent. Stage **explicit paths**; never use
  `git add -A`, `git add .` or `git commit -a`.
- Do not commit credentials, `*.env` files, keys, generated builds, `node_modules` or `.docusaurus`.
- Keep unrelated local changes out of your commit. Check `git status --short` immediately before
  staging and `git diff --cached --stat` before committing.
- Do not push or deploy unless explicitly asked.
