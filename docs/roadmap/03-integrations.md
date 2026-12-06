# 03 – Integrationen & Orchestrierung

Ziel: Alle Systeme werden über eine deklarative Desired-State-Beschreibung verbunden. Wiederholtes
Ausführen erzeugt keine Duplikate.

## Sub-Level-Tasks

- [x] **3.1 Clients & Desired State** – HTTP-/Command-Adapter für Gitea, Coolify, Uptime Kuma und
  Sentry; Plan-/Apply-Modell.
  *Commit: `feat(integrations): add clients and desired-state model`*
- [x] **3.2 Gitea ↔ Coolify** – OAuth-App, Coolify-Gitea-Source und Webhook mit dem richtigen Secret.
  *Commit: `feat(integrations): connect gitea and coolify`*
- [x] **3.3 Uptime Kuma** – Admin, Benachrichtigung und Monitors für Gitea, Coolify, Sentry und die
  öffentlichen Endpunkte.
  *Commit: `feat(integrations): configure uptime kuma monitors`*
- [ ] **3.4 Sentry & idempotenter Apply** – Organisation, Projekt, DSN und Alarmregel; Apply-Plan mit
  Dry-Run und Redaction.
  *Commit: `feat(integrations): provision sentry and apply desired state`*

## Akzeptanzkriterien

- Der Plan ist ohne Seiteneffekte als Dry-Run ausgabefähig.
- Secrets erscheinen nie in Logs oder Plänen.
- Ein zweiter Apply-Lauf meldet „no changes“.
- Fehlt eine Voraussetzung, nennt der Fehler System, Resource und nächsten Schritt.
