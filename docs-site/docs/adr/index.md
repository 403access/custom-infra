---
sidebar_position: 7
title: Architekturentscheidungen
---

# Architekturentscheidungen (ADRs)

Die ADRs liegen im Repository unter `docs/adr/`. Sie werden hier bewusst als Tabelle gespiegelt,
damit die Doku ohne externe Links vollständig bleibt.

| ADR | Entscheidung | Konsequenz |
|---|---|---|
| 0001 | Uptime Kuma außerhalb Coolify | alarmiert auch bei Coolify-Ausfall |
| 0002 | Getrennte DEV/PROD-Server | PROD nur per SSH von DEV |
| 0003 | Deklarativer Desired State | Dry-Run, Idempotenz, Testbarkeit |
| 0004 | Self-hosted Sentry als Wrapper | funktional vollständig, mehr Container |
| 0005 | Bun + TypeScript für Projektwerkzeuge | schnelle, typisierte Tests ohne Docker |

## Warum kein GitOps-Operator?

Für vier Dienste auf zwei Servern wäre ein vollständiger GitOps-Operator (Argo CD, Flux) mehr
Beweglichkeit, aber auch mehr Angriffsfläche und Betriebsaufwand. Der Desired-State-Ansatz liefert
die wichtigsten Vorteile (Plan, Idempotenz, Tests) ohne eine weitere Control Plane.

## Warum kein externer Secret-Store?

Der Stack soll ohne SaaS und ohne zusätzliche Infrastruktur laufen. Secrets liegen daher in
Dateien mit Modus `0600` auf den Servern. Die Rotation ist dokumentiert; für größere Teams ist ein
Vault-Anbindung der nächste sinnvolle Schritt.
