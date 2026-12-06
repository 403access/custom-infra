# 02 – Minimaler Plattform-Stack

Ziel: Gitea, Coolify, Uptime Kuma und Sentry laufen mit möglichst wenigen Containern, persistenten Daten
und klaren Ports – lokal auf DEV und remote auf PROD.

## Sub-Level-Tasks

- [x] **2.1 Kern-Stack** – Compose-Dateien und Bootstrap für Gitea, Coolify und Uptime Kuma aus dem
  bestehenden Setup extrahiert und auf das Minimum reduziert.
  *Commit: `feat(stack): add minimal gitea, coolify and uptime kuma stack`*
- [ ] **2.2 Sentry** – kompaktes Self-Hosted-Sentry (Postgres, Redis, Web, Worker, Cron) inkl.
  Bootstrap und Konfiguration.
  *Commit: `feat(sentry): add compact self-hosted sentry stack`*
- [ ] **2.3 Ein-Befehl-Setup DEV** – `deploy/setup.sh --env dev` prüft, startet und konfiguriert DEV.
  *Commit: `feat(deploy): add one-command dev setup`*
- [ ] **2.4 PROD-Deployment von DEV** – Bundle-Sync per SSH, Remote-Start, Guard gegen direkten
  PROD-Aufruf, Abbruch- und Fehlerbehandlung.
  *Commit: `feat(deploy): deploy production exclusively from dev`*

## Akzeptanzkriterien

- Jeder Dienst hat einen Healthcheck und ein persistentes Datenverzeichnis unter `/data`.
- Uptime Kuma läuft außerhalb von Coolify.
- Sentry ist über denselben Reverse-Proxy erreichbar und nutzt keine externen SaaS-Dienste.
- `setup.sh --env prod` auf einem PROD-Server bricht ab, bevor irgendetwas verändert wird.
- Ein abgebrochener Remote-Deploy hinterlässt keine halb konfigurierten Webhooks (Apply ist idempotent).
