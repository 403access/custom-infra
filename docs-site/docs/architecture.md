---
sidebar_position: 2
title: Architektur
---

# Architektur

## Komponenten

```text
┌────────────────────────────── DEV server ──────────────────────────────┐
│  Gitea ──webhook──► Coolify ──build/run──► Anwendungen                 │
│    ▲                   │                       │                       │
│    │                   │                       └──errors──► Sentry     │
│    │                   │                                              │
│  Developer             └── OAuth / Source                             │
│                                                                        │
│  Uptime Kuma ──HTTP checks──► Gitea, Coolify, Sentry, Anwendungen      │
│                                                                        │
│  Platform CLI (Bun) ──SSH──┐                                          │
└────────────────────────────┼──────────────────────────────────────────┘
                             │
┌────────────────────────────▼──────── PROD server ──────────────────────┐
│  Gitea ──webhook──► Coolify ──build/run──► Anwendungen                 │
│  Uptime Kuma ──HTTP checks──► Gitea, Coolify, Sentry, Anwendungen      │
│  Sentry ◄──errors── Anwendungen                                       │
└────────────────────────────────────────────────────────────────────────┘
```

## Vertrauensgrenzen

| Grenze | Regel |
|---|---|
| Internet → Plattform | Nur die öffentlichen Proxy-Endpunkte. Admin-Ports sind per Firewall/VPN/SSH-Tunnel geschützt. |
| DEV → PROD | Ausschließlich SSH mit dediziertem Deploy-User. Kein PROD-Secret auf Laptops. |
| Anwendung → Sentry | Nur der projektbezogene DSN, kein Admin-Token. |
| Orchestrator → Dienste | Getrennte Tokens, minimale Rechte, Rotation dokumentiert. |
| Backups | Enthalten Secrets und werden wie Produktionsdaten behandelt. |

## DEV/PROD-Trennung

DEV und PROD sind vollständige, unabhängige Stacks. Die einzige gerichtete Verbindung ist der
Deployment-Pfad:

```text
Developer → DEV Gitea → DEV Coolify → (deploy) → PROD
                          │
                          └─ SSH → PROD Setup/Compose
```

`deploy/setup.sh` prüft `ENVIRONMENT` und `DEPLOY_ORIGIN`, bevor es irgendetwas verändert. Ein
PROD-only-Host ohne `--remote` bricht ab. Der Remote-Modus verlangt zusätzlich
`PLATFORM_REMOTE_ORIGIN=dev`, das nur der DEV-Aufruf setzt.

## Idempotenz

Der Orchestrator berechnet aus der Konfiguration einen **Desired State**:

```text
Config → Desired State → Plan → Apply → Verify
```

Jede Ressource hat eine stabile Identität (Name/Slug). `apply` erzeugt fehlende Ressourcen,
aktualisiert abweichende und löscht nichts ohne explizites `--prune`. Ein abgebrochener Lauf ist
gefahrlos wiederholbar.

## Persistenz

| Dienst | Host-Pfad / Volume | Inhalt |
|---|---|---|
| Gitea | `/data/gitea` | Repositories, SQLite, LFS, Avatare |
| Coolify | `/data/coolify` | Quellcode, Datenbank, Redis, Proxy-Zertifikate |
| Uptime Kuma | `/data/uptime-kuma` | SQLite, Uploads |
| Sentry | Docker-Volumes `sentry_*` | Postgres, Redis, Kafka, ClickHouse, Attachments |
| Orchestrator | `/data/.platform` | OAuth-Secret, Source-ID, API-Token (Modus `0600`) |

Details: [Backup](operations/backup).

## Architekturentscheidungen

Die ADRs liegen im Repository unter `docs/adr/`:

| ADR | Entscheidung |
|---|---|
| 0001 | Uptime Kuma läuft außerhalb von Coolify. |
| 0002 | Getrennte DEV/PROD-Server; Deployment nur von DEV. |
| 0003 | Deklarativer Desired State statt imperativer Einzelskripte. |
| 0004 | Self-hosted Sentry als offizieller Wrapper-Stack. |
| 0005 | Bun + TypeScript für Projektwerkzeuge und Tests. |
