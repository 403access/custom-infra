---
sidebar_position: 18
title: "VPN und interner Zugriff unter macOS"
description: "Warum der WatchGuard-Client auf dem Apple-Silicon-Mac nicht funktioniert und wie der Zugriff auf *.intern.richard-fischer.de über natives OpenVPN und einen SSH-Tunnel hergestellt wird."
---

# VPN und interner Zugriff unter macOS

**Stand:** 08.12.2026 · **Workstation:** `omolnar`, macOS 27.2.1 (Build 26B131), Apple Silicon (arm64)
**VPN-Konto:** `omolnar` (AuthPoint-Push) · **Server:** `vpn.richard-fischer.de:444`

## Schnellstart

```bash
# 1) VPN starten (natives OpenVPN, nicht der WatchGuard-/OpenVPN-Connect-Client)
sudo /opt/homebrew/opt/openvpn/sbin/openvpn \
  --config ~/Downloads/wg-vpn/fischer-intern.ovpn
# Abfragen: macOS-Passwort, Auth-Username `omolnar`, VPN-Passwort, AuthPoint bestätigen
# Erfolg: "Initialization Sequence Completed", utun7 mit 10.111.1.2

# 2) VPN prüfen
ifconfig utun7 | grep "inet 10.111"                                  # 10.111.1.2
netstat -rn -f inet | grep 192.168.16                                # 10.111.1.1, utun7
dscacheutil -q host -a name intern.richard-fischer.de                # 192.168.16.10

# 3) intern per SSH (im VPN direkt, kein Tunnel nötig)
cd ~/Developer/fischer
ssh -i host-report/keys/intern_ed25519 \
  -o IdentitiesOnly=yes \
  -o UserKnownHostsFile=host-report/keys/intern_known_hosts \
  devuser@intern.richard-fischer.de

# Root-Kommandos auf intern:
# su -
```

Im VPN lösen `intern.richard-fischer.de` und `*.intern.richard-fischer.de` auf `192.168.16.10`
auf. Die Web-UIs (`gitea`, `coolify`, `uptime`, `infra`, `deploys`) laufen direkt über HTTPS;
ein SSH-Tunnel ist dafür nicht nötig. Außerhalb des VPN den SSH-Tunnel verwenden (Abschnitt
„Lösung 2“) oder – wenn der öffentliche SSH-Port 22 am Edge gesperrt ist – PROD als Ausweich-Hop.

## Kurzfassung

| Punkt | Ergebnis |
|---|---|
| WatchGuard-Client aus der IT-Anleitung (12.10) | **nicht nutzbar** – bringt Tunnelblick-kexts von 2009 mit, die auf Apple Silicon nicht laden |
| WatchGuard-Client 2026.2.2 (aktuell) | **nicht nutzbar** – Haupt-App universal, aber mitgeliefertes `openvpn` ist x86_64-only (Rosetta fehlt); zusätzlich scheitert schon der HTTPS-Login am Firebox-Zertifikat |
| Firebox-Zertifikat | selbstsigniert (`CN=Fireware web CA`), **kein SAN** → macOS 27 lehnt HTTPS ab (`NSURLErrorServerCertificateUntrusted`, -1202) |
| Funktionierende Einwahl | **natives OpenVPN 2.7.10 (Homebrew)** mit dem vom Firebox geladenen `client.ovpn` (`dev tun`, `proto tcp`) |
| VPN-Interface | `utun7`, Adresse `10.111.1.2/24`, Gateway `10.111.1.1` |
| Interne Namensauflösung | DNS `192.168.13.116` löst `*.intern.richard-fischer.de` → `192.168.16.10` auf |
| Erreichbarkeit aus LAN/VPN | HTTPS (443) mit Let’s-Encrypt-Zertifikat; Port 80 öffentlich nur für ACME plus Redirect |
| Web-UIs | `https://gitea|coolify|uptime|infra|deploys.intern.richard-fischer.de` |

**Ergebnis (09.12.2026):** VPN und Webzugriff laufen. Die UIs sind per HTTPS mit einem
Let’s-Encrypt-Zertifikat erreichbar (HTTP-01), Port 80 ist öffentlich nur für ACME offen, 443
bleibt intern. Der frühere SSH-Port-80-Tunnel ist nicht mehr nötig.

## HTTPS-Endzustand (09.12.2026)

- **Zertifikat:** `intern-platform` (Let’s Encrypt, HTTP-01), SANs für `gitea`, `coolify`,
  `uptime`, `infra`, `deploys`; gültig bis **08.03.2027**. Erneuerung über `certbot.timer`.
- **Port 80 (öffentlich):** nur `/.well-known/acme-challenge/`, alles andere `301` auf HTTPS.
  Die ACME-URL antwortet von außen mit `404` (nginx erreichbar, Token fehlt) — Erneuerung geht.
- **Port 443 (intern):** TLS 1.2/1.3, Zugriff per nginx-ACL nur aus `127.0.0.1`, `10/8`,
  `172.16/12`, `192.168/16`. Nach außen ist 443 **nicht** weitergeleitet.
- **ufw auf `intern`:** `80/tcp` und `443/tcp` erlaubt (die alte Einschränkung auf
  `192.168.16.0/24` ist damit überholt).
- **Einrichtung:** `host-report/setup-intern-tls.sh` (Phase A: Webroot/ACME, Phase B: 443 +
  Redirect). Backups der Vhosts als `*.bak-<Zeitstempel>`.
- **Noch offen:** Gitea `ROOT_URL` und Coolify-FQDN auf `https://` umstellen, damit die Apps
  absolute Links korrekt erzeugen.

## Symptome

1. Im WatchGuard-Client (Server korrekt `vpn.richard-fischer.de:444`, Benutzer `omolnar`) kommt sofort
   `Connection failed, please check your server IP or network`.
2. Es wird nie eine `client.ovpn` angelegt (`~/Library/WatchGuard/Mobile VPN/` bleibt leer) – der Fehler
   passiert also **vor** der Anmeldung, beim HTTPS-Login.
3. Ein Test mit `NSURLSession` gegen den Logon-Endpunkt liefert:
   `NSURLErrorDomain code=-1202 – The certificate for this server is invalid`.

## Ursachen

### 1. Alter Client aus der Anleitung (12.10)

`WG-MVPN-SSL_12_10.exe` ist der Windows-Client. Das macOS-Paket derselben Version
(`WG-MVPN-SSL_12_10.dmg`) enthält `tun.kext`/`tap.kext` (Tunnelblick-Build 2780, 2009).
Kernel-Extensions lassen sich auf Apple Silicon nicht laden – der Client kann kein Tunnel-Device öffnen.

### 2. Aktueller Client 2026.2.2

Download: `https://cdn.watchguard.com/SoftwareCenter/Files/MUVPN_SSL/2026_2_2/WG-MVPN-SSL_2026_2_2.dmg`
(SHA-1 `ac7cd608223f89d10f1463930c2a1475035ab0bd`, entspricht der WatchGuard-Downloadseite).

- Haupt-Binary: `x86_64 arm64` (universal) – startet nativ.
- `Contents/Resources/openvpn`: **nur `x86_64`**. Rosetta ist auf diesem Mac nicht installiert
  (`arch -x86_64 /usr/bin/true` → `Bad CPU type in executable`). WatchGuard beschreibt genau das in
  KB 000042892 („macOS 27 / Apple Silicon / Rosetta“).
- Das Paket installiert weiterhin die alten `tun.kext`/`tap.kext` nach `/Library/Extensions` (wirkungslos).

### 3. Firebox-Zertifikat ohne SAN

Der SSL-VPN-Port 444 präsentiert das Fireware-Web-CA-Zertifikat selbst:

```
subject = issuer = O=WatchGuard, OU=Fireware, CN=Fireware web CA
SHA-256 = 7D:CD:1C:6C:61:5A:33:98:7E:FC:C9:D0:FA:DB:C7:34:
          07:BC:2C:A1:23:FB:18:AC:2A:AD:EF:71:49:03:FA:9B
gültig  = 26.02.2023 – 25.03.2033
CA:TRUE, kein subjectAltName
```

macOS akzeptiert für HTTPS nur Zertifikate mit passendem SAN. Auch nach dem Import in den
Schlüsselbund bleibt `security verify-cert` bei **„Host name mismatch“** – „Immer vertrauen“ im
Client-Dialog ändert daran nichts. WatchGuard empfiehlt dafür ein CA-signiertes Zertifikat mit
passendem Hostnamen (KB 000024231).

### 4. Trust-Einstellungen per CLI wirkungslos (macOS 27)

`security add-trusted-cert` (User-Domain, Admin-Domain, auch als root/Terminal) liefert `rc=0`,
setzt aber **keine** Trust-Settings (`security dump-trust-settings` → `Number of trust settings: 0`).
Ein Testzertifikat verhält sich identisch. Der Weg über die Kommandozeile ist auf diesem System
also keine Lösung – und er würde das SAN-Problem ohnehin nicht beheben.

## Lösung 1 – VPN mit nativem OpenVPN

OpenVPN prüft nur die im Profil eingebettete CA (kein Hostname-/SAN-Check) und läuft nativ auf arm64.

### Profil vom Firebox holen

Der Download braucht eine angemeldete Session (ohne Cookie: `403 Your account is not authorized`,
mit Cookie und falschem Dateinamen: `404`). Ablauf:

```bash
BASE="https://vpn.richard-fischer.de:444/"
JAR="$HOME/Downloads/wg-vpn/cookies.txt"

# 1) Logon (löst AuthPoint-Push aus; logon_status=1 = MFA-Schritt nicht abgeschlossen,
#    der Download funktionierte mit dem Session-Cookie dennoch)
curl -sk -c "$JAR" -b "$JAR" -G \
  --data-urlencode "fw_username=omolnar" \
  --data-urlencode "fw_password=<VPN-Passwort>" \
  --data "action=sslvpn_logon" --data "style=fw_logon_progress.xsl" \
  --data "fw_logon_type=logon" --data "fw_domain=AuthPoint" \
  "$BASE"

# 2) Profil laden (client.tgz gibt es auf diesem Firebox nicht → 404)
curl -sk -b "$JAR" -G \
  --data "action=sslvpn_download" --data "filename=client.ovpn" \
  --data "fw_username=omolnar" \
  -o "$HOME/Downloads/wg-vpn/client.ovpn" "$BASE"
```

`client.wgssl` (3,3 kB) wird ebenfalls ausgeliefert, `client.ovpn` (4,8 kB) ist die nutzbare Variante.
Das Profil enthält CA, Client-Zertifikat und **privaten Schlüssel** → `chmod 600` (siehe Sicherheit).
Fertiges Hilfsskript: `wg-fetch.sh` im Projektordner.

### Profil anpassen

Das Originalprofil enthält `redirect-gateway def1` (Full Tunnel) und `auth-user-pass`.
Für den Betrieb hier wurde `~/Downloads/wg-vpn/fischer-intern.ovpn` erzeugt:

```
data-ciphers AES-256-CBC          # Server kann nur AES-256-CBC; OpenVPN 2.7 verhandelt sonst nicht
pull-filter ignore "block-outside-dns"   # Windows-Option, unter macOS unbekannt
```

Der Push des Servers:

```
PUSH_REPLY,redirect-gateway def1,block-outside-dns,
  dhcp-option DOMAIN rf.int,
  dhcp-option DNS 192.168.13.116, dhcp-option DNS 8.8.8.8,
  route-gateway 10.111.1.1, topology subnet,
  ping 10, ping-restart 60, ifconfig 10.111.1.2 255.255.255.0, peer-id 0
```

Hinweis: `redirect-gateway def1` steht auch **lokal** im Profil, deshalb ist der Tunnel ein
Full Tunnel (`0/1` und `128.0/1` über `utun7`); der Push-Filter entfernt nur die gepushte Variante.
Wer Split-Tunnel will, muss die lokale Zeile `redirect-gateway def1` aus dem Profil löschen und
`route 192.168.16.0 255.255.255.0` ergänzen.

### Starten

```bash
brew install openvpn
sudo /opt/homebrew/opt/openvpn/sbin/openvpn --config ~/Downloads/wg-vpn/fischer-intern.ovpn
# Abfragen: Mac-Passwort (sudo), Auth Username (omolnar), VPN-Passwort, dann AuthPoint bestätigen
```

Erfolg: `Initialization Sequence Completed`, `Opened utun device utun7`, `Using peer cipher 'AES-256-CBC'`.
OpenVPN cached die Zugangsdaten im Speicher (Warnung „may cache passwords“), damit Reconnects
nicht erneut nach Passwort/Push fragen; `auth-nocache` wurde bewusst entfernt.

## Lösung 2 – SSH-Port-80-Workaround (obsolet seit 09.12.2026)

Der folgende Weg war nur nötig, solange 80/443 aus LAN/VPN gesperrt waren. Seit HTTPS mit
Let’s-Encrypt-Zertifikat läuft, ist er reiner Fallback (z. B. wenn 443 einmal nicht erreichbar ist).

```bash
sudo ssh -N -L 127.0.0.1:80:192.168.16.10:80 \
  -i host-report/keys/intern_ed25519 \
  -o IdentitiesOnly=yes \
  -o UserKnownHostsFile=host-report/keys/intern_known_hosts \
  -o StrictHostKeyChecking=yes -o ExitOnForwardFailure=yes \
  devuser@intern.richard-fischer.de
```

Bindung auf **Port 80** ist nötig, weil die Anwendungen absolute URLs ohne Port ausliefern
(`Location: http://coolify.intern.richard-fischer.de/login`, Gitea-`ROOT_URL`).

Damit die Namen auf den lokalen Tunnel zeigen, steht in `/etc/hosts`:

```
# --- Fischer intern platform (SSH tunnel to 192.168.16.10) ---
127.0.0.1 gitea.intern.richard-fischer.de
127.0.0.1 deploys.intern.richard-fischer.de
127.0.0.1 infra.intern.richard-fischer.de
127.0.0.1 coolify.intern.richard-fischer.de
127.0.0.1 uptime.intern.richard-fischer.de
127.0.0.1 team.intern.richard-fischer.de
127.0.0.1 h.intern.richard-fischer.de
# --- end Fischer ---
```

Sicherung vor der Änderung: `/etc/hosts.bak-fischer`. `intern.richard-fischer.de` (SSH-Ziel) bleibt
unverändert – der Wildcard betrifft nur die Subdomains unter `*.intern`.

Der Tunnelstart ist in `connect-intern-tunnel.command` zusammengefasst (prüft vorher, ob Port 80
schon belegt ist); die `/etc/hosts`-Einträge werden einmalig gesetzt.

## Zugriff aus dem Büro-LAN (ufw-Regel + HTTPS)

Rückmeldung aus dem Büro: „`gitea.intern.richard-fischer.de` nicht erreichbar“. DNS, Routing und
Firebox sind in Ordnung — die Ursache ist die **lokale Firewall auf `intern`**:

- `ping` vom Büro-PC (`192.168.13.108`) → `192.168.16.10`, 0 ms, 4/4.
- `Test-NetConnection`: Port 22 ✅, 2222 ✅, 80 ❌, 443 ❌, 8099 ❌.
- `nft list ruleset` auf `intern`: `chain INPUT` mit `policy drop`; in `ufw-user-input` steht
  `ip saddr 192.168.16.0/24 tcp dport 80 accept` — also **Port 80 nur aus dem Server-Subnetz**.
  Für 443 existiert keine Regel, 8099 ist nur aus `172.16.0.0/12` (Docker) erlaubt.
- Port 2222 funktioniert, weil Docker ihn per DNAT in einen Container weiterleitet (an ufw vorbei).
- Lokale Tests auf dem Server (`curl http://192.168.16.10/`) laufen über `lo` und werden von
  `iifname "lo" accept` durchgelassen — sie beweisen nichts über den externen Zugriff.

Damit ist auch der VPN-Fall erklärt: `10.111.1.2` liegt nicht in `192.168.16.0/24` → Port 80 blockiert.

**Fix auf `intern` (root):**

```bash
export PATH=/usr/sbin:/sbin:/usr/bin:/bin
ufw allow 80/tcp
ufw allow 443/tcp
ufw reload
ufw status verbose
```

Zusätzlich prüfen, ob der `ufw`-Dienst dauerhaft läuft (`systemctl status ufw`,
`systemctl enable --now ufw`): Die Regeln waren geladen, obwohl der Dienst `inactive/dead` meldete.

**HTTPS** bleibt ein separates Thema: 443 ist danach erlaubt, aber nginx hat weiterhin kein
`listen 443 ssl` und kein Zertifikat (siehe `phase3-tls.sh`). Bis dahin funktionieren die UIs
aus LAN und VPN über `http://`.

**Dauerhaft** ist TLS auf `intern` vorgesehen (`host-report/phase3-tls.sh`): 80/443 vom Edge auf
`192.168.16.10` weiterleiten und per `certbot --nginx` ein Zertifikat für die vier Namen ausstellen.
Ohne Portweiterleitung geht stattdessen DNS-01 (Netcup-API) und rein internes `listen 443 ssl`.
Beides ist Admin-Aufgabe (Firebox bzw. Netcup).

Für VPN-Clients gilt dasselbe: Sie sind nicht in `192.168.16.0/24`, deshalb greift die
ufw-Einschränkung auch dort. Mit `ufw allow 80/tcp` funktioniert der Zugriff ohne Tunnel.

## Dateien und Skripte

Pfade relativ zum Arbeitsverzeichnis `/Users/olivermolnar/Developer/fischer`.

| Pfad | Zweck |
|---|---|
| `~/Downloads/wg-vpn/client.ovpn` | Originalprofil vom Firebox (`0600`) |
| `~/Downloads/wg-vpn/fischer-intern.ovpn` | angepasstes Profil für OpenVPN 2.7 (`0600`) |
| `~/Downloads/wg-vpn/cookies.txt` | Session-Cookie des Logons (`0600`) |
| `~/Downloads/wg-vpn/logon.xml` | Antwort des Logon-Endpunkts (Diagnose) |
| `wg-fetch.sh` (Projektordner) | Profil holen (Passwortabfrage im Terminal, kein Echo) |
| `connect-intern-tunnel.command` | SSH-Portweiterleitung 80 starten |
| `/etc/hosts.bak-fischer` | Sicherung der hosts-Datei vor der Änderung |

## Prüfen

```bash
ifconfig utun7 | grep "inet 10.111"                 # 10.111.1.2
netstat -rn -f inet | grep 192.168.16                # -> 10.111.1.1, utun7
dig +short @192.168.13.116 gitea.intern.richard-fischer.de   # 192.168.16.10
curl -s -o /dev/null -w '%{http_code}\n' http://gitea.intern.richard-fischer.de/   # 200
```

## Nach einem Neustart

1. VPN starten: `sudo /opt/homebrew/opt/openvpn/sbin/openvpn --config ~/Downloads/wg-vpn/fischer-intern.ovpn`
   (Mac-Passwort, `omolnar`, VPN-Passwort, AuthPoint).
2. Tunnel starten: `~/Developer/fischer/connect-intern-tunnel.command` (Mac-Passwort).
3. Danach die UIs wie oben öffnen.

## Sicherheit

- `client.ovpn` enthält den privaten Client-Schlüssel des Firebox-Profils → `0600`, nicht ins Repo,
  nicht weitergeben. Das Profil gilt für alle Benutzer desselben Firebox; der Zugang wird über
  Benutzername/Passwort + AuthPoint geprüft.
- Der OpenVPN-Prozess läuft als root und hält die Zugangsdaten im RAM (kein `auth-nocache`).
  Nach dem Abmelden Prozess beenden (Ctrl+C im Terminalfenster).
- Der SSH-Tunnel läuft als root, weil Port 80 gebunden wird. Der Schlüssel
  `host-report/keys/intern_ed25519` ist der Entwicklerzugang – nicht weitergeben.
- Der Firebox-Trust-Eintrag hat nichts mit dem Betrieb zu tun: Die Importe in Login-/System-Keychain
  wurden wieder entfernt; das Testzertifikat ebenfalls.

## Rückbau

```bash
# Tunnel/VPN beenden
sudo pkill -f "127.0.0.1:80:192.168.16.10:80"
sudo pkill -f fischer-intern.ovpn

# Namensauflösung zurücksetzen
sudo cp /etc/hosts.bak-fischer /etc/hosts

# optional: nativen Client wieder entfernen
brew uninstall openvpn
# WatchGuard-App deinstallieren: /Applications/WatchGuard/Uninstall WG SSL VPN.app
```

## Offene Punkte (Admin)

1. **ufw auf `intern`:** `ufw allow 80/tcp` und `ufw allow 443/tcp` (aktuell ist 80 nur aus
   `192.168.16.0/24` erlaubt, 443 gar nicht). Danach ist der SSH-Port-80-Workaround nicht mehr nötig.
   Zusätzlich prüfen, warum `ufw.service` `inactive/dead` meldet, obwohl die Regeln geladen sind
   (`systemctl enable --now ufw`).
2. **Serverzertifikat:** CA-signiertes Zertifikat mit SAN `vpn.richard-fischer.de` auf dem Firebox
   installieren (WatchGuard KB 000024231). Danach funktioniert auch der offizielle macOS-Client
   wieder – zusammen mit installiertem Rosetta.
3. **Split-DNS:** `*.intern.richard-fischer.de` → `192.168.16.10` ist im internen DNS vorhanden
   (`192.168.13.116`), aber nicht an VPN-Clients ausgeliefert; macOS bekommt die DNS-Optionen von
   OpenVPN ohne Up-Script ohnehin nicht gesetzt.
4. **HTTPS im Büro-LAN:** Der öffentliche Wildcard `*.intern.richard-fischer.de → 185.46.129.177`
   ist gesetzt, aber 80/443 sind am Edge nicht weitergeleitet; intern fehlt `listen 443` samt
   Zertifikat. Zusätzlich erlaubt ufw auf `intern` Port 80 nur aus `192.168.16.0/24` und 443 gar
   nicht (siehe oben). Nötig: `ufw allow 80/tcp` und `443/tcp`, TLS in nginx (Portweiterleitung +
   certbot, siehe `phase3-tls.sh`) oder DNS-01.
