# Phase 0 – Backup und Inventar (`servicetest`)

**Datum:** 08.12.2026, 02:17–02:22 CET
**Host:** `servicetest` (`62.83.133.82`)
**Bezug:** [ADR 0006](../adr/0006-consolidate-test-onto-prod-host.md) ·
[Runbook](../runbooks/consolidate-test-server.md) · Phase 0
**Status:** abgeschlossen. Keine laufenden Dienste wurden verändert.

## Ziel

Vollständige, geprüfte Sicherung der Plattform- und Testdaten vor dem Umzug nach `intern` und auf
den PROD-Host. Nur lesende Exporte; geschrieben wurde ausschließlich nach
`/root/migration-2026-12` (Modus `0700`).

## Artefakte

| Artefakt | Größe | SHA-256 (gekürzt) |
|---|---|---|
| `gitea-dump-2026-12-08.zip` | 67 MB | `12da4ae1…b3a5` |
| `gitea-data-2026-12-08.tgz` | 67 MB | `5fd33270…6dcc` |
| `coolify-data-2026-12-08.tgz` | 69 MB | `f6475d68…15e8` |
| `coolify-db-2026-12-08.sql.gz` | 1.8 MB | `373715a2…047f` |
| `uptime-kuma-2026-12-08.tgz` | 721 KB | `1902e380…2556` |
| `host-config-2026-12-08.tgz` | 35 KB | `2f73a734…53d9` |
| `inventory-2026-12-08.txt` | 11 KB | `778eee02…7136` |

Gesamt **205 MB** auf dem Server. Off-Host-Kopie als `phase0-bundle.tgz` (208 MB) im
Credentials-Bundle (`credentials/collected-2026-12-08/phase0/`, Modus `0700`).

## Prüfungen

| Prüfung | Ergebnis |
|---|---|
| `sha256sum -c SHA256SUMS` (lokal) | alle 12 Dateien **OK** |
| `gzip -t` (Coolify-Dump) | OK |
| `unzip -t` (Gitea-Dump) | OK |
| `tar tzf` – Coolify-Daten | 1.929 Einträge |
| `tar tzf` – Gitea-Daten | 946 Einträge |
| `tar tzf` – Host-Konfiguration | 215 Einträge |
| `tar tzf` – Uptime Kuma | 13 Einträge |
| Gitea-Dump-Struktur | `app.ini`, `gitea-db.sql`, 892 Repository-Einträge |
| **Postgres-Restore** in Wegwerf-Container | **83 Tabellen, 0 Fehler, 0 Warnungen** |

Der Restore-Test lief in einem isolierten `postgres:15-alpine`-Container ohne Portfreigabe und
wurde anschließend entfernt. Es wurden keine Live-Datenbanken angefasst.

## Enthalten

- Gitea: Repositories, Datenbank, Konfiguration, LFS/Avatare (Dump + Rohdaten-Tar als Fallback).
- Coolify: Postgres-Dump (83 Tabellen) plus Datenverzeichnis mit Quellen, Schlüsseln und
  Proxy-Zertifikaten.
- Uptime Kuma: SQLite-Datenbank und Uploads.
- Host: nginx-Konfiguration, Let's-Encrypt-Daten, systemd-Units, `/usr/local/sbin`, Cron,
  `sshd_config`, `/etc/hosts`, `/etc/fstab`.
- Inventar: Container, Images, Compose-Projekte, Volumes, Netze, Timer, Zertifikate,
  nginx-Routen, Paketversionen.

## Bewusst nicht gesichert

- **Sentry** – deaktiviert, nicht Teil der Migration.
- Docker-Images – reproduzierbar aus den Compose-/Build-Definitionen.
- Das **Coolify-Redis-Volume** – reiner Cache/Queue; wird beim Neuaufbau neu erzeugt.
- Laufende Container-Dateisysteme – nur die persistenten Daten unter `/data`.

## Hinweise

- Die Archive enthalten **Secrets** (Gitea-`app.ini`, Coolify-Schlüssel, TLS-Private-Keys,
  Deploy-Keys). Sie gehören ins Passwortmanager-/Offline-Bundle und nicht ins Repository.
- `host-config.err` enthält nur die erwarteten tar-Hinweise „Removing leading `/`".
- Der erste Lauf scheiterte, weil das Zielverzeichnis root-eigen war und die Schreibumleitung als
  `fadmin` lief; der zweite Lauf als `root` war vollständig erfolgreich.
- Die Daten wurden im laufenden Betrieb konsistent gesichert (`gitea dump`, `pg_dump`). Für den
  finalen Schnitt in Phase 4/7 wird zusätzlich ein konsistenter Snapshot mit gestoppten Diensten
  gezogen.

## Offen

- Ein vollständiger **Gitea-Restore** wird in Phase 2 auf `intern` verifiziert (Struktur und
  Integrität sind bereits geprüft).
- **Phase 1** benötigt Root-Zugang auf `intern` (derzeit nur `devuser`, kein `sudo`) und die
  Portweiterleitung 80/443 auf `192.168.16.10`.
