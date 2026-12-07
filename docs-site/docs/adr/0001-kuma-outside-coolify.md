---
sidebar_position: 1
title: "0001 – Uptime Kuma außerhalb von Coolify"
description: "ADR 0001: Uptime Kuma läuft außerhalb von Coolify."
---

# ADR 0001 – Uptime Kuma außerhalb von Coolify

## Status

Akzeptiert.

## Kontext

Coolify kann Anwendungen und Container überwachen. Fällt Coolify jedoch aus, verstummen auch die
Alarme – genau dann werden sie gebraucht.

## Entscheidung

Uptime Kuma läuft als eigener Compose-Stack außerhalb von Coolify und wird direkt vom Host
verwaltet.

## Konsequenzen

- Kuma alarmiert auch bei einem vollständigen Coolify-Ausfall.
- Kuma benötigt eigene Updates; Backups laufen über den Netcup-Administrator.
- Monitors werden deklarativ über den Orchestrator gepflegt.
