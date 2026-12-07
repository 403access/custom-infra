---
sidebar_position: 3
title: "0003 – Deklarativer Desired State"
description: "ADR 0003: Deklarativer Desired State statt imperativer Einzelskripte."
---

# ADR 0003 – Deklarativer Desired State statt imperativer Einzelskripte

## Status

Akzeptiert.

## Kontext

Das Vorgänger-Setup besteht aus vielen idempotenten Bash-Schritten. Das funktioniert, ist aber
schwer testbar und Integrationsfehler zeigen sich erst spät.

## Entscheidung

Die Orchestrierung wird als Bun/TypeScript-Anwendung umgesetzt:
`Config → Desired State → Plan → Apply`. Die Bash-Ebene bleibt auf Bootstrap (Docker, Compose,
SSH) beschränkt. Jede Ressource hat eine stabile Identität.

## Konsequenzen

- Dry-Run und Tests ohne echte Server möglich.
- Idempotenz ist Teil des Modells, nicht jeder einzelnen Ressource.
- Mehr Code als reine Shell, dafür testbar und typisiert.
- Bestehende Compose-Dateien und Betriebswissen werden wiederverwendet.
