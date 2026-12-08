---
sidebar_position: 6
title: "0006 – Test neben PROD, Plattform nach intern"
description: "ADR 0006: Testsystem auf den PROD-Host konsolidieren, Plattform nach intern, servicetest stilllegen."
---

# ADR 0006 – Testbetrieb neben PROD, Plattform nach intern

## Status
Akzeptiert am 08.12.2026; Phase 0–5 (Plattform, Zugriff, PR-Pfad, Deploy-Pfad, TEST-Stack)
umgesetzt. TEST und PROD laufen als Coolify-Services (Build auf PROD, lokale
Registry, Coolify-Tracking), Cutover erledigt; `servicetest` mit DNS/TLS live und
der alte VPS stillgelegt; Previews (receiver-basiert) inkl. Cleanup verifiziert.
Offen: echter Push-Webhook und VPN/Split-DNS/Netcup-Aufräumen.

## Kontext
Aktuell betreibt `servicetest` (netcup VPS 500, 2 vCPU / 4 GiB) die gesamte Plattform **und** das
Testsystem: Gitea, Coolify, Uptime Kuma, die Dokumentationsseite, den PROD-Deploy-Receiver und den
TEST-Portal-Stack. Der Host ist damit überlastet; am 07.12.2026 haben OOM-Kills (`node`, `gitea`,
`java`, `systemd`) zu einem Neustart geführt. Gleichzeitig ist `intern.richard-fischer.de`
(Proxmox-VM, 2 vCPU / 8 GiB) weitgehend ungenutzt.

Gefordert ist:
- Testbetrieb direkt **neben** PROD statt auf einem eigenen Server,
- Umzug der Plattform inklusive aller Git-Repositories auf `intern`,
- Stilllegung von `servicetest`,
- öffentlich erreichbar bleibt nur SSH (22); Weboberflächen laufen über VPN oder SSH-Tunnel.

## Entscheidung

1. **Plattform nach intern.** Gitea (Repositories, Organisationen, Benutzer, Webhooks,
   Deploy-Keys), Coolify, Uptime Kuma, die Dokumentationsseite und der Deploy-Receiver laufen
   künftig auf `intern.richard-fischer.de`.
2. **TEST neben PROD.** Das TEST-Portal läuft als eigener Docker-Compose-Stack auf dem
   PROD-Host, getrennt von PROD durch eigenes Compose-Projekt, eigene Datenbank, eigene Volumes,
   eigenes Netz, eigenen Port und eigenes TLS.
3. **Builds auf dem PROD-Host.** Container-Images werden auf dem leistungsfähigeren PROD-Host
   gebaut, nicht mehr auf `servicetest`.
4. **`servicetest` wird stillgelegt**, sobald DNS, Zertifikate, Webhooks, Backups und der
   Deploy-Pfad nicht mehr von ihm abhängen.
5. **Sentry bleibt deaktiviert** und ist nicht Teil der Migration.
6. **Öffentlich nur SSH.** Port 22 bleibt der einzige öffentliche Zugang. Die Weboberflächen
   (Gitea, Coolify, Uptime Kuma, Doku) sind über VPN oder SSH-Portweiterleitung erreichbar. Git
   läuft über SSH; Giteas SSH-Port 2222 wird über den vorhandenen SSH-Zugang als Jump-Host
   erreicht. Es gibt kein öffentliches 80/443 und kein öffentliches Let's Encrypt.

## Konsequenzen

**Positiv**
- Kein öffentliches Web; die Angriffsfläche bleibt auf SSH beschränkt.
- Ein Host weniger; keine 4-GiB-Maschine mehr, die die gesamte Plattform und Builds tragen muss.
- TEST und PROD liegen räumlich und netzwerktechnisch nah beieinander; Builds und Deploys werden
  kürzer.
- `intern` hat mehr RAM und eine größere Platte als `servicetest`.

**Negativ / Risiken**
- TEST und PROD teilen sich auf dem PROD-Host Kernel und Docker-Daemon. Ein Fehler oder eine
  Kompromittierung im TEST-Stack kann PROD theoretisch beeinflussen.
- Builds sind „noisy neighbours“ und konkurrieren mit PROD um CPU und RAM.
- Das bisherige Prinzip „PROD baut nie auf PROD“ wird bewusst abgeschwächt.
- `intern` bleibt hinter NAT; Weboberflächen sind ohne VPN oder SSH-Tunnel nicht erreichbar.
- Entwickler benötigen SSH-Zugang zu `intern`; Gitea-SSH läuft über einen Jump-Host.
- Es gibt kein öffentliches TLS; VPN-Clients nutzen HTTP oder eine interne PKI.

**Mitigationen**
- Strikt getrennte Compose-Projekte, Datenbanken, Volumes, Netze, Secrets, Ports und Zertifikate;
  keine gemeinsamen Docker-Netze mit PROD.
- Ausschließlich synthetische Testdaten; keine PROD-Daten und keine PROD-Secrets auf TEST.
- Harte Ressourcenlimits (`mem_limit`, `cpus`), Builds in einem systemd-Scope mit
  `MemoryMax`/`CPUQuota`, Build-Concurrency 1.
- Swap auf dem PROD-Host ergänzen; Kapazität beobachten und bei Bedarf RAM erhöhen.
- Builds ohne Docker-Socket, ohne `--privileged`; Image-Digest vor dem PROD-Rollout prüfen.
- Neuer, dedizierter Deploy-Key `intern → PROD`; der alte Key
  `fischer-prod-deploy@servicetest` wird nach dem Cutover entfernt.
- HMAC-Secret, Tokens und Deploy-Keys nach der Migration rotieren.

## Bezug
- Löst [ADR 0002](separate-dev-prod) **teilweise** ab: Die Umgebungen bleiben getrennt,
  aber das Testsystem liegt nicht mehr auf einem eigenen Server und Builds laufen auf dem
  PROD-Host.
- [ADR 0004](self-hosted-sentry) bleibt unverändert: Sentry ist deaktiviert und wird nicht
  migriert.
- Umsetzung: [Runbook „Testserver zusammenführen“](../operations/migration-test-consolidation).
