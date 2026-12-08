---
sidebar_position: 2
title: "0002 – Getrennte DEV/PROD-Server"
description: "ADR 0002: Getrennte DEV- und PROD-Server, Deployment nur von DEV."
---

# ADR 0002 – Getrennte DEV- und PROD-Server, Deployment nur von DEV

## Status

Akzeptiert.

> Teilweise abgelöst durch [ADR 0006](consolidate-test-onto-prod-host): TEST und PROD
> bleiben getrennt, aber das Testsystem liegt künftig auf dem PROD-Host und die Plattform auf
> `intern`.

## Kontext

Die bestehende Installation nutzt einen Server. Gefordert ist eine echte Trennung, damit
Integrationstests und fehlerhafte Deployments die Produktion nicht beeinflussen. Gleichzeitig soll
die Einrichtung beider Umgebungen mit einem Befehl möglich sein.

## Entscheidung

DEV und PROD sind separate Server mit eigenen Konfigurationsdateien und eigenem Datenbestand.
Der Deployment-Orchestrator läuft ausschließlich auf DEV und erreicht PROD über SSH. PROD lehnt
jeden direkten Setup-Aufruf ab (`DEPLOY_ORIGIN=dev`).

## Konsequenzen

- Klare Vertrauensgrenze und reproduzierbare Produktion.
- DEV benötigt SSH-Zugriff auf PROD und einen dedizierten Deploy-User.
- Der Ein-Befehl-Aufruf (`--env all`) orchestriert beide Umgebungen von DEV aus.
- PROD-Konfiguration und -Secrets werden beim Deployment auf den PROD-Server übertragen, nicht
  umgekehrt.

## Aktueller Stand

PROD betreibt seit dem 07.12.2026 nur noch das Fischer Portal als Docker-Compose-Stack. Die
Plattformdienste Gitea, Coolify, Uptime Kuma und Sentry laufen ausschließlich auf TEST. Der
App-Deploy erfolgt über die `main`-Pipeline; die Provisionierung bleibt auf TEST beschränkt.
