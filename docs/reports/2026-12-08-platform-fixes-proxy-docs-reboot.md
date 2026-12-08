# Plattform-Fixes – Coolify-Proxy, Docs-App und PROD-Reboot

**Datum:** 08.12.2026, 04:20–04:40 CET
**Hosts:** `intern` (Plattform), PROD-Host
**Bezug:** [ADR 0006](../adr/0006-consolidate-test-onto-prod-host.md) ·
[Runbook](../runbooks/consolidate-test-server.md) ·
[Phase 4/5](2026-12-08-phase4-5-deploy-test.md)

## 1. Coolify-Proxy auf Custom (None)

Coolify erwartete einen integrierten Traefik-Proxy auf `:80/:443`. Auf `intern`
hält nginx diese Ports für die internen Vhosts; ein Proxy-Container existierte
nie (`/data/coolify/proxy` ohne Compose-Datei, `coolify-proxy` nicht vorhanden).
Die Dashboard-Warnung war daher korrekt.

Der Server wurde auf **Custom (None)** gestellt (`servers.proxy` ist leer).
Coolify startet keinen Proxy mehr; nginx bleibt der einzige Listener auf `:80`.
Der Deploy-Pfad ist davon nicht betroffen.

## 2. Docs-App (`infra.intern…`)

Der erste Deploy nach der Migration schlug fehl:

```
Deployment failed: Failed to read Git source. Please verify repository access
and try again. Reason: … und das Repository existiert.
```

Ursache: Der Clone läuft im Build-Container auf dem `coolify`-Netz, wo `gitea`
per Docker-DNS auflöst. Die anschließende Prüfung `getGitRemoteStatus()` führt
`git ls-remote` **auf dem Host** aus (`exec_in_docker: false`), wo der bloße Name
`gitea` nicht auflöste. Deshalb schlug die Compose-Prüfung fehl, obwohl der
Clone erfolgreich war.

Lösung:

- `/etc/hosts`: `172.19.0.5 gitea` (IP des Gitea-Containers im `coolify`-Netz).
- Selbstheilung: `fischer-gitea-hosts.service` + `.timer` schreiben die Zeile
  jede Minute aus `docker inspect gitea` neu.

Nachweis: Docs-Container `Up (healthy)` auf `127.0.0.1:8090->80`,
`/healthz` 200, `http://infra.intern.richard-fischer.de/` 200.

Hinweis: Die Docs-App baut aus `Richard-Fischer/fischer-infra` (älteres
Infra-Repository), nicht aus dem aktuellen `custom-infra`. Das aktuelle
Doku-Repository ist dort noch nicht veröffentlicht.

## 3. PROD-Reboot 04:30

`unattended-upgrades` installierte am 08.12. um 03:12 den Kernel
`linux-image-6.12.121+deb13-amd64`. Danach wurde ein Reboot geplant:

```
Dec 08 03:12:55 unattended-upgrade: Found /var/run/reboot-required, rebooting
Shutdown msg: b"Reboot scheduled for Tue 2026-12-08 04:30:00 CET, use 'shutdown -c' to cancel."
```

Die Konfiguration steht in `/etc/apt/apt.conf.d/52unattended-upgrades-local`:
`Automatic-Reboot "true"`, `Automatic-Reboot-Time "04:30"`. Das ist das
bekannte Wartungsfenster.

Nach dem Reboot (04:30:13):

- 0 failed units
- 4.0 GiB Swap aktiv
- alle vier Container healthy (PROD app/db, TEST app/db)
- `https://service.richard-fischer.de/` 200

## 4. fail2ban-Vorfall

Während des Reboot-Fensters wurden mehrere SSH-Verbindungen mit falschen
Schlüsseln bzw. Root-Login versucht. PROD bannte daraufhin die Entwickler-IP
`109.250.147.9` (fünf Fehlversuche, Jail `sshd`). Die Aktion setzt eine
ufw-Regel `REJECT` für **alle** Ports; daher antworteten auch 80/443 mit
`connection refused`.

Die IP wurde über den intern-Jump entsperrt
(`fail2ban-client set sshd unbanip 109.250.147.9`); der direkte Zugriff
funktioniert wieder.

Lehren:

- Keine Schleifen/Reconnects gegen PROD; eine Verbindung mit einem Skript.
- Kein Root-Login-Versuch; `fadmin` ist der einzige erlaubte Benutzer.
- Bei Sperre: über `intern` (anderer Egress) `fail2ban-client` nutzen.

## 5. Phase A – Coolify-Zugriff auf PROD (in Umsetzung)

Zugriffsmodell A1: eigener Benutzer `coolify` (nur Key-Login), Mitglied der
Gruppe `docker`, `NOPASSWD: ALL` in sudoers, in `AllowUsers` aufgenommen.
Der Key wird in Coolify hinterlegt; Coolify bekommt damit Docker-/Root-Rechte
auf PROD. Eine spätere Einschränkung (sudo-Allowlist, `from=`) ist vorgesehen.

PROD bleibt vorerst unverändert; der Receiver-Pfad bleibt Fallback, bis die
TEST-Ressource in Coolify verifiziert ist.

## Status

| Punkt | Status |
|---|---|
| Coolify-Proxy | Custom (None), Warnung weg |
| Docs-App | deployed, healthy, `infra` 200 |
| Gitea-Host-Auflösung | `/etc/hosts` + systemd-Timer |
| PROD-Reboot | sauber, Dienste wieder grün |
| fail2ban | IP entsperrt, Zugriff wieder da |
| Coolify auf PROD | Phase A, Zugriff wird eingerichtet |
