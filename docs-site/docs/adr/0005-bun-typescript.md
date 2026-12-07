---
sidebar_position: 5
title: "0005 – Bun + TypeScript"
description: "ADR 0005: Bun und TypeScript für Projektwerkzeuge und Tests."
---

# ADR 0005 – Bun + TypeScript für Projektwerkzeuge und Tests

## Status

Akzeptiert.

## Kontext

Das Setup selbst besteht aus Compose-Dateien und Shell-Bootstrap. Alles, was das Projekt als
Software betrifft (Tests, Orchestrierung, Dokumentationsprüfung), profitiert von Typen und einer
schnellen Testumgebung.

## Entscheidung

Projektwerkzeuge, Tests und der Orchestrator werden mit Bun und TypeScript geschrieben. Bash bleibt
nur für das Bootstrapping auf einem nackten Server und für Compose-Aufrufe.

## Konsequenzen

- `bun test` läuft ohne Docker und ohne Netzwerk.
- Typen verhindern falsche Konfigurationspfade früh.
- Server benötigen Bun (wird vom Setup-Skript installiert).
- Keine zusätzliche Node.js-Laufzeit nötig.
