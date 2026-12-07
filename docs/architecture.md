# Architektur

## Komponenten

```mermaid
flowchart LR
  subgraph DEV["DEV / TEST server (deployment origin)"]
    DG[Gitea DEV]
    DC[Coolify DEV]
    DK[Uptime Kuma DEV]
    DS[Sentry DEV]
    DP[Platform CLI<br/>Bun + TypeScript]
    DR[Deploy-Receiver<br/>:8099]
  end
  subgraph PROD["PROD server"]
    PN[Host-nginx<br/>80/443]
    PA[Portal-Compose<br/>App + MariaDB]
  end
  Dev[Developer] -->|git push| DG
  DG -->|webhook develop| DC
  DG -->|webhook main| DR
  DP -->|SSH + compose| PROD
  DP -->|OAuth / webhook / monitors| DC
  DK -.->|HTTP checks| DG
  DK -.->|HTTP checks| DC
  DK -.->|HTTP checks| DS
  DC -->|deploy| AppsDEV[Applications DEV]
  DR -->|build + SSH transfer| PA
  PN -->|proxy| PA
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

### PROD seit 07.12.2026

PROD betreibt nur das Portal, nicht die Plattform. Der Host-nginx bleibt der Edge-Proxy und leitet
`service.richard-fischer.de` an `127.0.0.1:8088` weiter; dahinter laufen die Container
`fischer-portal-prod-app-1` und `fischer-portal-prod-db-1` (MariaDB). Gitea, Coolify, Uptime Kuma
und Sentry existieren auf PROD nicht.

Der Produktionspfad ist:

```
git push main → Gitea (TEST) → Push-Webhook :8099 → Deploy-Receiver (TEST)
              → Build auf TEST → docker save | ssh docker load → PROD
              → docker compose up -d --no-deps app → curl 127.0.0.1:8088
```

Details und Rollback: [Produktion (PROD)](../docs-site/docs/operations/production.md).

## Datenfluss einer Bereitstellung

1. `git push` auf Gitea (DEV).
2. Gitea-Webhook ruft Coolify auf (`/webhooks/source/gitea/events`).
3. Coolify klont über `http://gitea:3000` und baut das Image.
4. Coolify startet den Container und registriert die Route.
5. Uptime Kuma prüft den Health-Endpunkt.
6. Anwendungen senden Fehler an Sentry.

Für PROD gilt derselbe Auslöser, aber ein eigener Pfad:

1. `git push` auf `main` in Gitea (TEST).
2. Der Repo-Hook ruft den Deploy-Receiver auf TEST (`:8099`, HMAC-signiert).
3. Der Receiver startet `fischer-prod-deploy`; das Skript baut das Image auf TEST und überträgt es
   per `docker save | ssh docker load` nach PROD.
4. PROD taggt das Image als `fischer-portal-app:prod` und startet nur den App-Container neu.
5. Das Skript prüft `http://127.0.0.1:8088/` und rollt bei einem Fehler auf
   `fischer-portal-app:previous` zurück.

Die Datenbank wird bei einem App-Deploy nie angefasst. Siehe
[Produktion (PROD)](../docs-site/docs/operations/production.md).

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

Auf PROD liegen die persistenten Daten getrennt vom Plattform-Backup:

| Pfad | Inhalt |
|---|---|
| `/var/lib/bestellportal` | Dokumente, Bilder, Rechnungen, Sessions, Status |
| `/srv/fischer-portal-prod/live-db` | MariaDB-Datenverzeichnis des Compose-Stacks |
| `/var/backups/mariadb` | tägliche DB- und Dateisicherungen |
| `/root/fischer-pre-prod-infra-20261207-005211` | Pre-Cutover-Backup (DB, Host-Config, Checksummen) |
