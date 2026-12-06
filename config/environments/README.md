# Environment configuration

Two files define the whole platform:

| File | Lives on | Purpose |
|---|---|---|
| `dev.example.env` | repository | template for the DEV server |
| `prod.example.env` | repository | template for the PROD server |

Real files are **never committed** (`.gitignore` covers `config/environments/*.env` except the
examples). Copy the template and edit it on the server:

```bash
cp config/environments/dev.example.env  config/environments/dev.env
cp config/environments/prod.example.env config/environments/prod.env
chmod 600 config/environments/*.env
```

## Rules

1. `ENVIRONMENT` must match the file and the target server. A mismatch aborts before any change.
2. `DEPLOY_ORIGIN` must always be `dev`. PROD accepts automation only from the DEV server.
3. `SERVER_IP` is the fixed address of the server; all internal URLs are derived from it.
4. `PUBLIC_DOMAIN` is a DNS suffix without scheme or path. Subdomains are derived:
   `gitea.`, `coolify.`, `uptime.`, `sentry.`.
5. Ports must be unique. `80`, `443` and `8080` are reserved for Coolify's proxy.
6. Secrets belong in the file (mode 0600) or in the process environment. They never appear in
   plans, logs or commits.

## What “one command” means

On the DEV server:

```bash
bash deploy/setup.sh --env all
```

The command validates **both** files first, then provisions DEV locally and PROD through SSH.
`--env dev` and `--env prod` remain available for controlled partial runs; `--env prod` is only
accepted on DEV and always targets the configured `PROD_SSH_HOST`.
