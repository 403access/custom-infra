---
sidebar_position: 7
title: Onboarding & Zugriff
description: "Zugänge und Onboarding für Gitea, Coolify, TEST und PROD."
---

# Onboarding & Zugriff

Neue Entwickler sollen schnell arbeitsfähig sein, ohne zu viele Rechte zu erhalten. Der Zugriff
auf TEST und PROD ist getrennt; PROD-Deploys laufen über die Pipeline, nicht über lokale
Zugangsdaten.

## Trigger

Ein neues Teammitglied benötigt Zugriff auf Quellcode, TEST-Deployments und optional Sentry.

## Ablauf

```mermaid
flowchart TD
  New[Developer] --> Request[Request access]
  Request --> Gitea[Gitea account and org]
  Request --> Coolify[Coolify team]
  Request --> Sentry[Sentry team, optional]
  Gitea --> SSH[SSH key]
  SSH --> Repo[Clone repository]
  Repo --> Docs[Read platform docs]
  Docs --> FirstTask[First task]
```

1. Zugriff über den dokumentierten Kanal beantragen.
2. Gitea-Konto anlegen und der Organisation `platform-admin` zuweisen.
3. Coolify-Team zuweisen (least privilege). Sentry nur, wenn aktiviert.
4. SSH-Key in Gitea hinterlegen; Repository klonen.
5. Diese Doku lesen, insbesondere [Push bis Deploy](push-to-deploy) und
   [Security](../operations/security).

## Zugänge

| System | TEST | PROD |
|---|---|---|
| SSH | `fadmin@62.83.133.82` | `fadmin@159.195.210.155` |
| Gitea | `https://gitea.servicetest.richard-fischer.de` (nach DNS/TLS) | – |
| Coolify | `https://coolify.servicetest.richard-fischer.de` (nach DNS/TLS) | – |
| Portal | `https://servicetest.richard-fischer.de` | `https://service.richard-fischer.de` |
| Deploy | Coolify-App `develop` | `main`-Pipeline |

Der PROD-Deploy-Key liegt ausschließlich auf TEST unter `/root/.ssh/fischer-prod-deploy`. Er wird
nie an Entwickler ausgegeben.

## Checks

```bash
# Gitea-Login
curl -fsS -u "$GITEA_ADMIN_USER:$GITEA_ADMIN_PASSWORD" \
  http://127.0.0.1:3000/api/v1/user

# Clone
git clone http://gitea:3000/Richard-Fischer/fischer-portal.git

# Sentry-Mitglieder (nur wenn aktiviert)
curl -H "Authorization: Bearer $SENTRY_API_TOKEN" \
  http://127.0.0.1:9000/api/0/organizations/platform/members/
```

## Fehlerbilder

| Symptom | Ursache | Lösung |
|---|---|---|
| Clone 403 | kein Zugriff auf das Repo | Org-Mitgliedschaft prüfen |
| Coolify leer | Team nicht zugewiesen | Coolify → Team → Members |
| Gitea-Subdomain nicht erreichbar | DNS/TLS fehlt | [DNS und TLS](../operations/dns-tls) |
| PROD-Zugriff verweigert | Key liegt nur auf TEST | Deploy über die Pipeline, nicht direkt |
| Sentry 403 | Sentry deaktiviert oder Rolle zu niedrig | Aktivierung prüfen, Team-Rolle anpassen |
