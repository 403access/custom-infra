---
sidebar_position: 6
title: Host- und Integrationsänderungen (TEST)
description: "Host- und Integrationsänderungen außerhalb des Repositories auf TEST."
---

# Host- und Integrationsänderungen (Test)

Diese Seite sammelt Änderungen **außerhalb des Repositories**, die bei der Migration des Testsystems
nötig waren. Einige davon sind in `setup.sh`/`00-preflight.sh` automatisiert, andere sind bewusste
manuelle Eingriffe. Sie sind testserver-spezifisch; vor einem weiteren Plattform-Rollout müssen sie
bewusst geprüft und wiederholt werden.

## Übersicht

| Änderung | Warum | Automatisiert? |
|---|---|---|
| `/etc/hosts`: `127.0.0.1 gitea` | Coolify prüft nach dem Klonen auf dem Host; der Docker-Name `gitea` löst dort nicht auf | `00-preflight.sh` ergänzt die Zeile |
| Gitea-Source: `refresh_token`-Marker + `expires_at` | Coolify verlangt beides für `isConnected()`; das Personal Access Token hat keinen OAuth-Refresh | `src/clients/coolify.ts` (`buildSourcePhp`) |
| root-SSH aus Docker-Bridges für Coolify | Coolify deployt per SSH auf den localhost; öffentliches root-Login bleibt aus | teilweise (manuelle sshd-/fail2ban-Regeln) |
| Coolify-API aktiviert, `production`-Environment | Anwendung/Envs per API anlegen | manuell (Admin-Einstellung) |
| Host-Dienste deaktiviert | Portal läuft jetzt in Containern | `systemctl disable --now` (manuell) |
| Alte Coolify-Compose-Service gestoppt | Rollback-Pfad zur ersten Migration | manuell |
| Portal-Backup auf neue App umgestellt | neuer Compose-Project-Name/Container | `backup-portal.sh` liest `coolify-application.json` |
| DNS-Verwaltung (Netcup) | Subdomains unter `servicetest` | manuell im Netcup-Zone; siehe [DNS und TLS](dns-tls) |

## 1. Host-Alias `gitea`

Coolify klont das Repository im Build-Container über `http://gitea:3000` (Docker-DNS). Die
anschließende Git-Validierung läuft jedoch auf dem Host, wo `gitea` nicht auflöst. Deshalb:

```text
127.0.0.1 gitea
```

in `/etc/hosts`. `00-preflight.sh` ergänzt die Zeile, falls sie fehlt. Prüfen:

```bash
getent hosts gitea          # -> 127.0.0.1
```

Hinweis: `/etc/hosts` kann bei einem Neuaufbau/Cloud-Init überschrieben werden. Dann den Alias
erneut setzen; ohne ihn schlägt der Coolify-Deploy mit
`Could not resolve host: gitea` fehl. Der Docker-Name bleibt für Container unverändert.

## 2. Gitea-Source mit Personal Access Token

Coolify speichert die Gitea-Source mit einem Personal Access Token. Die Modellprüfung
`GiteaApp::isConnected()` verlangt aber sowohl `access_token` als auch `refresh_token`;
`refreshGiteaToken()` würde ohne zukünftiges `expires_at` den OAuth-Refresh-Endpunkt aufrufen.

Der Provisioner (`buildSourcePhp` in `src/clients/coolify.ts`) setzt deshalb:

- `refresh_token` als verschlüsselten Marker (derselbe Token),
- `expires_at = time() + 315360000` (weit in der Zukunft).

Damit gilt die Source als verbunden, ohne dass ein OAuth-Refresh versucht wird. Prüfen, ohne Tokens
auszugeben:

```bash
docker exec coolify php artisan tinker --execute='
$g=\App\Models\GiteaApp::find(1);
echo "connected=".($g->isConnected()?"1":"0")." expires=".$g->expires_at."\n";
'
```

Wenn das Token jemals abläuft, `apply` erneut ausführen (neues Token) oder die Source neu verbinden.

## 3. SSH für Coolify (root, nur Docker-Bridges)

Coolify provisioniert den localhost per SSH. Öffentliches root-Login bleibt deaktiviert; root ist
**nur** aus den Docker-Bridges erlaubt:

```text
# /etc/ssh/sshd_config.d/99-coolify-root.conf
Match Address 172.18.0.0/16,172.19.0.0/16,172.20.0.0/16
    PermitRootLogin prohibit-password
    AllowUsers root fadmin
```

Zusätzlich:

- `/etc/fail2ban/jail.d/00-docker-ignore.local` ignoriert die Docker-Bereiche, damit
  fehlgeschlagene Verbindungen Coolify nicht aussperren.
- UFW erlaubt Port 22 aus `172.19.0.0/16` und `172.20.0.0/16`.
- Der menschliche Login bleibt `fadmin`; der Coolify-Server-Eintrag nutzt `root@172.19.0.1`.

Prüfen (vom Host aus, ohne Secrets auszugeben):

```bash
docker exec coolify ssh -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null \
  -i /var/www/html/storage/app/ssh/keys/ssh_key@<uuid> \
  root@172.19.0.1 'hostname; whoami'
```

Vor PROD bewerten: Das ist eine bewusste, auf die Docker-Bridges begrenzte root-Key-Verbindung. Der
im Repo vorgesehene eingeschränkte Deploy-User existiert auf den realen Hosts nicht.

## 4. Coolify-API und Environment

- `instance_settings.is_api_enabled = true`.
- Projekt `Platform`, Environment `production`.
- Das API-Token liegt unter `/data/.platform/`.

Ohne die API lassen sich Anwendungen/Envs nicht per `curl` verwalten. Ein privater Gitea-App-Typ
fehlt in der API; die Anwendung wurde deshalb über die Coolify-Modellschicht (wie der
Gitea-UI-Dialog) angelegt und die Envs anschließend per API.

## 5. Host-Dienste deaktiviert

```bash
systemctl disable --now mariadb php8.4-fpm \
  fischer-rechnung fischer-pruefer-zugferd fischer-pruefer-xrechnung
```

Daten unter `/var/lib/mysql`, `/srv/bestellportal` und `/var/lib/bestellportal` bleiben erhalten.
Rollback: siehe `docs/setup-report-2026-12-06.md` im Repository.

## 6. Alte Compose-Service und neue Anwendung

- Die erste Migration war ein Coolify-**Service** `khn9xjfzwbivbafi3itys3d9`. Er ist gestoppt und
  bleibt als Rollback-Pfad erhalten.
- Die laufende Anwendung ist `Fischer Portal (Git)` / `unybh02lltjm3wfy6eig3bh0`.
- State-Dateien: `coolify-service.json` (alt), `coolify-application.json` (neu). Das Portal-Backup
  bevorzugt die neue Datei.

Nur eine der beiden Instanzen darf gleichzeitig laufen, da beide dieselbe MariaDB- und
Datei-Ablage nutzen.

## 7. Backups

`portal-backup.timer` (täglich 02:45) liest `coolify-application.json`, findet den MariaDB-Container
über die Compose-Labels und schreibt nach `/var/backups/portal/<timestamp>/`:

- `db.sql.gz`
- `files.tar.gz`
- `service.tar.gz`
- `SHA256SUMS`

Der letzte Lauf wurde mit `sha256sum -c` geprüft. `BACKUP_REMOTE` ist noch leer.

## 8. DNS

Die DNS-Verwaltung liegt bei Netcup. `servicetest.richard-fischer.de` ist **keine delegierte Zone**;
Subdomains werden als Records in der Parent-Zone `richard-fischer.de` gepflegt. Die Wildcard
`*.richard-fischer.de` deckt Subdomains unter `servicetest` **nicht** ab. Die vorgesehene Variante
ist die Wildcard `*.servicetest…`; Details stehen in [Wildcard-DNS](dns-wildcard) und
[DNS und TLS](dns-tls).
