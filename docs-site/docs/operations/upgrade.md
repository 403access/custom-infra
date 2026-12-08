---
sidebar_position: 2
title: Upgrade & Rollback
description: "Upgrade- und Rollback-Abläufe für TEST-Dienste und das PROD-Portal."
---

# Upgrade & Rollback

## Prinzip

Alle Images sind gepinnt. Ein Neustart zieht keine Überraschungsversion. Updates sind bewusste
Änderungen an der Konfiguration, gefolgt von einem Apply und einer Verifikation.

## Reihenfolge

1. **Netcup-Backup** – vor riskanten Änderungen einen frischen Snapshot beim Administrator
   anfordern. `deploy/ops/upgrade.sh` legt selbst kein Backup mehr an.
2. **intern** aktualisieren und verifizieren.
3. **PROD** nur über die freigegebene Pipeline oder – bei Plattformänderungen – von intern aus
   provisionieren.
4. **Verifikation** auf beiden Umgebungen.

## PROD-App (Fischer Portal)

Ein App-Update ist ein Pull Request nach `main`:

```bash
git push origin develop
# danach in Gitea: Pull Request develop -> main mergen
# auf intern: Receiver-Log
journalctl -u fischer-deploy-webhook -f
# auf PROD: Build-Log
tail -f /var/log/fischer-build-deploy.log
```

`main` ist geschützt; ein direkter `git push origin main` wird abgelehnt.

Erfolg: `build+push complete` und ein `:prod`-Deploy über Coolify. Der Build läuft auf PROD, das
Image geht in die lokale Registry, Coolify erstellt nur den App-Container neu. Die Datenbank wird
nicht angefasst.

Rollback eines fehlerhaften App-Deploys:

```bash
ssh fadmin@159.195.210.155
sudo docker tag fischer-portal-app:previous fischer-portal-app:prod
sudo docker compose -p fischer-portal-prod \
  -f /srv/fischer-portal-prod/docker-compose.yml \
  --env-file /srv/fischer-portal-prod/live.env up -d --no-deps app
```

:::warning Datenbankmigrationen
Der Deploy-Pfad führt **keine** Schema-Migrationen aus. Für Migrationen einen separaten Ablauf
festlegen: Dump, Migration, Verifikation, Rollback. Das ist ein offener Punkt in der
[Roadmap](../status).
:::

## Plattformdienste (intern)

Die Dienste Gitea, Coolify und Uptime Kuma laufen nur auf intern. Ein Upgrade dort erfolgt bewusst
und gepinnt:

### Gitea

```bash
# config/environments/dev.env
GITEA_IMAGE=gitea/gitea:1.24.4
```

```bash
sudo bash deploy/setup.sh --env dev
bun run verify:dev
```

Gitea migriert die SQLite-Datenbank beim Start. Vorher einen Netcup-Snapshot anfordern; ein
Downgrade ist nicht supported.

### Coolify

Coolify aktualisiert sich über seine UI oder den offiziellen Weg. `COOLIFY_AUTOUPDATE=false`
verhindert unbeobachtete Updates. Nach dem Update:

```bash
bun run verify:dev
```

### Uptime Kuma

`KUMA_IMAGE` bleibt auf Major 2. Ein Major-Wechsel würde die Socket-API des Setups brechen.

### Sentry

Sentry ist derzeit deaktiviert. Bei einer späteren Aktivierung:

1. Netcup-Snapshot beim Administrator anfordern.
2. `SENTRY_IMAGE` auf den neuen Release-Tag setzen.
3. `sudo bash deploy/setup.sh --env dev` (führt den offiziellen Installer erneut aus).
4. Release Notes und Migrationen prüfen.

## Rollback

| Dienst | Rollback |
|---|---|
| Gitea | vorheriges Image pinnen, Netcup-Restore durch den Administrator |
| Coolify | vorheriges Image in der UI/Compose, DB über Netcup-Restore |
| Kuma | vorheriges Image pinnen, SQLite über Netcup-Restore |
| Sentry | vorherigen Tag auschecken, `install.sh`, Volumes über Netcup-Restore (nur wenn aktiviert) |
| Anwendung TEST | letztes gutes Image in Coolify neu deployen |
| Anwendung PROD | `fischer-portal-app:previous` als `:prod` taggen und App-Container neu erstellen |

## Nach jedem Upgrade

```bash
bun run verify:dev
curl -fsS -o /dev/null -w '%{http_code}\n' https://service.richard-fischer.de/
E2E=1 E2E_ENV=dev bun run test:e2e
```
