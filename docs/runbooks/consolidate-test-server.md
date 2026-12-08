# Runbook – Testserver zusammenführen (`servicetest` → `intern` + PROD-Host)

**Stand:** 08.12.2026
**Status:** Phase 0–5 umgesetzt. Zusätzlich laufen TEST und PROD als Coolify-Services (Build auf PROD, lokale Registry, Coolify-Tracking); TEST-Cutover und PROD-Cutover erledigt; `servicetest` mit DNS/TLS live und der alte VPS stillgelegt; Previews (receiver-basiert) inkl. Cleanup verifiziert. Offen: echter Push-Webhook (`main`/`develop`), VPN/Split-DNS/Netcup-Aufräumen (Admin).
**Evidenz:** [Phase-0-Bericht](../reports/2026-12-08-phase0-backup.md) ·
[Phase-4/5-Bericht](../reports/2026-12-08-phase4-5-deploy-test.md)
**Bezug:** [ADR 0006](../adr/0006-consolidate-test-onto-prod-host.md)
**Ziel:** Plattform inklusive Git-Repositories nach `intern.richard-fischer.de` umziehen, das
Testsystem neben PROD auf dem PROD-Host betreiben und `servicetest` stilllegen.

> Dieses Runbook ist eine Arbeitsanweisung, kein ausgeführter Zustand. Befehle sind Beispiele –
> Pfade, Container-Namen und Versionen vor jeder Ausführung prüfen. Es werden keine Secrets in
> dieses Repository geschrieben.

---

## 1. Zielbild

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
  Receiver -.->|kein Zugriff auf PROD-DB| Prod
```

**Stillgelegt:** `servicetest` / `62.83.133.82` (netcup VPS 500).

---

## 2. Komponenten-Zuordnung

| Komponente | Bisher | Künftig |
|---|---|---|
| Gitea inkl. Repos, Orgs, Usern, LFS | `servicetest:/data/gitea` | `intern:/data/gitea` |
| Coolify inkl. DB, Keys, Zertifikate | `servicetest:/data/coolify` | `intern:/data/coolify` |
| Uptime Kuma | `servicetest:/data/uptime-kuma` | `intern:/data/uptime-kuma` |
| Doku-Seite | `servicetest` (Coolify-App) | `intern` |
| PROD-Deploy-Receiver (`:8099`) | `servicetest` | `intern` |
| TEST-Portal (App + DB) | `servicetest` | **PROD-Host**, eigener Compose-Stack |
| Builds | `servicetest` | **PROD-Host** |
| PROD-Portal | `service` | unverändert |
| Sentry | deaktiviert | **nicht migriert** |

---

## 3. Grundsätze

1. **Keine gemeinsamen Ressourcen** zwischen TEST und PROD: eigenes Compose-Projekt, eigene
   Datenbank, eigene Volumes, eigenes Docker-Netz, eigene `.env`, eigener Port, eigenes Zertifikat.
2. **Nur synthetische Testdaten.** Keine PROD-Datenbank, keine echten Dokumente und keine
   PROD-Secrets auf dem TEST-Stack.
3. **Ressourcenlimits** für TEST-App und TEST-DB; Builds in einem eigenen systemd-Scope.
4. **PROD bleibt unberührt**, außer dem regulären App-Container-Restart beim Deploy.
5. **Schrittweise umstellen, rückrollbar bleiben.** `servicetest` bleibt bis Phase 7 eingeschaltet.
6. **Secrets nie im Repository**, nur auf den Hosts mit Modus `0600` und im Passwortmanager.

---

## 4. Voraussetzungen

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

**DNS-Zielbild**

| Name | Ziel | Zweck |
|---|---|---|
| `*.intern.richard-fischer.de` | `185.46.129.177` | Gitea, Coolify, Uptime Kuma, Doku und künftige Subdomains |
| `servicetest.richard-fischer.de` | `159.195.210.155` | TEST-Portal (auf PROD-Host) |
| `service.richard-fischer.de` | `159.195.210.155` | PROD (unverändert) |

Ein einzelner Wildcard-Eintrag genügt. Für VPN-Clients sollte er auf `192.168.16.10` zeigen
(Split-DNS); öffentlich wird nur SSH 22 genutzt. Es gibt kein öffentliches TLS-Zertifikat.

24 Stunden vor der Umstellung die TTL der betroffenen Einträge auf **300 s** senken.

**Zugriff auf `intern`**

| Weg | Ziel | Zweck |
|---|---|---|
| SSH 22 (öffentlich) | `intern.richard-fischer.de:22` | Administration und Git-Jump-Host |
| VPN | `192.168.16.10:80` | Gitea, Coolify, Uptime Kuma, Doku im Browser |
| SSH-Tunnel | `localhost:3000/8000/3001/8090` | Weboberflächen ohne VPN |

Kein öffentliches 80/443, kein öffentliches Let's-Encrypt-Zertifikat. Gitea-SSH (2222) bleibt
öffentlich gesperrt und wird über den Jump-Host auf Port 22 erreicht.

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

Damit funktioniert
`git clone ssh://git@gitea.intern.richard-fischer.de:2222/Richard-Fischer/fischer-portal.git`.
Der innere Schlüssel muss in Gitea hinterlegt sein, der Jump-Host-Schlüssel in `devuser`s
`authorized_keys`.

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

**PR-Erstellung ohne VPN (Agent oder Mensch)**

Der Git-Push läuft über SSH; ein Pull Request ist ein API-Aufruf. Dafür den Gitea-HTTP-Port
über den vorhandenen SSH-Zugang tunneln:

```bash
ssh -N -L 127.0.0.1:13000:127.0.0.1:3000 devuser@intern.richard-fischer.de
curl -s http://127.0.0.1:13000/api/v1/version
```

Token: Gitea → Settings → Applications, Scope `write:repository` (oder der serverseitig erzeugte
Agent-Token, Datei `~/.config/gitea/intern-token`, Modus `0600`). Beispiel:

```bash
curl -sS -X POST \
  -H "Authorization: token $GITEA_TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"title":"...","head":"feature/x","base":"develop","body":"..."}' \
  http://127.0.0.1:13000/api/v1/repos/Richard-Fischer/fischer-portal/pulls
```

Lokales Hilfsskript (nicht im Repository): `host-report/gitea-pr.sh` mit
`version`, `whoami`, `repos`, `pr-list`, `pr-create`. Alternativ die Gitea-CLI `tea` gegen
`http://127.0.0.1:13000`. Der Token wird nie committet und nach der Migration rotiert.

---

## 5. Kapazität und Isolation auf dem PROD-Host

Der PROD-Host hat 4 vCPU, 8 GiB RAM, 128 GB Disk und **keinen Swap**. Vor Phase 5:

```bash
# Beispiel: 4 GiB Swap ergänzen
fallocate -l 4G /swapfile
chmod 600 /swapfile
mkswap /swapfile
swapon /swapfile
grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
```

**TEST-Stack – getrennte Pfade und Ports**

| Ressource | PROD | TEST |
|---|---|---|
| Compose-Projekt | `fischer-portal-prod` | `fischer-portal-test` |
| App-Port | `127.0.0.1:8088` | `127.0.0.1:8089` |
| Daten | `/var/lib/bestellportal` | `/var/lib/bestellportal-test` |
| DB-Daten | `/srv/fischer-portal-prod/live-db` | `/srv/fischer-portal-test/live-db` |
| Env-Datei | `/srv/fischer-portal-prod/live.env` | `/srv/fischer-portal-test/test.env` |
| Docker-Netz | `fischer-portal-prod_default` | `fischer-portal-test_default` |
| Hostname | `service.richard-fischer.de` | `servicetest.richard-fischer.de` |

**Compose-Skelett (Beispiel, Werte prüfen)**

```yaml
name: fischer-portal-test
services:
  app:
    image: ${APP_IMAGE:-fischer-portal-app:test}
    restart: unless-stopped
    depends_on:
      db: { condition: service_healthy }
    ports:
      - "127.0.0.1:8089:80"
    env_file: /srv/fischer-portal-test/test.env
    environment:
      TZ: Europe/Berlin
      DB_HOST: db
      DB_NAME: bestellportal_test
      TESTSYSTEM: "true"
    volumes:
      - /var/lib/bestellportal-test:/var/lib/bestellportal
    mem_limit: 768m
    cpus: 1.0
  db:
    image: mariadb:11.4
    restart: unless-stopped
    environment:
      MARIADB_DATABASE: bestellportal_test
      MARIADB_USER: bestellportal
      MARIADB_PASSWORD: ${DB_PASSWORD}
      MARIADB_ROOT_PASSWORD: ${DB_ROOT_PASSWORD}
    volumes:
      - /srv/fischer-portal-test/live-db:/var/lib/mysql
    mem_limit: 512m
    cpus: 1.0
```

Regeln:
- Kein `network_mode: host`, kein Mount des Docker-Sockets, kein `privileged`.
- TEST-DB nicht auf dem Host veröffentlichen.
- TEST-Stack darf das PROD-Netz und den PROD-DB-Container nicht erreichen.
- Backups ausschließlich für PROD; TEST wird nicht in den PROD-Backups gesichert.

---

## 6. Datenmigration

**Inventar vor dem Umzug** (auf `servicetest` als root):

```bash
install -d -m 0700 /root/migration-2026-12
# Gitea (Repos, DB, Config, LFS)
docker exec -u git gitea /usr/local/bin/gitea dump \
  -c /data/gitea/conf/app.ini \
  -f /root/migration-2026-12/gitea-$(date +%F).zip
# Coolify-Datenbank
docker exec coolify-db pg_dump -U coolify coolify \
  | gzip > /root/migration-2026-12/coolify-db-$(date +%F).sql.gz
# Coolify-Daten (Keys, Zertifikate, Quellen)
tar czf /root/migration-2026-12/coolify-data-$(date +%F).tgz -C /data coolify
# Uptime Kuma
tar czf /root/migration-2026-12/uptime-kuma-$(date +%F).tgz -C /data uptime-kuma
# Host-Konfiguration und Werkzeuge
tar czf /root/migration-2026-12/host-config-$(date +%F).tgz \
  /etc/nginx/sites-available /etc/letsencrypt /etc/systemd/system /usr/local/sbin
sha256sum /root/migration-2026-12/* > /root/migration-2026-12/SHA256SUMS
```

Zusätzlich schriftlich erfassen:
- DNS-Zone und TTLs,
- Gitea-Webhook-URLs und HMAC-Secret,
- Coolify-Quellen, API-Tokens, OAuth-Apps,
- Deploy-Keys und betroffene `authorized_keys`,
- Backup-Zeitpläne und Zielpfade.

**Wiederherstellung auf `intern`:**
1. Docker/Compose installieren, `/data` anlegen.
2. Gitea installieren und Dump einspielen; `ROOT_URL`/`DOMAIN` auf die neue URL setzen.
3. Coolify installieren, DB-Dump und `/data/coolify` einspielen; `APP_URL` anpassen.
4. Uptime-Kuma-Daten einspielen; Monitors auf neue URLs prüfen.
5. Doku-Seite neu bauen/deployen.
6. Deploy-Receiver und zugehörige systemd-Units übernehmen.

**Nicht migrieren:** Sentry, PROD-Datenbank, echte PROD-Dokumente, alte Test-Backups ohne
synthetischen Wert.

---

## 7. Phasen

### Phase 0 – Inventar und Backup
- Wartungsfenster ankündigen, Pushes kurzzeitig einfrieren.
- Dumps und Tarballs aus Abschnitt 6 erstellen, Checksummen prüfen.
- Restore in einer Wegwerf-Umgebung testen.
- **Exit:** Backups vollständig, Restore nachweislich möglich.

### Phase 1 – `intern` vorbereiten
- Root-Zugang herstellen (benannter Admin mit sudo oder einmaliger Root-Lauf).
- Docker, Compose, nginx, ufw/fail2ban installieren; `/data` anlegen.
- UFW: SSH 22 öffentlich; 80 nur aus LAN/VPN; 443/2222 nicht öffentlich.
- **Exit:** nginx lokal erreichbar; SSH-Zugang und Jump-Host funktionieren.

### Phase 2 – Plattform installieren und wiederherstellen
- Gitea, Coolify, Uptime Kuma, Doku und Receiver auf `intern` installieren.
- Daten aus Phase 0 einspielen, URLs und Secrets anpassen.
- **Exit:** Login, Clone/Push, Webhooks und Monitors funktionieren.

### Phase 3 – Zugriff über VPN und SSH statt öffentlichem Web
- Wildcard `*.intern.richard-fischer.de` für VPN/Split-DNS auf `192.168.16.10` zeigen lassen
  (oder direkt `192.168.16.10` nutzen).
- HTTP-Vhosts für `gitea`, `coolify`, `uptime`, `infra` beibehalten; **kein** certbot und kein
  öffentliches 80/443.
- UFW: 22 öffentlich, 80 nur aus LAN/VPN, 2222 nicht öffentlich.
- Git über den SSH-Jump-Host: `ssh -W 127.0.0.1:2222 devuser@intern.richard-fischer.de`
  (oder `ProxyCommand` in `~/.ssh/config`).
- `servicetest` bleibt vorerst parallel erreichbar.
- **Exit:** Web-UI über VPN/Tunnel erreichbar; `git clone` über den Jump-Host funktioniert.

### Phase 4 – Deploy-Pfad umziehen (erledigt)
- Receiver und Koordinator auf `intern`; Gitea-Hooks 4 (push → Receiver) und 5 (Coolify nur PRs).
- Eigener `fischerdeploy`-User auf PROD; sudo ausschließlich für
  `/usr/local/sbin/fischer-build-deploy`.
- Builds auf PROD in einem `systemd-run`-Scope (`MemoryMax=4G`, `CPUQuota=200%`).
- Test- und Prod-Deploy nachweislich erfolgreich; Rollback-Tags `:previous`/`:previous-test`.
- **Evidenz:** [Phase-4/5-Bericht](../reports/2026-12-08-phase4-5-deploy-test.md).

### Phase 5 – TEST-Stack auf dem PROD-Host (erledigt, TLS offen)
- Vorbereiteten Staging-Stack zu `fischer-portal-test` migriert (Daten/DB/Env).
- 4 GB Swap, Ressourcenlimits, Port `127.0.0.1:8089`, nginx-HTTP-Vhost.
- Test-Deploy aus `develop` und HTTP 200 nachgewiesen.
- **Offen:** DNS `servicetest` und TLS-Zertifikat.

**Deploy-Pfad betreiben**

```bash
# manueller Deploy (auf intern, als root)
/usr/local/sbin/fischer-deploy prod <commit>
/usr/local/sbin/fischer-deploy test <commit>

# Logs
journalctl -u fischer-deploy-webhook -f        # intern
tail -f /var/log/fischer-build-deploy.log      # PROD
```

### Phase 6 – DNS, TLS und Webhook verifizieren- Admin ändert `servicetest.richard-fischer.de` von `62.83.133.82` auf `159.195.210.155`
  (TTL 300).
- Auf PROD: `certbot --nginx -d servicetest.richard-fischer.de --redirect`.
- Ersten echten Push auf `develop`/`main` auslösen und Receiver-/Build-Log prüfen.
- 24–48 h beobachten: Speicher, OOM, Build-Dauer, PROD-Latenz, Backups.
- **Exit:** HTTPS extern grün, Webhook-End-to-End bestätigt, PROD unbeeinträchtigt.

### Phase 7 – `servicetest` stilllegen
- Finales Backup der Test-App (DB + `/data`) von `servicetest` ziehen und off-host archivieren.
- Container und Timer stoppen, Dienste deaktivieren.
- Deploy-Key `fischer-prod-deploy@servicetest` in `/home/fadmin/.ssh/authorized_keys` auf PROD
  entfernen.
- Alte `*.servicetest`-DNS-Einträge (gitea/coolify/uptime/infra/Preview) löschen.
- Tokens, HMAC und Passwörter rotieren.
- Server poweroff, Vertrag kündigen.
- **Exit:** keine Abhängigkeit mehr; Host offline.

### Phase 8 – Nacharbeiten
- Runbooks, URLs und Statusseite aktualisieren.
- Alte Deploy-Keys, Webhooks und OAuth-Apps entfernen.
- Migration im Änderungslog dokumentieren.

---

## 8. Verifikationscheckliste

- [ ] Gitea: Login, Clone, Push, Pull, LFS, Webhooks
- [ ] Coolify: Quellen verbunden, Deploy einer Test-App
- [ ] Uptime Kuma: alle Monitors grün, Alarmweg getestet
- [ ] Doku-Seite erreichbar und intern verlinkt
- [ ] TEST-Portal: E2E grün, `TESTSYSTEM=true`, synthetische Daten
- [ ] TEST erreicht weder PROD-DB noch PROD-Volumes
- [ ] PROD-Deploy: Build, Container-Restart, Healthcheck, Rollback
- [ ] PROD-DB, `/var/lib/bestellportal` und `live.env` unverändert
- [ ] DNS `servicetest.richard-fischer.de` → `159.195.210.155`
- [ ] TLS-Zertifikat für `servicetest.richard-fischer.de` gültig und erneuerbar
- [ ] Echter Push auf `develop`/`main` über Webhook → Receiver → Build
- [ ] Finales Backup von `servicetest` off-host archiviert
- [ ] Web-UI über VPN oder SSH-Tunnel erreichbar (kein öffentliches 80/443)
- [ ] `git clone` über den SSH-Jump-Host auf Gitea:2222
- [ ] UFW: 22 öffentlich, 80 nur LAN/VPN, 2222 nicht öffentlich
- [ ] Backups laufen; ein Restore wurde getestet
- [ ] Keine Secrets in Git, Logs oder Chat
- [ ] `servicetest` offline und aus DNS entfernt

---

## 9. Rollback

| Phase | Rollback |
|---|---|
| 1–2 | `intern` stoppen; `servicetest` läuft weiter |
| 3 | DNS zurück auf `62.83.133.82` (TTL 300 s) |
| 4 | Alten Receiver/Key auf `servicetest` weiterbetreiben, neuen Key entfernen |
| 5 | `servicetest.` zurück auf `62.83.133.82`; TEST-Stack auf dem PROD-Host stoppen |
| 6 | TEST-Stack stoppen; PROD bleibt unberührt |
| 7 | Erst nach 24–48 h stabilem Betrieb; Backup vorher archivieren |

PROD selbst wird nur über den regulären App-Rollback (`fischer-portal-app:previous`) zurückgerollt.

---

## 10. Nicht-Ziele und offene Punkte

- **Sentry** bleibt deaktiviert und wird nicht migriert.
- **VPN-Subnetz und Split-DNS** für `*.intern.richard-fischer.de` mit dem Admin abstimmen.
- **Pro Entwickler** einen eigenen SSH-Zugang zu `intern` (Jump-Host) bereitstellen; kein
  gemeinsames `devuser`.
- Ein vollständiger **Offsite-Restore** wurde noch nicht in einer leeren Umgebung getestet.
- Die **Build-Isolation** auf dem PROD-Host ist ein Kompromiss; bei Bedarf später eigener
  Builder-Host oder VM.
- Ein **dedizierter Deploy-Benutzer** mit eingeschränktem sudo/Forced-Command ist empfehlenswert,
  aber nicht Voraussetzung für die erste Migration.
- **Kapazität** nach dem Umzug beobachten; RAM-Upgrade des PROD-Hosts einplanen, falls Builds
  PROD beeinträchtigen.
