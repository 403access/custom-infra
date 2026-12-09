---
sidebar_position: 7
title: Onboarding & Zugriff
description: "Zugänge und Onboarding für Gitea, Coolify, TEST und PROD."
---

# Onboarding & Zugriff

Neue Entwickler sollen schnell arbeitsfähig sein, ohne zu viele Rechte zu erhalten. Die Plattform
(Gitea, Coolify) läuft auf `intern`; TEST und PROD laufen auf dem PROD-Host. Öffentlich ist nur SSH;
Web-UIs und die Gitea-API gehen über VPN oder SSH-Tunnel. PROD-Deploys laufen über die Pipeline,
nicht über lokale Zugangsdaten.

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
| SSH | `devuser@intern.richard-fischer.de` (Key); PROD nur `fischerdeploy` für Builds | `fadmin@159.195.210.155` (nur Betrieb) |
| Gitea | `http://gitea.intern.richard-fischer.de` (VPN/Tunnel) | – |
| Coolify | `http://coolify.intern.richard-fischer.de` (VPN/Tunnel) | – |
| Portal | `https://servicetest.richard-fischer.de` | `https://service.richard-fischer.de` |
| Deploy | Coolify-Service `fischer-portal-test-coolify` | Coolify-Service `fischer-portal-prod-coolify` |
| Gitea-API | Token `~/.config/gitea/intern-token`, Tunnel `127.0.0.1:13000` | – |

Der Deploy-Key `fischerdeploy@intern` liegt nur auf intern (`/root/.ssh/fischer-deploy`) und wird
nie an Entwickler ausgegeben. Der alte `servicetest`-VPS ist stillgelegt.

Auf macOS ist der WatchGuard-Client derzeit nicht nutzbar; Einrichtung und Workaround stehen in
[VPN und interner Zugriff unter macOS](../operations/vpn-macos).

## Checks

```bash
# Gitea/API über den Tunnel (oder gitea-pr.sh)
ssh -N -L 127.0.0.1:13000:127.0.0.1:3000 devuser@intern.richard-fischer.de
curl -fsS -H "Authorization: token $(cat ~/.config/gitea/intern-token)" \
  http://127.0.0.1:13000/api/v1/user

# Clone (HTTP+Token über den Tunnel oder SSH-Jump)
git clone "http://oauth2:$(cat ~/.config/gitea/intern-token)@127.0.0.1:13000/Richard-Fischer/fischer-portal.git"

# Sentry-Mitglieder (nur wenn aktiviert)
curl -H "Authorization: Bearer $SENTRY_API_TOKEN" \
  http://127.0.0.1:9000/api/0/organizations/platform/members/
```

## Fehlerbilder

| Symptom | Ursache | Lösung |
|---|---|---|
| Clone 403 | kein Zugriff/Token-Scope | Repo-Mitgliedschaft und `write:repository` prüfen |
| Coolify leer | Team nicht zugewiesen | Coolify → Team → Members |
| Gitea/Coolify nicht erreichbar | DNS/TLS/VPN/Tunnel fehlt | [DNS und TLS](../operations/dns-tls), Tunnel prüfen |
| PROD-Zugriff verweigert | Key liegt nur auf intern | Deploy über die Pipeline, nicht direkt |
| Sentry 403 | Sentry deaktiviert oder Rolle zu niedrig | Aktivierung prüfen, Team-Rolle anpassen |
