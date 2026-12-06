# 04 – Teststrategie

Ziel: Sicherheit für Konfiguration, Integrationen, Workflows und die Dokumentation – ohne dass
alltägliche Tests Docker oder ein Netzwerk benötigen.

## Sub-Level-Tasks

- [x] **4.1 Unit-Tests** – Config, URL-Ableitung, Desired State, Redaction, HTTP-Client, Command
  Runner, State-Store und Compose-Rendering.
  *Commit: `test: add unit tests for config and desired state`*
- [ ] **4.2 Contract-/Integrationstests** – Fake-Server für Gitea, Coolify, Sentry und Kuma; Apply
  gegen die Fakes inkl. Idempotenz.
  *Commit: `test: add contract tests against fake platform APIs`*
- [ ] **4.3 E2E-Harness** – opt-in Docker-Compose-Stack, Healthchecks und durchgängiger
  Push→Webhook→Deploy→Monitor→Sentry-Pfad.
  *Commit: `test(e2e): add opt-in docker e2e harness`*
- [ ] **4.4 Workflow- & Doku-Tests + CI** – Mermaid-Validierung, Manifest-Abgleich, Snapshots und
  GitHub-Actions-Workflow.
  *Commit: `test(docs): validate workflow diagrams and add ci`*

## Akzeptanzkriterien

- `bun test` ist grün ohne Docker und ohne Internet.
- `E2E=1 bun run test:e2e` startet den Harness nur, wenn Docker verfügbar ist, und überspringt sonst
  klar sichtbar.
- Jedes Workflow-Diagramm ist im Manifest registriert und hat einen Test.
- CI führt Typecheck, Unit-, Contract- und Doku-Tests aus.
