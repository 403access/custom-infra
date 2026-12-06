# Architektur

## Komponenten

```mermaid
flowchart LR
  subgraph DEV["DEV server (deployment origin)"]
    DG[Gitea DEV]
    DC[Coolify DEV]
    DK[Uptime Kuma DEV]
    DS[Sentry DEV]
    DP[Platform CLI<br/>Bun + TypeScript]
  end
  subgraph PROD["PROD server"]
    PG[Gitea PROD]
    PC[Coolify PROD]
    PK[Uptime Kuma PROD]
    PS[Sentry PROD]
  end
  Dev[Developer] -->|git push| DG
  DG -->|webhook| DC
  DP -->|SSH + compose| PROD
  DP -->|OAuth / webhook / monitors| DC
  DP -->|OAuth / webhook / monitors| PC
  DK -.->|HTTP checks| DG
  DK -.->|HTTP checks| DC
  DK -.->|HTTP checks| DS
  PK -.->|HTTP checks| PG
  PK -.->|HTTP checks| PC
  PK -.->|HTTP checks| PS
  DC -->|deploy| AppsDEV[Applications DEV]
  PC -->|deploy| AppsPROD[Applications PROD]
  AppsDEV -.->|errors| DS
  AppsPROD -.->|errors| PS
```

## Vertrauensgrenzen

| Grenze | Regel |
|---|---|
| Internet → Plattform | Nur die öffentlichen Reverse-Proxy-Endpunkte. Admin-Ports (Gitea SSH, Kuma, Sentry, Coolify, Docker) sind firewallgesperrt oder nur per VPN/SSH erreichbar. |
| DEV → PROD | Ausschließlich SSH mit dediziertem Deploy-User. Kein PROD-Secret liegt auf Entwickler-Laptops. |
| Anwendung → Sentry | Schreibzugriff nur über den projektbezogenen DSN. Kein Admin-Token in Anwendungen. |
| Orchestrator → Dienste | Getrennte Tokens pro System, minimale Rechte, Rotation dokumentiert. |
| Backups | Enthalten alle Secrets der Dienste und werden wie Produktionsdaten behandelt. |

## DEV/PROD-Trennung

DEV und PROD sind vollständige, unabhängige Stacks. Es gibt keine geteilte Datenbank und kein
gemeinsames Docker-Netzwerk. Die einzige gerichtete Verbindung ist der Deployment-Pfad:

```
Developer → DEV Git → DEV Coolify → (deploy) → PROD
                         │
                         └─ SSH → PROD Setup/Compose
```

PROD wird **niemals** von einem Laptop oder von PROD selbst provisioniert. `deploy/setup.sh`
prüft `ENVIRONMENT` und `DEPLOY_ORIGIN`, bevor es irgendetwas verändert. Der Produktions-Runner
läuft auf DEV.

## Datenfluss einer Bereitstellung

1. `git push` auf Gitea (DEV).
2. Gitea-Webhook ruft Coolify auf (`/webhooks/source/gitea/events`).
3. Coolify klont über `http://gitea:3000` und baut das Image.
4. Coolify startet den Container und registriert die Route.
5. Uptime Kuma prüft den Health-Endpunkt.
6. Anwendungen senden Fehler an Sentry.

## Idempotenz

Der Orchestrator berechnet aus der Konfiguration einen **Desired State** und vergleicht ihn mit dem
beobachteten Zustand. Jede Ressource hat eine stabile Identität (Name/Slug). `apply` erzeugt nur
fehlende Ressourcen, aktualisiert abweichende und löscht nichts ohne explizites `--prune`.
Dadurch ist ein abgebrochener Lauf gefahrlos wiederholbar.

## Persistenz

| Dienst | Host-Pfad | Inhalt |
|---|---|---|
| Gitea | `/data/gitea` | Repositories, SQLite, LFS, Avatare |
| Coolify | `/data/coolify` | Quellcode, Datenbank, Redis, Proxy-Zertifikate |
| Uptime Kuma | `/data/uptime-kuma` | SQLite, Uploads |
| Sentry | `/data/sentry` | Postgres, Redis, Attachments |

`/data` ist das einzige Backup-Ziel. Details: [Betrieb](../docs-site/docs/operations/backup.md).
