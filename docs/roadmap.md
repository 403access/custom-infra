# Roadmap – Gitea · Coolify · Uptime Kuma · Sentry

Status: `[ ]` offen · `[~]` in Arbeit · `[x]` erledigt. Jede Sub-Level-Task wird mit genau einem Commit
abgeschlossen. Die Detail-Roadmaps liegen unter [`docs/roadmap/`](roadmap/).

## High-Level-Tasks

| # | High-Level-Task | Ziel | Sub-Roadmap | Status |
|---|---|---|---|---|
| 1 | Projektfundament & Konfiguration | Repo, Toolchain, Umgebungsmodell, Architekturentscheidungen | [01-foundation.md](roadmap/01-foundation.md) | [x] |
| 2 | Minimaler Plattform-Stack | Gitea, Coolify, Uptime Kuma und Sentry reproduzierbar installieren | [02-platform-stack.md](roadmap/02-platform-stack.md) | [x] |
| 3 | Integrationen & Orchestrierung | OAuth, Webhooks, Monitors, Sentry-Projekte idempotent verdrahten | [03-integrations.md](roadmap/03-integrations.md) | [x] |
| 4 | Teststrategie | Unit-, Contract-, E2E- und Workflow-Tests | [04-testing.md](roadmap/04-testing.md) | [x] |
| 5 | Dokumentation & Visualisierungen | Docusaurus-Doku inkl. getesteter Workflow-Diagramme | [05-documentation.md](roadmap/05-documentation.md) | [x] |
| 6 | Betrieb & Härtung | Upgrade, Rollback, Security und Verifikation (Backups über Netcup) | [06-operations.md](roadmap/06-operations.md) | [x] |
| 7 | Offene Punkte nach TEST/PROD | DNS/TLS, PROD-Tests, Mail-Alert, Security, 2FA | [07-open-items.md](roadmap/07-open-items.md) | [~] |

## Offene Punkte (Test → PROD)

Die detaillierte Checkliste steht in [07-open-items.md](roadmap/07-open-items.md). Kurzfassung:

Erledigt am 07.12.2026: Wildcard-DNS `*.servicetest…` und TLS für `gitea.`, `coolify.` und
`uptime.` (Zertifikat bis 2027-03-07). Am 08.12.2026 wurden die Backups an den
Netcup-Administrator übergeben.

1. Portal-Login und echte Rechnungserzeugung mit realen Daten auf PROD testen.
2. Backups sind geklärt: Der Netcup-Administrator sichert beide Server auf Provider-Ebene; das
   Projekt betreibt keine eigenen Backup-Skripte oder Timer mehr. Den Restore-Weg einmal proben.
3. Uptime-Kuma-Mail-Alert einrichten (SMTP-Auth ergänzen) und Testalarm senden. Die Monitore sind
   repariert und 5/5 grün; TEST überwacht auch das Portal PROD.
4. Security-Check-Warnungen beheben: öffentliche Admin-Ports `2222/3000/3001/8000` sowie
   `6001/6002/8088/8099` einschränken oder bewusst dokumentieren.
5. PROD-Reboot und DB-Migrationsprozess testen.
6. PR-Vorschauen entscheiden bzw. eine separate, zustandslose Preview-App planen.
7. 2FA in Coolify/Gitea aktivieren, Secrets im Passwortmanager ablegen und Rollback-Fenster
   terminieren.

## Leitplanken

1. **DEV und PROD sind getrennte Server.** PROD wird ausschließlich von DEV aus provisioniert und
   deployt. Ein direkter Aufruf auf PROD bricht mit einer klaren Fehlermeldung ab.
2. **Ein Befehl pro Umgebung, ein Befehl für beide.** `deploy/setup.sh --env dev|prod|all` ist
   idempotent und konvergiert den gewünschten Zustand.
3. **Keine Secrets im Repository.** Beispiele sind vollständig, echte Werte liegen nur auf den Servern
   bzw. im Secret-Store.
4. **Alles, was das Projekt selbst betrifft, ist Bun + TypeScript.** Bash bleibt nur dort, wo es
   Bootstrap auf einem nackten Server ist.
5. **Jeder Workflow in der Doku hat einen Test.** Mermaid-Diagramme werden strukturell validiert und
   gegen ein Manifest geprüft.
