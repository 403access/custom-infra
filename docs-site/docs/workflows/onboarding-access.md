---
sidebar_position: 7
title: Onboarding & Zugriff
---

# Onboarding & Zugriff

Neue Entwickler sollen schnell arbeitsfähig sein, ohne zu viele Rechte zu erhalten.

## Trigger

Ein neues Teammitglied benötigt Zugriff auf Quellcode, Deployments und Fehler-Tracking.

## Ablauf

```mermaid
flowchart TD
  New[New developer] --> Request[Request access]
  Request --> Gitea[Gitea account and org]
  Request --> Coolify[Coolify team]
  Request --> Sentry[Sentry team]
  Gitea --> SSH[SSH key]
  SSH --> Repo[Clone repository]
  Repo --> Docs[Read platform docs]
  Docs --> FirstTask[First task]
```

1. Zugriff über den dokumentierten Kanal beantragen.
2. Gitea-Konto anlegen und der passenden Organisation zuweisen.
3. Coolify-Team und Sentry-Team zuweisen (least privilege).
4. SSH-Key in Gitea hinterlegen; Repository klonen.
5. Diese Doku lesen, insbesondere [Push bis Deploy](push-to-deploy) und [Security](../operations/security).

## Checks

```bash
# Gitea-Login
curl -fsS -u "$GITEA_ADMIN_USER:$GITEA_ADMIN_PASSWORD" \
  http://127.0.0.1:3000/api/v1/user

# Clone
git clone http://gitea:3000/<org>/<repo>.git

# Rechte in Sentry
curl -H "Authorization: Bearer $SENTRY_API_TOKEN" \
  http://127.0.0.1:9000/api/0/organizations/platform/members/
```

## Fehlerbilder

| Symptom | Ursache | Lösung |
|---|---|---|
| Clone 403 | kein Zugriff auf das Repo | Org-Mitgliedschaft prüfen |
| Coolify leer | Team nicht zugewiesen | Coolify → Team → Members |
| Sentry 403 | Rolle zu niedrig | Team-Rolle anpassen |
