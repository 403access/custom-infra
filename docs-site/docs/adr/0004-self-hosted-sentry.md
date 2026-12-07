---
sidebar_position: 4
title: "0004 – Self-hosted Sentry"
description: "ADR 0004: Self-hosted Sentry als offizieller Wrapper-Stack."
---

# ADR 0004 – Self-hosted Sentry als offizieller Wrapper-Stack

## Status

Akzeptiert, auf dem aktuellen TEST-Host **deaktiviert**.

## Kontext

Sentry SaaS ist aus Datenschutz- und Netzwerkgründen nicht gewünscht. Ein echtes Sentry benötigt
für die Event-Ingestion Kafka, ClickHouse, Relay und Snuba. Ein „minimaler“ Eigenbau nur mit
Postgres und Redis wäre kein funktionsfähiges Sentry.

## Entscheidung

Der offizielle `getsentry/self-hosted`-Stack wird als **ein** Plattform-Bestandteil behandelt und
über einen Wrapper installiert. Version und Datenverzeichnisse werden gepinnt. Die interne
Komplexität bleibt hinter einem einzigen Setup-Schritt verborgen; die Plattform selbst besteht
weiterhin nur aus Gitea, Coolify, Uptime Kuma und Sentry.

## Konsequenzen

- Sentry ist funktional vollständig (Events, Issues, Releases, Alerts).
- Deutlich mehr Container als die übrigen Dienste; das ist die einzige Ausnahme vom Minimalprinzip.
- Updates erfolgen bewusst über einen gepinnten Git-Tag und `install.sh`.
- Die Sentry-Daten liegen in benannten Docker-Volumes und sind im Netcup-Provider-Backup enthalten.
- Auf dem TEST-Host mit 3.8 GiB RAM ist Sentry mit `SENTRY_ENABLED=false` abgeschaltet. Die
  Anwendungen senden derzeit keine Errors an Sentry.
