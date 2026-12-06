# 01 – Projektfundament & Konfiguration

Ziel: Ein reproduzierbares Repository mit klarer Umgebungstrennung, validierter Konfiguration und
dokumentierten Architekturentscheidungen.

## Sub-Level-Tasks

- [x] **1.1 Repository & Toolchain** – Git, `.gitignore`, `.gitattributes` (LF), Bun/TypeScript,
  Test-Runner, EditorConfig. *Commit: `chore: initialise repository with bun/typescript toolchain`*
- [x] **1.2 Roadmaps** – High-Level-Roadmap plus je eine Sub-Roadmap mit Akzeptanzkriterien.
  *Commit: `docs: add high-level and per-task roadmaps`*
- [x] **1.3 Konfigurationsmodell & Umgebungstrennung** – typisierte Config, `.example.env` für DEV/PROD,
  Validierung, Endpoint-Ableitung, Secret-Redaction und Unit-Tests.
  *Commit: `feat(config): add typed environment configuration`*
- [x] **1.4 Architektur & ADRs** – Komponentenübersicht, Vertrauensgrenzen, DEV→PROD-Deploymentpfad,
  Entscheidungen zu Sentry, Kuma außerhalb Coolify und idempotentem Apply.
  *Commit: `docs: record architecture and decisions`*

## Akzeptanzkriterien

- `bun test tests/unit` läuft ohne Docker und ohne Netzwerk.
- Eine fehlende oder ungültige Pflichtvariable nennt Variable und Datei.
- DEV- und PROD-Konfiguration können nicht versehentlich vertauscht werden (explizites `ENVIRONMENT`).
- Keine echten Secrets im Repository; `.example.env` ist vollständig kommentiert.
