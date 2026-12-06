---
sidebar_position: 2
title: Upgrade & Rollback
---

# Upgrade & Rollback

## Prinzip

Alle Images sind gepinnt. Ein Neustart zieht keine Überraschungsversion. Updates sind bewusste
Änderungen an der Konfiguration, gefolgt von einem Apply und einer Verifikation.

## Reihenfolge

1. **Backup** – immer zuerst.
2. **DEV** aktualisieren und verifizieren.
3. **PROD** über `setup.sh --env prod` von DEV aus aktualisieren.
4. **Verifikation** auf beiden Umgebungen.

## Gitea

```bash
# config/environments/dev.env
GITEA_IMAGE=gitea/gitea:1.24.4
```

```bash
sudo bash deploy/setup.sh --env dev
bun run verify:dev
```

Gitea migriert die SQLite-Datenbank beim Start. Vorher Backup; ein Downgrade ist nicht supported.

## Coolify

Coolify aktualisiert sich über seine UI oder den offiziellen Weg. `COOLIFY_AUTOUPDATE=false`
verhindert unbeobachtete Updates. Nach dem Update:

```bash
bun run verify:dev
```

## Uptime Kuma

`KUMA_IMAGE` bleibt auf Major 2. Ein Major-Wechsel würde die Socket-API des Setups brechen.

## Sentry

1. Backup.
2. `SENTRY_IMAGE` auf den neuen Release-Tag setzen.
3. `sudo bash deploy/setup.sh --env dev` (führt den offiziellen Installer erneut aus).
4. Release Notes und Migrationen prüfen.

## Rollback

| Dienst | Rollback |
|---|---|
| Gitea | vorheriges Image pinnen, Backup zurückspielen |
| Coolify | vorheriges Image in der UI/Compose, DB-Dump einspielen |
| Kuma | vorheriges Image pinnen, SQLite aus Backup |
| Sentry | vorherigen Tag auschecken, `install.sh`, Volumes aus Backup |
| Anwendung | letztes gutes Image in Coolify neu deployen |

## Nach jedem Upgrade

```bash
bun run verify:dev
bun run verify:prod
E2E=1 E2E_ENV=dev bun run test:e2e
```
