# 05 – Dokumentation & Visualisierungen

Ziel: Eine Docusaurus-Dokumentation, die Installation, Betrieb und die wichtigsten Workflows erklärt –
mit getesteten Mermaid-Diagrammen.

## Sub-Level-Tasks

- [ ] **5.1 Docusaurus-Gerüst** – Konfiguration, Sidebar, Mermaid-Plugin, Suche, Dark Mode.
  *Commit: `docs(site): scaffold docusaurus with mermaid`*
- [ ] **5.2 Kerndokumentation** – Überblick, Architektur, Installation, Konfiguration, Testing.
  *Commit: `docs(site): add core platform documentation`*
- [ ] **5.3 Workflow-Visualisierungen** – acht gängige Workflows als Diagramm + Erklärung + Test.
  *Commit: `docs(site): add tested workflow visualisations`*
- [ ] **5.4 Runbooks & Troubleshooting** – Betrieb, Incident Response, Backup/Restore, FAQ.
  *Commit: `docs(site): add runbooks and troubleshooting`*

## Akzeptanzkriterien

- `bun run docs:build` erzeugt statische Seiten ohne toten Link.
- Jedes Diagramm hat Titel, Legende und einen erklärenden Text.
- Die Diagramme sind dieselben, die in Tests validiert werden (Single Source of Truth).
- Neue Workflows können über Manifest + Test in wenigen Schritten ergänzt werden.
