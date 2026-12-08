---
sidebar_position: 4
title: Verifikation
description: "Verifikationskommandos und Monitor-Katalog für TEST und PROD."
---

# Verifikation

## Kommandos

```bash
bun run verify:dev
bun run verify:dev --json
bun run verify:dev --strict     # Warnungen werden zu Fehlern

# Auf dem Server ohne bun im PATH:
sudo bash deploy/ops/verify.sh dev
```

:::note `verify:prod`
`verify:prod` ist nur für eine vollständige Plattform auf PROD gedacht. Der aktuelle PROD-Host
betreibt diese Dienste nicht; dort gelten die Portal-Checks unten. Der Befehl würde lokale
Plattform-Ports erwarten und ist deshalb hier nicht Teil des Runbooks.
:::

`verify` prüft auf intern:

1. Gitea `/api/healthz`
2. Coolify `/api/health`
3. Uptime Kuma `/`
4. Sentry `/_health/` – **nur wenn `SENTRY_ENABLED=true`**
5. OAuth-App und Webhook in Gitea
6. Coolify-Source-State unter `/data/.platform`
7. Sentry-Projekt – nur wenn Token und Aktivierung vorhanden sind

## Ausgabe

```text
OK   gitea        200 12ms http://127.0.0.1:3000/api/healthz
OK   coolify      200 18ms http://127.0.0.1:8000/api/health
OK   uptime-kuma  200 9ms  http://127.0.0.1:3001/
SKIP sentry       disabled by SENTRY_ENABLED=false
```

Exit-Code `0` = alles grün, `1` = mindestens ein Fehler. Ein bewusst deaktivierter Dienst wird
übersprungen, nicht als Fehler gezählt.

## Beide Dauerrbranches prüfen

`develop` und `main` müssen dauerhaft deployt und erreichbar sein:

```bash
./deploy/ops/check-live-deployments.sh
E2E=1 bun test tests/e2e/live-deployments.test.ts
```

Das Skript prüft `servicetest.richard-fischer.de` (develop) und
`service.richard-fischer.de` (main) und schlägt fehl, wenn einer der beiden nicht 200 liefert.

## PROD-Portal prüfen

```bash
# Öffentlich
curl -fsS -o /dev/null -w '%{http_code}\n' https://service.richard-fischer.de/
curl -fsS -o /dev/null -w '%{http_code} %{redirect_url}\n' https://bestellung.richard-fischer.de/

# App und Container
curl -fsS -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8088/
sudo docker ps --filter label=com.docker.compose.project=fischer-portal-prod

# Datenbank
DB=$(sudo docker ps -q --filter label=com.docker.compose.project=fischer-portal-prod \
  --filter label=com.docker.compose.service=db)
sudo docker exec "$DB" sh -c \
  'mariadb -uroot -p"$MARIADB_ROOT_PASSWORD" -N bestellportal -e "SHOW TABLES"' | wc -l
```

Erwartet: 200, 301 auf `/bestellung/`, zwei `healthy`-Container und 78 Tabellen.

## Monitor-Katalog (TEST)

| Monitor | Erwartung | Aktueller Stand |
|---|---|---|
| Gitea | 200 auf `/api/healthz` | ok |
| Coolify | 200 auf `/api/health` | ok |
| Coolify realtime | Port 6001 offen | ok |
| Sentry | 200 auf `/_health/` | nicht vorhanden, Sentry deaktiviert |

Die fünf Monitore (Gitea, Coolify, Coolify realtime, Portal TEST, Portal PROD) sind grün. Details:
[Monitoring & Alarmierung](../workflows/monitoring-alerting).

## Wann ausführen?

- nach jedem Setup/Apply,
- nach jedem Upgrade,
- nach jedem PROD-Deploy,
- vor und nach einem Incident,
- täglich per Timer (optional).
