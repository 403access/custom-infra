---
sidebar_position: 1
title: Überblick
---

# Platform

Diese Dokumentation beschreibt die minimale Plattform aus **Gitea**, **Coolify**, **Uptime Kuma**
und **self-hosted Sentry** auf zwei getrennten Servern.

- **DEV** ist die Integrations- und Deployment-Umgebung. Alle Automatisierung startet hier.
- **PROD** ist die Produktionsumgebung. Sie wird ausschließlich von DEV aus provisioniert.

## Ein Befehl

```bash
sudo bash deploy/setup.sh --env all
```

Der Befehl validiert beide Konfigurationen, startet DEV, deployt PROD über SSH und verkabelt
OAuth, Webhooks, Monitors und Sentry-Projekte.

## Wo anfangen?

| Ich möchte … | Seite |
|---|---|
| installieren | [Installation](installation) |
| verstehen, wie es zusammenhängt | [Architektur](architecture) |
| die Umgebung konfigurieren | [Konfiguration](configuration) |
| einen Ablauf sehen | [Workflows](workflows/) |
| etwas reparieren | [Troubleshooting](operations/troubleshooting) |
