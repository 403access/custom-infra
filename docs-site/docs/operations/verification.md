---
sidebar_position: 4
title: Verifikation
---

# Verifikation

## Kommandos

```bash
bun run verify:dev
bun run verify:prod
bun run verify:dev --json
bun run verify:dev --strict     # Warnungen werden zu Fehlern

# Auf dem Server ohne bun im PATH:
sudo bash deploy/ops/verify.sh dev
```

`verify` prüft:

1. Gitea `/api/healthz`
2. Coolify `/api/health`
3. Uptime Kuma `/`
4. Sentry `/_health/`
5. OAuth-App und Webhook in Gitea
6. Coolify-Source-State unter `/data/.platform`
7. Sentry-Projekt (wenn `SENTRY_API_TOKEN` gesetzt ist)

## Ausgabe

```text
OK   gitea        200 12ms http://127.0.0.1:3000/api/healthz
OK   coolify      200 18ms http://127.0.0.1:8000/api/health
OK   uptime-kuma  200 9ms  http://127.0.0.1:3001/
OK   sentry       200 31ms http://127.0.0.1:9000/_health/
```

Exit-Code `0` = alles grün, `1` = mindestens ein Fehler.

## Monitor-Katalog

| Monitor | Erwartung |
|---|---|
| Gitea | 200 auf `/api/healthz` |
| Coolify | 200 auf `/api/health` |
| Coolify realtime | Port 6001 offen |
| Sentry | 200 auf `/_health/` |
| Sentry login | 200 auf `/auth/login/` |

## Wann ausführen?

- nach jedem Setup/Apply,
- nach jedem Upgrade,
- vor und nach einem Incident,
- täglich per Timer (optional).
