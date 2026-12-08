---
sidebar_position: 16
title: Migration – Testserver zusammenführen
description: "Runbook: Plattform nach intern umziehen, TEST neben PROD betreiben und servicetest stilllegen."
---

# Migration – Testserver zusammenführen

**Stand:** 08.12.2026 · **Status:** Phase 0–5 umgesetzt; TEST und PROD laufen als Coolify-Services (Build auf PROD, lokale Registry, Coolify-Tracking), Cutover erledigt; `servicetest` mit DNS/TLS live, alter VPS stillgelegt; Previews (receiver-basiert) inkl. Cleanup verifiziert; offen: echter Push-Webhook und VPN/Split-DNS/Netcup-Aufräumen (Admin)
**Bezug:** [ADR 0006](../adr/consolidate-test-onto-prod-host)

Ziel: Die Plattform inklusive aller Git-Repositories zieht nach `intern.richard-fischer.de`, das
Testsystem läuft künftig neben PROD auf dem PROD-Host, und `servicetest` wird stillgelegt.

:::info Status
Dieses Runbook wurde am 08.12.2026 ausgeführt: Plattform auf intern, TEST und PROD als
Coolify-Services auf dem PROD-Host, `servicetest` stillgelegt. Die Rollback- und Migrationsabschnitte
sind historisch; der alte VPS ist heruntergefahren.
:::

## Zielbild

```mermaid
flowchart TB
  Dev[Entwickler] -->|git push via SSH-Jump| Internet((Internet))
  Internet -->|22| Intern
  VPN[VPN-Client] -->|80 HTTP| Intern

  subgraph Intern["intern.richard-fischer.de · Proxmox-VM · 2 vCPU / 8 GiB"]
    NginxI[nginx (intern, kein öffentliches TLS)]
    Gitea[Gitea]
    Coolify[Coolify Control Plane]
    Kuma[Uptime Kuma]
    Docs[Docs]
    Receiver[Deploy-Receiver :8099]
    NginxI --> Gitea & Coolify & Kuma & Docs
  end

  subgraph ProdHost["PROD-Host · service.richard-fischer.de · 4 vCPU / 8 GiB"]
    NginxP[nginx :80/:443]
    Prod[PROD-Compose<br/>App + MariaDB]
    Test[TEST-Compose<br/>App + MariaDB]
    Builder[Build-Runner<br/>systemd-Scope]
    NginxP -->|service.*:443| Prod
    NginxP -->|servicetest.*:443| Test
  end

  Gitea -->|signierter Webhook| Receiver
  Receiver -->|SSH| Builder
  Builder -->|build + compose| Prod
  Builder -->|build + compose| Test
```

## Komponenten-Zuordnung

| Komponente | Bisher | Künftig |
|---|---|---|
| Gitea inkl. Repos, Orgs, Usern, LFS | `servicetest:/data/gitea` | `intern:/data/gitea` |
| Coolify inkl. DB, Keys, Zertifikate | `servicetest:/data/coolify` | `intern:/data/coolify` |
| Uptime Kuma | `servicetest:/data/uptime-kuma` | `intern:/data/uptime-kuma` |
| Doku-Seite | `servicetest` | `intern` |
| PROD-Deploy-Receiver (`:8099`) | `servicetest` | `intern` |
| TEST-Portal (App + DB) | `servicetest` | **PROD-Host**, eigener Compose-Stack |
| Builds | `servicetest` | **PROD-Host** |
| PROD-Portal | `service` | unverändert |
| Sentry | deaktiviert | **nicht migriert** |

## Grundsätze

1. Keine gemeinsamen Ressourcen zwischen TEST und PROD: eigenes Compose-Projekt, eigene DB,
   eigene Volumes, eigenes Netz, eigene `.env`, eigener Port, eigenes Zertifikat.
2. Nur synthetische Testdaten – keine PROD-Daten, keine echten Dokumente, keine PROD-Secrets.
3. Ressourcenlimits für TEST-App und TEST-DB; Builds in einem eigenen systemd-Scope.
4. PROD bleibt unberührt, außer dem regulären App-Container-Restart beim Deploy.
5. `servicetest` bleibt bis Phase 7 eingeschaltet (Rollback).
6. Secrets nur auf den Hosts (`0600`) und im Passwortmanager.

## Voraussetzungen

| Voraussetzung | Verantwortlich | Status |
|---|---|---|
| Root-/sudo-Zugang auf `intern` (derzeit nur `devuser`, kein `sudo`) | Betreiber | offen |
| Docker + Compose auf `intern` | Betreiber | offen |
| Portweiterleitung `80/443` (optional `2222`) auf `192.168.16.10` | Netzwerk/Admin | **entfällt** – nur SSH 22 öffentlich |
| VPN-Zugang für Weboberflächen | Netzwerk/Admin | offen |
| SSH-Zugang für Entwickler (Jump-Host) | Betreiber | offen |
| Wildcard-DNS `*.intern.richard-fischer.de` | Netcup-Zone | offen |
| Swap auf dem PROD-Host (aktuell keiner) | Betreiber | offen |
| Dedizierter Deploy-Key `intern → PROD` | Betreiber | offen |
| Wartungsfenster für Phase 4/5 | Betreiber | offen |

| Name | Ziel | Zweck |
|---|---|---|
| `*.intern.richard-fischer.de` | `185.46.129.177` | Gitea, Coolify, Uptime Kuma, Doku und künftige Subdomains |
| `servicetest.richard-fischer.de` | `159.195.210.155` | TEST-Portal (PROD-Host) |
| `service.richard-fischer.de` | `159.195.210.155` | PROD (unverändert) |

Ein einzelner Wildcard-Eintrag genügt. Für VPN-Clients sollte er auf `192.168.16.10` zeigen
(Split-DNS); öffentlich wird nur SSH 22 genutzt. Es gibt kein öffentliches TLS-Zertifikat.

**SSH-Konfiguration (Git über den Jump-Host)**

```text
Host intern
  HostName intern.richard-fischer.de
  User devuser
  IdentityFile ~/.ssh/fischer-entwickler_ed25519
  IdentitiesOnly yes

Host gitea.intern.richard-fischer.de
  HostName 127.0.0.1
  Port 2222
  User git
  ProxyJump intern
  HostKeyAlias gitea.intern.richard-fischer.de
  IdentityFile ~/.ssh/<gitea-key>
```

`git clone ssh://git@gitea.intern.richard-fischer.de:2222/Richard-Fischer/fischer-portal.git`

**Weboberflächen ohne VPN (SSH-Tunnel)**

```bash
ssh -N \
  -L 3000:127.0.0.1:3000 \
  -L 8000:127.0.0.1:8000 \
  -L 3001:127.0.0.1:3001 \
  -L 8090:127.0.0.1:8090 \
  devuser@intern.richard-fischer.de
```

Danach: `http://localhost:3000` (Gitea), `:8000` (Coolify), `:3001` (Uptime), `:8090` (Doku).

**PR-Erstellung ohne VPN**

Der Git-Push läuft über SSH; ein Pull Request ist ein API-Aufruf über den Tunnel:

```bash
ssh -N -L 127.0.0.1:13000:127.0.0.1:3000 devuser@intern.richard-fischer.de
curl -s http://127.0.0.1:13000/api/v1/version
curl -sS -X POST \
  -H "Authorization: token $GITEA_TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"title":"...","head":"feature/x","base":"develop","body":"..."}' \
  http://127.0.0.1:13000/api/v1/repos/Richard-Fischer/fischer-portal/pulls
```

Token mit Scope `write:repository`; Datei `~/.config/gitea/intern-token` (0600), niemals
committen. Alternativ die Gitea-CLI `tea` gegen `http://127.0.0.1:13000`.

24 Stunden vor der Umstellung die TTL der betroffenen Einträge auf **300 s** senken.

## Kapazität und Isolation auf dem PROD-Host

Der PROD-Host hat 4 vCPU, 8 GiB RAM, 128 GB Disk und **keinen Swap**. Vor Phase 5:

```bash
fallocate -l 4G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
```

| Ressource | PROD | TEST |
|---|---|---|
| Compose-Projekt | `fischer-portal-prod` | `fischer-portal-test` |
| App-Port | `127.0.0.1:8088` | `127.0.0.1:8089` |
| Daten | `/var/lib/bestellportal` | `/var/lib/bestellportal-test` |
| DB-Daten | `/srv/fischer-portal-prod/live-db` | `/srv/fischer-portal-test/live-db` |
| Env | `/srv/fischer-portal-prod/live.env` | `/srv/fischer-portal-test/test.env` |
| Netz | `fischer-portal-prod_default` | `fischer-portal-test_default` |

Regeln: kein `network_mode: host`, kein Docker-Socket, kein `privileged`, TEST-DB nicht
veröffentlichen, kein Zugriff auf das PROD-Netz, keine TEST-Daten in den PROD-Backups.

## Datenmigration

```bash
install -d -m 0700 /root/migration-2026-12
docker exec -u git gitea /usr/local/bin/gitea dump \
  -c /data/gitea/conf/app.ini -f /root/migration-2026-12/gitea-$(date +%F).zip
docker exec coolify-db pg_dump -U coolify coolify \
  | gzip > /root/migration-2026-12/coolify-db-$(date +%F).sql.gz
tar czf /root/migration-2026-12/coolify-data-$(date +%F).tgz -C /data coolify
tar czf /root/migration-2026-12/uptime-kuma-$(date +%F).tgz -C /data uptime-kuma
tar czf /root/migration-2026-12/host-config-$(date +%F).tgz \
  /etc/nginx/sites-available /etc/letsencrypt /etc/systemd/system /usr/local/sbin
sha256sum /root/migration-2026-12/* > /root/migration-2026-12/SHA256SUMS
```

Zusätzlich erfassen: DNS/Zone, Webhook-URLs und HMAC, Coolify-Quellen/API-Tokens/OAuth-Apps,
Deploy-Keys, Backup-Zeitpläne. **Nicht migrieren:** Sentry, PROD-Datenbank, echte Dokumente.

## Phasen

### Phase 0 – Inventar und Backup
Wartungsfenster ankündigen, Pushes einfrieren, Dumps/Tarballs erstellen, Checksummen prüfen,
Restore in einer Wegwerf-Umgebung testen.
**Exit:** Backups vollständig, Restore nachweislich möglich.

### Phase 1 – `intern` vorbereiten
Root-Zugang, Docker/Compose, nginx, ufw/fail2ban, `/data`; UFW: 22 öffentlich, 80 nur LAN/VPN,
443/2222 nicht öffentlich.
**Exit:** nginx lokal erreichbar; SSH-Zugang und Jump-Host funktionieren.

### Phase 2 – Plattform installieren und wiederherstellen
Gitea, Coolify, Uptime Kuma, Doku und Receiver installieren; Daten einspielen; URLs/Secrets
anpassen.
**Exit:** Login, Clone/Push, Webhooks und Monitors funktionieren.

### Phase 3 – Zugriff über VPN und SSH statt öffentlichem Web
Wildcard `*.intern.richard-fischer.de` für VPN/Split-DNS auf `192.168.16.10` (oder direkt die
private IP nutzen); HTTP-Vhosts für `gitea`, `coolify`, `uptime`, `infra` beibehalten; **kein**
certbot und kein öffentliches 80/443. UFW: 22 öffentlich, 80 nur LAN/VPN, 2222 nicht öffentlich.
Git über den SSH-Jump-Host (`ssh -W 127.0.0.1:2222 devuser@intern…`). `servicetest` bleibt
parallel erreichbar.
**Exit:** Web-UI über VPN/Tunnel erreichbar; `git clone` über den Jump-Host funktioniert.

### Phase 4 – Deploy-Pfad umziehen (erledigt)
Receiver und Koordinator auf `intern`; Gitea-Hooks 4 (push → Receiver) und 5 (Coolify nur PRs);
eigener `fischerdeploy`-User auf PROD mit sudo nur für `/usr/local/sbin/fischer-build-deploy`;
Builds auf PROD im `systemd-run`-Scope (`MemoryMax=4G`, `CPUQuota=200%`). Test- und Prod-Deploy
erfolgreich, Rollback-Tags `:previous`/`:previous-test`.
**Evidenz:** Phase-4/5-Bericht im Repository.

### Phase 5 – TEST-Stack auf dem PROD-Host (erledigt, TLS offen)
Vorbereiteten Staging-Stack zu `fischer-portal-test` migriert; 4 GB Swap, Limits, Port
`127.0.0.1:8089`, nginx-HTTP-Vhost. Test-Deploy aus `develop` und HTTP 200 nachgewiesen.
**Offen:** DNS und TLS.

### Phase 6 – DNS, TLS und Webhook verifizieren
Admin ändert `servicetest.richard-fischer.de` von `62.83.133.82` auf `159.195.210.155` (TTL 300);
auf PROD `certbot --nginx -d servicetest.richard-fischer.de --redirect`; ersten echten Push auf
`develop`/`main` prüfen; 24–48 h beobachten.
**Exit:** HTTPS extern grün, Webhook-End-to-End bestätigt, PROD unbeeinträchtigt.

### Phase 7 – `servicetest` stilllegen
Finales Backup der Test-App (DB + `/data`) off-host archivieren; Container/Timer stoppen; alten
Deploy-Key `fischer-prod-deploy@servicetest` auf PROD entfernen; alte `*.servicetest`-DNS-Einträge
löschen; Tokens/HMAC/Passwörter rotieren; Host poweroff und Vertrag kündigen.
**Exit:** keine Abhängigkeit mehr; Host offline.

### Phase 8 – Nacharbeiten
Runbooks, URLs, Statusseite aktualisieren; alte Deploy-Keys/Webhooks/OAuth-Apps entfernen;
Migration im Änderungslog dokumentieren.

## Verifikationscheckliste

- [ ] Gitea: Login, Clone, Push, Pull, LFS, Webhooks
- [ ] Coolify: Quellen verbunden, Deploy einer Test-App
- [ ] Uptime Kuma: alle Monitors grün, Alarmweg getestet
- [ ] Doku-Seite erreichbar und intern verlinkt
- [ ] TEST-Portal: E2E grün, `TESTSYSTEM=true`, synthetische Daten
- [ ] TEST erreicht weder PROD-DB noch PROD-Volumes
- [ ] PROD-Deploy: Build, Container-Restart, Healthcheck, Rollback
- [ ] PROD-DB, `/var/lib/bestellportal` und `live.env` unverändert
- [ ] DNS `servicetest.richard-fischer.de` → `159.195.210.155`
- [ ] TLS-Zertifikat für `servicetest.richard-fischer.de` gültig
- [ ] Echter Push über Webhook → Receiver → Build
- [ ] Finales Backup von `servicetest` off-host archiviert
- [ ] Web-UI über VPN oder SSH-Tunnel erreichbar (kein öffentliches 80/443)
- [ ] `git clone` über den SSH-Jump-Host auf Gitea:2222
- [ ] UFW: 22 öffentlich, 80 nur LAN/VPN, 2222 nicht öffentlich
- [ ] Backups laufen; ein Restore wurde getestet
- [ ] Keine Secrets in Git, Logs oder Chat
- [ ] `servicetest` offline und aus DNS entfernt

## Rollback

| Phase | Rollback |
|---|---|
| 1–2 | `intern` stoppen; `servicetest` läuft weiter |
| 3 | DNS zurück auf `62.83.133.82` (TTL 300 s) |
| 4 | Alten Receiver/Key auf `servicetest` weiterbetreiben |
| 5 | `servicetest.` zurück auf `62.83.133.82`; TEST-Stack stoppen |
| 6 | TEST-Stack stoppen; PROD bleibt unberührt |
| 7 | Erst nach 24–48 h stabilem Betrieb |

## Offene Punkte

- Sentry bleibt deaktiviert und wird nicht migriert.
- VPN-Subnetz und Split-DNS für `*.intern.richard-fischer.de` mit dem Admin abstimmen.
- Pro Entwickler einen eigenen SSH-Zugang zu `intern` (Jump-Host) bereitstellen; kein gemeinsames
  `devuser`.
- Ein vollständiger Offsite-Restore wurde noch nicht in einer leeren Umgebung getestet.
- Die Build-Isolation auf dem PROD-Host ist ein Kompromiss; ggf. später eigener Builder.
- Ein dedizierter Deploy-Benutzer mit eingeschränktem sudo/Forced-Command ist empfehlenswert.
- Kapazität nach dem Umzug beobachten; RAM-Upgrade des PROD-Hosts einplanen.
