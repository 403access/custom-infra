---
sidebar_position: 8
title: Architekturentscheidungen
description: "Architekturentscheidungen der Plattform, gespiegelt aus docs/adr."
---

# Architekturentscheidungen (ADRs)

Die ADRs liegen versioniert im Repository unter `docs/adr/` und sind hier gespiegelt, damit die
Dokumentation ohne externe Links vollständig bleibt.

| ADR | Entscheidung | Konsequenz |
|---|---|---|
| [0001](kuma-outside-coolify) | Uptime Kuma außerhalb Coolify | alarmiert auch bei Coolify-Ausfall |
| [0002](separate-dev-prod) | Getrennte DEV/PROD-Server | PROD nur per SSH von DEV |
| [0003](declarative-desired-state) | Deklarativer Desired State | Dry-Run, Idempotenz, Testbarkeit |
| [0004](self-hosted-sentry) | Self-hosted Sentry als Wrapper | funktional vollständig, mehr Container; derzeit deaktiviert |
| [0005](bun-typescript) | Bun + TypeScript für Projektwerkzeuge | schnelle, typisierte Tests ohne Docker |
| [0006](consolidate-test-onto-prod-host) | TEST neben PROD, Plattform nach intern | ein Host weniger; TEST teilt sich den PROD-Host |

## Warum kein GitOps-Operator?

Für vier Dienste auf zwei Servern wäre ein vollständiger GitOps-Operator (Argo CD, Flux) mehr
Beweglichkeit, aber auch mehr Angriffsfläche und Betriebsaufwand. Der Desired-State-Ansatz liefert
die wichtigsten Vorteile (Plan, Idempotenz, Tests) ohne eine weitere Control Plane.

## Warum kein externer Secret-Store?

Der Stack soll ohne SaaS und ohne zusätzliche Infrastruktur laufen. Secrets liegen daher in
Dateien mit Modus `0600` auf den Servern. Die Rotation ist dokumentiert; für größere Teams ist eine
Vault-Anbindung der nächste sinnvolle Schritt.
