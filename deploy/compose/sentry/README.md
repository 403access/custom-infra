# Self-hosted Sentry

Sentry is the only platform component whose internal architecture is not minimal: real Sentry
needs Kafka, ClickHouse, Relay, Snuba, Postgres and Redis. We therefore wrap the official
[`getsentry/self-hosted`](https://github.com/getsentry/self-hosted) stack and pin a release tag.

## What the setup step does

1. clones the official repository at the tag derived from `SENTRY_IMAGE` into
   `${SENTRY_HOME:-/opt/sentry-self-hosted}`;
2. writes deterministic overrides into its `.env` (bind address, secret key, Postgres password,
   system URL, single-organisation mode);
3. runs the official `install.sh --no-user-prompt`;
4. starts the stack and waits for `/_health/`;
5. creates the initial superuser.

The integration step creates the organisation, project, DSN and alert rule through Sentry's API.

## Ports and exposure

`SENTRY_BIND` defaults to `0.0.0.0:${SENTRY_PORT}`. Put a reverse proxy / company WAF in front of
it and restrict the port in the firewall; the admin UI must never be exposed without TLS. If you
prefer a private-only setup, set `SENTRY_BIND=127.0.0.1:${SENTRY_PORT}` and reach it through SSH.

## Data

Sentry keeps its state in named Docker volumes prefixed with the compose project name (`sentry_`).
They are included in the Netcup provider backup; the administrator restores them together with the
host.

## Upgrade

Change `SENTRY_IMAGE` to the new tag, re-run `setup.sh`, then run the official
`install.sh` again. Ask the administrator for a fresh Netcup snapshot first and read Sentry's
release notes.
