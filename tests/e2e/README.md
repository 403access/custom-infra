# E2E tests

The E2E suite is opt-in and runs against a **provisioned** platform. It never starts, mutates or
destroys production data.

## Run

On the DEV or PROD server, in the deployed directory:

```bash
E2E=1 E2E_ENV=dev bun run test:e2e
```

Prerequisites:

1. `E2E=1` is set.
2. Docker is available and the stack is running.
3. `config/environments/<env>.env` exists with real credentials.

Without these, every E2E test is skipped with a visible reason — `bun test` on a laptop stays green.

## What is checked

| Check | Why |
|---|---|
| Gitea, Coolify, Kuma, Sentry health | the four services are actually reachable |
| Gitea webhook → Coolify | the push → deploy trigger is wired |
| Coolify `gitea_apps` row | the source exists and survived a restart |
| Sentry organisation/project | errors from applications can be accepted |
| Monitor catalog | the desired-state monitor list is the expected one |

The full end-to-end deployment (push → build → running container) additionally needs a Coolify
application. That is application configuration, not platform setup; create one in Coolify and use
the smoke repository as the source. The webhook and source checks above are the platform-side
preconditions for it.

## Full stack smoke test from zero (optional)

On a disposable host:

```bash
cp config/environments/dev.example.env config/environments/dev.env
# edit the file, then:
sudo bash deploy/setup.sh --env dev
E2E=1 E2E_ENV=dev bun run test:e2e
```

Use a throwaway domain and data directory. Never point this at PROD.
