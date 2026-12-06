# Gitea · Coolify · Uptime Kuma · Sentry

A deliberately small, reproducible platform for two **separate servers**:

| Environment | Purpose | Who may deploy |
| --- | --- | --- |
| `dev` | Integration, previews and all deployment automation | Developers |
| `prod` | Production workloads | **Only** the DEV server |

The stack contains only what is needed:

- **Gitea** – source control, organisations, repositories and webhooks
- **Coolify** – builds and runs applications from Gitea
- **Uptime Kuma** – availability monitoring and alerting (outside Coolify, so it survives a Coolify outage)
- **Sentry (self-hosted)** – error tracking for the applications deployed by Coolify. Optional: set
  `SENTRY_ENABLED=false` on hosts that cannot provide the ~8–16 GiB RAM the stack needs.

The current TEST deployment is documented in
[`docs/setup-report-2026-12-06.md`](docs/setup-report-2026-12-06.md).

Everything is derived from the proven setup in `Projects/infra` and reduced to the smallest useful surface.
The DEV/PROD split is the one intentional architectural change: production is never provisioned from a
developer laptop or from production itself. The DEV server owns the deployment pipeline and connects to
PROD over SSH.

## Quick start (on the DEV server)

```bash
git clone <this repository> platform && cd platform
cp config/environments/dev.example.env  config/environments/dev.env
cp config/environments/prod.example.env config/environments/prod.env
$EDITOR config/environments/dev.env config/environments/prod.env
bash deploy/setup.sh --env all
```

`setup.sh --env all` performs, in order:

1. preflight checks for both targets,
2. local DEV stack (Gitea, Coolify, Uptime Kuma, Sentry),
3. copy the deployment bundle to PROD over SSH and start the PROD stack there,
4. OAuth app, webhooks, Coolify source, Uptime Kuma monitors, Sentry project/DSN,
5. verification of every cross-system path.

The command is idempotent. Re-running it converges both environments instead of duplicating resources.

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

Enable it once in the repository: **Settings → Pages → Build and deployment → Source:
GitHub Actions**.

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
docs/              roadmap and architecture decision records
docs-site/         Docusaurus site incl. Mermaid workflow diagrams
```
