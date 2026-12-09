---
sidebar_position: 17
title: "Agent-Zugang: Git, PRs und Skills"
description: "Wie Agenten (und Menschen) auf Gitea zugreifen, Branches pushen, Pull Requests öffnen und ihre Anweisungen/Skills aktuell halten."
---

# Agent-Zugang: Git, PRs und Skills

Nach der Migration liegt die Plattform auf `intern`; TEST und PROD laufen auf dem
PROD-Host. Öffentlich erreichbar ist nur SSH. Gitea/Coolify-Web-UI und die
Gitea-HTTP-API gehen über einen SSH-Tunnel oder VPN.

## Voraussetzungen

- SSH-Key für `devuser@intern` (lokal z. B. `host-report/keys/intern_ed25519`
  plus `intern_known_hosts`).
- Gitea-Token: `~/.config/gitea/intern-token` (Modus `0600`), Scope
  `write:repository` (und `read:user`).
- PR-Helfer: `deploy/ops/gitea-pr.sh` (im Repo) bzw. `host-report/gitea-pr.sh`.
- Token/Keys niemals committen; nach Weitergabe rotieren.

## VPN (macOS)

```bash
sudo /opt/homebrew/opt/openvpn/sbin/openvpn \
  --config ~/Downloads/wg-vpn/fischer-intern.ovpn
# macOS-Passwort, Auth-Username `omolnar`, VPN-Passwort, AuthPoint bestätigen
```

Im VPN lösen `intern.richard-fischer.de` und `*.intern.richard-fischer.de` auf `192.168.16.10`
auf; SSH auf intern:

```bash
cd ~/Developer/fischer
ssh -i host-report/keys/intern_ed25519 \
  -o IdentitiesOnly=yes \
  -o UserKnownHostsFile=host-report/keys/intern_known_hosts \
  devuser@intern.richard-fischer.de
```

Root-Kommandos auf intern laufen über `su -` (devuser hat kein sudo). Außerhalb des VPN den
SSH-Tunnel auf `127.0.0.1:13000` verwenden (Abschnitt A). Ist der öffentliche SSH-Port 22 am Edge
gesperrt, PROD (`root-service`) als Ausweich-Hop nutzen: dort Befehle ausführen, denn PROD erlaubt
kein TCP-Forwarding.

## Git-Zugriff

### A) HTTP mit Token über den Tunnel (empfohlen für Agenten)

```bash
ssh -N -L 127.0.0.1:13000:127.0.0.1:3000 devuser@intern.richard-fischer.de

TOKEN="$(cat ~/.config/gitea/intern-token)"
git clone "http://oauth2:$TOKEN@127.0.0.1:13000/Richard-Fischer/fischer-portal.git"
cd fischer-portal
git remote set-url origin \
  "http://oauth2:$TOKEN@127.0.0.1:13000/Richard-Fischer/fischer-portal.git"
```

Das Token steckt nur in der lokalen Remote-URL, nicht im Repository.

### B) SSH über den Jump-Host (Mensch mit Gitea-SSH-Key)

`~/.ssh/config`:

```sshconfig
Host intern
  HostName intern.richard-fischer.de
  User devuser
  IdentityFile ~/.ssh/intern_ed25519

Host gitea.intern.richard-fischer.de
  User git
  Port 2222
  ProxyJump intern
```

Dann:

```bash
git clone ssh://git@gitea.intern.richard-fischer.de:2222/Richard-Fischer/fischer-portal.git
```

Voraussetzung: Der eigene Public Key ist im Gitea-Konto hinterlegt.

## Branches und Deploy-Flow

- `develop` = TEST: Push → Receiver → Build auf PROD → Coolify-Service →
  `https://servicetest.richard-fischer.de`.
- PR nach `develop` erzeugt eine isolierte Preview
  `https://pr-<ID>.servicetest.richard-fischer.de`
  (siehe [PR-Vorschauen](previews)).
- `main` = PROD: PR/Merge → Receiver → Build → Coolify-Service →
  `https://service.richard-fischer.de`.
- Keine direkten Pushes nach `main`; `develop` ist direkt pushbar (TEST).

## Pull Requests öffnen

Der Helfer öffnet den Tunnel selbst, liest den Token und ruft die Gitea-API auf:

```bash
export INTERN_KEY=/pfad/zu/intern_ed25519
export INTERN_KNOWN_HOSTS=/pfad/zu/intern_known_hosts

deploy/ops/gitea-pr.sh version
deploy/ops/gitea-pr.sh whoami
deploy/ops/gitea-pr.sh repos
deploy/ops/gitea-pr.sh pr-list  Richard-Fischer/fischer-portal
deploy/ops/gitea-pr.sh pr-create Richard-Fischer/fischer-portal \
  feature/x develop "Titel" "Body"
```

Raw API (gleicher Tunnel, Port `13000`):

```bash
curl -sS -X POST \
  -H "Authorization: token $GITEA_TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"title":"...","head":"feature/x","base":"develop","body":"..."}' \
  http://127.0.0.1:13000/api/v1/repos/Richard-Fischer/fischer-portal/pulls
```

Alternativ die Gitea-CLI `tea` gegen `http://127.0.0.1:13000`.

## Skills und Agenten-Anweisungen aktuell halten

Drei Orte gehören zusammen:

1. **Repo-Regeln:** `custom-infra/CLAUDE.md` (committet) – Deployment-Vertrag,
   Doku- und Commit-Regeln.
2. **Doku:** `docs-site/docs/operations/…` (diese Seite, Runbooks) ist die Quelle
   der Wahrheit. Bei Änderungen an Hosts/Ports/Tokens/PR-Flow hier und im Runbook
   aktualisieren.
3. **Lokale Agent-Skills/-Konfiguration:** `~/.config/opencode/` (nicht im Repo)
   bzw. projektspezifische `.opencode/`-Skills. Gitea/PR-Skills müssen kennen:
   intern-URL, Tunnel-Port `13000`, Token-Pfad, Helfer `deploy/ops/gitea-pr.sh`.

Bei Änderungen alle drei in einem Schritt anpassen, damit Agenten nicht mit
veralteten URLs oder Tokens arbeiten.

## Sicherheit

- Token/Keys niemals committen; Token-Datei `0600`.
- Token nach Migration/Weitergabe rotieren.
- Keine echten Kunden- oder Produktionsdaten in TEST/Previews.
- `main` nur über Pull Request; Force-Push ist deaktiviert.

## Fehlerbehebung

| Symptom | Ursache / Lösung |
|---|---|
| `Could not resolve host: intern…` | Lokaler DNS-Cache; `/etc/hosts`-Eintrag oder Cache leeren. |
| `401 Unauthorized` | Token-Scope/Datei prüfen (`write:repository`). |
| `Permission denied (publickey)` | Falscher Key für Gitea-SSH; HTTP+Token verwenden. |
| Tunnel-Port belegt | `GITEA_LOCAL_PORT` ändern oder `gitea-pr.sh tunnel-stop`. |

## Verwandte Seiten

- [PR-Vorschauen](previews)
- [Produktion (PROD)](production)
- [Cheatsheet](cheatsheet)
