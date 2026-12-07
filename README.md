# Gitea · Coolify · Uptime Kuma · Sentry

A deliberately small, reproducible platform for two **separate servers**:

| Environment | Purpose | Who may deploy |
| --- | --- | --- |
| `dev` / TEST | Integration, builds and all deployment automation | Developers |
| `prod` / PROD | Fischer Portal only | **Only** the TEST server |

The stack contains only what is needed:

- **Gitea** – source control, organisations, repositories and webhooks
- **Coolify** – builds and runs applications from Gitea
- **Uptime Kuma** – availability monitoring and alerting (outside Coolify, so it survives a Coolify outage)
- **Sentry (self-hosted)** – error tracking for the applications deployed by Coolify. Optional: set
  `SENTRY_ENABLED=false` on hosts that cannot provide the ~8–16 GiB RAM the stack needs.

The current TEST deployment is documented in
[`docs/setup-report-2026-12-06.md`](docs/setup-report-2026-12-06.md); the productive Fischer Portal
on PROD is documented in [`docs/setup-report-2026-12-07-prod.md`](docs/setup-report-2026-12-07-prod.md)
and [`docs/reports/2026-12-07-prod-status.md`](docs/reports/2026-12-07-prod-status.md).
The live status and open items are also summarised in the Docusaurus site:
[Status & offene Punkte](https://403access.github.io/custom-infra/docs/status).

Everything is derived from the proven setup in `Projects/infra` and reduced to the smallest useful surface.
The TEST/PROD split is the one intentional architectural change: production is never provisioned
from a developer laptop or from production itself. The TEST server owns the deployment pipeline and
connects to PROD over SSH.

## Quick start (on the TEST server)

```bash
git clone https://github.com/403access/custom-infra.git platform && cd platform
cp config/environments/dev.example.env  config/environments/dev.env
cp config/environments/prod.example.env config/environments/prod.env
$EDITOR config/environments/dev.env config/environments/prod.env
bash deploy/setup.sh --env dev
```

`setup.sh --env dev` performs, in order:

1. preflight checks and Docker bootstrap,
2. local TEST stack (Gitea, Coolify, Uptime Kuma; Sentry only if enabled),
3. OAuth app, webhooks, Coolify source and Uptime Kuma monitors,
4. verification of every cross-system path.

The command is idempotent. Re-running it converges the environment instead of duplicating resources.

To enable authenticated SMTP for **Gitea, Uptime Kuma and Coolify only** (no system-wide mail
server), run on the server:

```bash
sudo bash deploy/ops/configure-smtp.sh --env dev --user platform@example.com --host smtp.example.com
```

The password is prompted for. See [`docs-site/docs/operations/email.md`](docs-site/docs/operations/email.md).

> **PROD is deliberately minimal.** Do **not** run `setup.sh --env all` against the current PROD
> host. PROD runs only the Fischer Portal as a Compose stack, not the platform services. Use the
> `main` pipeline for app deploys and see
> [`docs-site/docs/operations/production.md`](docs-site/docs/operations/production.md) for the
> PROD runbook.

## Deployment (Fischer Portal)

The application lives in the Gitea repository `Richard-Fischer/fischer-portal`; this repository
contains the platform and its runbooks.

| Trigger | Target | Mechanism |
| --- | --- | --- |
| Push to `develop` | TEST | Gitea webhook → Coolify build and deploy |
| PR merge to `main` | PROD | Gitea webhook → receiver on TEST → build on TEST → `docker save \| ssh docker load` → app container restart |

A successful merge to `main` is deployed automatically; there is no manual approval step. On
PROD only the app container is recreated. The database volume, `/var/lib/bestellportal`, `live.env`
and the Compose file stay untouched. The deploy runs **no schema migration** and creates **no
pre-deploy database dump**; the automatic `:previous` rollback restores the image, not data.

A merge in this GitHub repository (`403access/custom-infra`) only runs CI and publishes the docs.
The deploy trigger is the Gitea repository, not this one. Details and diagrams:
[Push bis Deploy](docs-site/docs/workflows/push-to-deploy.md) and
[Produktion (PROD)](docs-site/docs/operations/production.md).

## Development

```bash
bun install
bun test              # unit + contract/integration tests
bun run test:e2e      # real Docker stack (opt-in)
bun run typecheck
cd docs-site && bun install && bun run start   # Docusaurus documentation
```

## Documentation

The full documentation lives in [`docs-site/`](docs-site/) and is built with Docusaurus. It is
deployed to GitHub Pages by [`.github/workflows/docs.yml`](.github/workflows/docs.yml):

**https://403access.github.io/custom-infra/**

GitHub Pages is configured with **Settings → Pages → Build and deployment → Source:
GitHub Actions**. The site is built on every push to `main`; broken internal links and anchors fail
the build.

The roadmap and architecture decisions are versioned alongside the code:

- [`docs/roadmap.md`](docs/roadmap.md) – high-level roadmap
- [`docs/roadmap/`](docs/roadmap/) – one sub-roadmap per high-level task
- [`docs-site/docs/workflows/`](docs-site/docs/workflows/) – workflow visualisations with tests

## Repository layout

```
config/            environment configuration (examples committed, real files ignored)
deploy/            bash entrypoints, compose files and server steps
src/               Bun + TypeScript orchestration, clients and desired-state model
tests/             unit, contract/integration, e2e and documentation tests
docs/              roadmap, ADRs, setup reports and production status evidence
docs-site/         Docusaurus site incl. Mermaid workflow diagrams and status page
```
