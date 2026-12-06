---
sidebar_position: 5
title: Testing
---

# Testing

## Testpyramide

| Ebene | Ort | Braucht Docker? | Zweck |
|---|---|---|---|
| Unit | `tests/unit` | nein | Config, URLs, Plan, Redaction, Clients, Parser |
| Contract | `tests/integration` | nein | echte Clients gegen Fake-APIs, Idempotenz |
| E2E | `tests/e2e` | ja | laufende Plattform, Health und Integrationen |
| Doku | `tests/docs` | nein | Mermaid-Validierung, Manifest, Snapshots |
| Workflow | `tests/workflows` | nein | jeder dokumentierte Ablauf hat einen Test |

## Befehle

```bash
bun test                 # Unit + Contract + Doku + Workflow (ohne Docker)
bun run test:unit
bun run test:integration
bun run test:docs
bun run typecheck
```

## E2E

```bash
E2E=1 E2E_ENV=dev bun run test:e2e
```

Ohne `E2E=1`, ohne Docker oder ohne Konfigurationsdatei werden die Tests **sichtbar übersprungen**,
nicht rot. Details: `tests/e2e/README.md`.

## Workflow-Diagramme

Jedes Mermaid-Diagramm in der Doku ist im Manifest `docs/workflows/manifest.json` registriert:

```json
{
  "id": "push-to-deploy",
  "title": "Push bis Deploy",
  "file": "docs-site/docs/workflows/push-to-deploy.md",
  "diagram": 0,
  "description": "…",
  "test": "tests/workflows/push-to-deploy.test.ts"
}
```

Der Test:

1. prüft, dass jede Datei und jedes Diagramm existiert,
2. validiert die Mermaid-Struktur (Typ, Pfeile, Teilnehmer, Tabs),
3. vergleicht einen normalisierten Snapshot,
4. stellt sicher, dass jeder Workflow einen eigenen Test hat.

Snapshot aktualisieren:

```bash
UPDATE_SNAPSHOTS=1 bun test tests/docs
```

## CI

`.github/workflows/ci.yml` führt Typecheck, alle Tests, die Config-Validierung und den
Docusaurus-Build aus. Die CI braucht weder Docker noch Secrets.
