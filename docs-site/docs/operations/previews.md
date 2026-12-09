---
sidebar_position: 12
title: PR-Vorschauen (Receiver + HTTP-01)
description: "Automatische, isolierte PR-Preview-Deployments über den Deploy-Receiver – mit eigener Datenbank, eigenem Port und HTTP-01-Zertifikat."
---

# PR-Vorschauen (Receiver + HTTP-01)

:::info Status
Automatische Previews laufen über den **Deploy-Receiver** auf `intern`, nicht über Coolify.
PR nach `develop` → Preview-Stack auf PROD → eigenes HTTP-01-Zertifikat →
`https://pr-<ID>.servicetest.richard-fischer.de`.

Am 08.12.2026 mit PR #11 vollständig geprüft: Deploy über Webhook, HTTPS 200,
Login, Build-Historie und Aufräumen nach dem Schließen des PR.
:::

## Ablauf

```text
Pull Request nach develop (opened / reopened / synchronized)
  │
  ▼
Gitea pull_request-Webhook (Hook 6, HMAC)
  │
  ▼
Receiver auf intern (:8099)
  │
  ▼
fischer-preview (intern) → git archive des PR-Head → SSH → PROD
  │
  ▼
fischer-preview-deploy (PROD)
  ├─ Build fischer-portal-app:pr-<ID> (systemd-Scope, 3G/200%)
  ├─ Push nach 127.0.0.1:5000
  ├─ docker compose -p fischer-portal-preview-<ID> up
  ├─ certbot HTTP-01 für pr-<ID>.servicetest…
  └─ nginx-443-Vhost → 127.0.0.1:<Port>
  │
  ▼
https://pr-<ID>.servicetest.richard-fischer.de
```

Beim Schließen/Mergen des PR sendet Gitea `pull_request` mit `action=closed`.
Der Receiver startet `fischer-preview-remove` auf PROD: Container, Daten,
nginx-Vhost und Zertifikat werden entfernt.

## Komponenten

| Komponente | Ort / Aufgabe |
|---|---|
| Gitea-Hook 6 | `push` + `pull_request`, HMAC, URL `http://host.docker.internal:8099/hooks/gitea` |
| Receiver | `fischer-deploy-webhook.service`, `/opt/fischer-deploy/webhook-server.ts` |
| Preview-Coordinator | `/usr/local/sbin/fischer-preview` (intern) |
| PROD Deploy | `/usr/local/sbin/fischer-preview-deploy` |
| PROD Remove | `/usr/local/sbin/fischer-preview-remove` |
| Compose | `/srv/fischer-portal-preview/preview-compose.yml` |
| Registry | `127.0.0.1:5000/fischer-portal-app:pr-<ID>` |
| TLS | certbot HTTP-01 pro Preview |
| nginx | `/etc/nginx/sites-available/preview-<ID>` (443, direkter Proxy) |
| Historie | `/var/lib/fischer-deploy/history.jsonl` → `deploys.intern…` (Preview-Ziele verlinkt, Live-/PR-Status) |
| Gitea-Kommentar | `GITEA_TOKEN`/`GITEA_REPO` aus `/etc/fischer-deploy.env`, Token-Scopes `write:repository,read:issue,write:issue`, ID-Cache unter `/var/lib/fischer-deploy/preview-comment-pr-<ID>.id` |

## Anzeige und Verlinkung

Nach einem erfolgreichen Deploy schreibt `fischer-preview` die URL in einen
einzelnen Kommentar am Gitea-PR (`<!-- fischer-preview -->`-Marker). Ein weiterer
Push (`synchronized`) überschreibt denselben Kommentar statt einen neuen
anzulegen; beim Schließen wird er auf „Preview entfernt“ gesetzt. Der
Kommentar enthält bewusst **kein** Admin-Passwort.

Der Token in `/etc/fischer-deploy.env` braucht `write:repository,read:issue,write:issue`.
Mit reinem `write:repository` lehnt Gitea den Kommentar mit `403` ab
(`required=[write:issue]`); der Preview-Deploy selbst läuft dann trotzdem weiter.

In der Deploy-Historie unter `https://deploys.intern.richard-fischer.de/` ist
jeder Eintrag `preview-<ID>` direkt auf
`https://pr-<ID>.servicetest.richard-fischer.de/` verlinkt. Der Hostname lässt
sich über `PREVIEW_DOMAIN` überschreiben.

Die Historie zeigt zusätzlich je Preview:

| Spalte | Bedeutung |
|---|---|
| **Preview** | `live` / `removed` / `unreachable` – Live-Check der Preview-URL (30 s gecacht) |
| **PR** | `open` / `merged` / `closed` – aus der Gitea-API (`GITEA_TOKEN`/`GITEA_REPO`) |
| **Status** | aufklappbar (`<details>`) mit Build, Coolify, Preview, PR und Commit |

Die PR- und Preview-Abfragen laufen serverseitig im History-Service; der
Preview-Deploy selbst bleibt davon unabhängig. Fehlt der Token oder ist die
Gitea-API nicht erreichbar, steht dort `unknown`, die Seite bleibt aber nutzbar.

Die Seite hat eine Suche (`/` fokussiert sie), Filter für Target, Preview, PR und
Status, eine wählbare Seitengröße sowie Pagination. Der Filterzustand steht in
der URL (`?q=…&preview=live&pr=open…`), Links sind also teilbar.

## Datenisolation

| Ressource | Pfad / Wert |
|---|---|
| DB | `/srv/fischer-portal-preview/pr-<ID>/db` |
| Dateien | `/var/lib/bestellportal-pr-<ID>` |
| Compose-Projekt | `fischer-portal-preview-<ID>` |
| Port | `127.0.0.1:(8200 + PR % 1000)` |
| Login | `preview-admin` |
| Admin-Passwort | `PREVIEW_ADMIN_PASSWORD` in `/srv/fischer-portal-preview/pr-<ID>/preview.env` |

Beim ersten Start spielt der Entrypoint `sql/schema.sql` ein und legt einen
minimalen `lager`/`filialen`-Datensatz sowie `preview-admin` an. Es werden
**keine Produktionsdaten** kopiert.

## Zertifikate

Jede Preview bekommt ein eigenes Let's-Encrypt-Zertifikat für den exakten Namen
`pr-<ID>.servicetest.richard-fischer.de` (HTTP-01 über den gemeinsamen
nginx-80-Vhost, `/.well-known/acme-challenge/` → `/var/www/hub`). Kein
Wildcard-Zertifikat und kein DNS-API-Zugang nötig.

Voraussetzung: Die DNS-Zone muss auf **allen** autoritativen Netcup-Nameservern
konsistent sein. Ein leerer/veralteter Replica-Nameserver führt bei der
Secondary Validation zu NXDOMAIN und verhindert die Ausstellung.

## Aufräumen

- PR schließen/mergen → Receiver → `fischer-preview-remove`.
- Entfernt: Container/Netz, Datenverzeichnisse, nginx-Vhost, Zertifikat.
- Die gemeinsame HTTP-Preview-Route (`pr-*.servicetest…`) bleibt bestehen.

## Grenzen

- Maximal **4** gleichzeitige Preview-Stacks (der Deploy-Script lehnt weitere ab;
  ältere PRs schließen).
- Build läuft auf PROD in einem `systemd-run`-Scope (`MemoryMax=3G`,
  `CPUQuota=200%`).
- Previews sind wegwerfbar; keine echten Kunden- oder Produktionsdaten erfassen.
- PRs nach `main` sind Release-PRs und erhalten keine Preview.

## Prüfen

```bash
curl -sS -o /dev/null -w '%{http_code}\n' https://pr-<ID>.servicetest.richard-fischer.de/
docker ps --filter name=fischer-portal-preview-<ID>
tail -f /var/log/fischer-preview.log          # auf PROD
journalctl -u fischer-deploy-webhook -f       # auf intern
```

Die Build-/Deploy-Historie steht unter `http://deploys.intern.richard-fischer.de/`
(Einträge `preview-<ID>`, direkt zur Preview verlinkt). Den PR-Kommentar setzt
`fischer-preview`; die zugehörige ID liegt unter
`/var/lib/fischer-deploy/preview-comment-pr-<ID>.id`.

## Verwandte Seiten

- [Produktion (PROD)](production)
- [Datenhaltung & Datenfluss](data-storage)
- [Kommandos & Zugänge](cheatsheet)
