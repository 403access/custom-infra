# PR-Vorschauen – Receiver-basierte Phase 2

**Datum:** 08.12.2026
**Hosts:** `intern` (Receiver/Coordinator), PROD (Build, Stack, nginx, TLS)
**Bezug:** [ADR 0006](../adr/0006-consolidate-test-onto-prod-host.md) ·
[Runbook](../runbooks/consolidate-test-server.md) ·
[Hybrid-Report](2026-12-08-coolify-hybrid-test.md)

## Ziel

Automatische, isolierte Vorschauen pro Pull Request nach `develop` – ohne
Coolify-Preview-App und ohne Git-Clone auf PROD. Der bestehende Receiver baut
den PR-Head auf PROD, startet einen isolierten Stack und maintainet nginx/TLS.

## Architektur

```text
PR nach develop (opened/reopened/synchronized)
  → Gitea pull_request-Webhook (Hook 6, HMAC)
  → Receiver (intern, :8099)
  → fischer-preview (intern): git archive PR-Head → SSH → PROD
  → fischer-preview-deploy (PROD):
       build fischer-portal-app:pr-<ID> (systemd-run, 3G/200%)
       push 127.0.0.1:5000
       docker compose -p fischer-portal-preview-<ID> up
       certbot HTTP-01 für pr-<ID>.servicetest…
       nginx-443-Vhost → 127.0.0.1:<Port>
  → https://pr-<ID>.servicetest.richard-fischer.de

PR closed/merged
  → Receiver → fischer-preview (intern) → fischer-preview-remove (PROD)
  → Container/Netz, Daten, nginx-Vhost, Zertifikat entfernt
```

## Komponenten

| Ort | Komponente | Aufgabe |
|---|---|---|
| intern | `fischer-deploy-webhook.service` | empfängt `push` + `pull_request`, HMAC |
| intern | `/usr/local/sbin/fischer-preview` | PR-Commit holen, Archiv an PROD, History |
| PROD | `/usr/local/sbin/fischer-preview-deploy` | Build/Push, Compose, certbot, nginx |
| PROD | `/usr/local/sbin/fischer-preview-remove` | Cleanup bei PR-Ende |
| PROD | `/srv/fischer-portal-preview/preview-compose.yml` | generischer Preview-Stack |
| PROD | `/srv/fischer-portal-preview/pr-<ID>/preview.env` | Port + Secrets pro PR |
| PROD | `/var/log/fischer-preview.log` | Deploy-/Cleanup-Log |
| intern | `/var/lib/fischer-deploy/history.jsonl` | Einträge `preview-<ID>` |

## Nachweise (PR #11)

| Prüfung | Ergebnis |
|---|---|
| PR #11 (`preview-phase2-test` → `develop`) | erstellt, Webhook akzeptiert |
| Preview-Deploy | Commit `3ed4bbf9…`, Build auf PROD, Push `:pr-11` |
| Stack | `fischer-portal-preview-11-app-1` healthy, `127.0.0.1:8211` |
| HTTPS | `https://pr-11.servicetest.richard-fischer.de/` 200, eigenes Zertifikat |
| DB | isoliert, Schema/Seed, `preview-admin` |
| Build-Historie | `preview-11 … build=ok coolify=ok`, danach `remove ok` |
| PR geschlossen | Container, Daten, nginx-Vhost und Zertifikat entfernt |
| Test-Branch | gelöscht (`204`) |

## Behobene Probleme

1. **Webhook-Signatur:** Ein events-only-PATCH hatte das Hook-Secret
   überschrieben. Sauberer Fix: neues Secret in `/etc/fischer-deploy.env`
   erzeugen, neuen Hook 6 mit diesem Secret anlegen, alten Hook 4 löschen.
2. **sudoers:** `fischerdeploy` durfte nur `fischer-build-deploy` ausführen.
   Drop-in `/etc/sudoers.d/fischerdeploy-preview` ergänzt.
3. **nginx-Reload-Race:** Die direkte HTTPS-Prüfung nach `systemctl reload nginx`
   konnte `unrecognized name` liefern. Der Deploy-Script prüft jetzt mit
   Wiederholungen (bis ~20 s).

## Grenzen

- Maximal 4 gleichzeitige Preview-Stacks; weitere Deploys werden abgelehnt.
- Build auf PROD im `systemd-run`-Scope (`MemoryMax=3G`, `CPUQuota=200%`).
- Previews sind wegwerfbar; keine Produktionsdaten.
- PRs nach `main` sind Release-PRs und erhalten keine Preview.

## Offen

- Echter **push**-Webhook (`main`/`develop`) als End-to-End-Test (der manuelle
  Coordinator-Pfad ist verifiziert; der PR-Webhook jetzt ebenfalls).
- Admin: VPN/Split-DNS für `*.intern`, alte `*.servicetest`-DNS-Einträge,
  Netcup-Vertrag des alten VPS.
- Token-Rotation der früheren Coolify-API-Tokens.
