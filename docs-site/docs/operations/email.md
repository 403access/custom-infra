---
sidebar_position: 8
title: E-Mail / SMTP
description: "SMTP nur für Gitea, Uptime Kuma und Coolify aktivieren – ohne systemweiten Mailserver."
---

# E-Mail / SMTP

Die Plattform nutzt SMTP nur für drei Dienste:

| Dienst | Verwendung |
|---|---|
| **Gitea** | Passwort-Reset, Benachrichtigungen, Testmail |
| **Uptime Kuma** | Alarm-Mails bei Monitor-Ausfällen |
| **Coolify** | Einladungen, Passwort-Reset, Instanz-Testmail |

Es wird **kein** systemweiter Mailserver (Postfix, Exim, …) installiert und **kein** SMTP-Port
geöffnet. Die Dienste sprechen den SMTP-Server direkt mit den hinterlegten Zugangsdaten an.
Sentry bleibt außen vor (auf TEST und PROD derzeit deaktiviert).

## Aktivieren

Auf dem TEST-Server im Plattform-Verzeichnis (`/opt/platform`):

```bash
sudo bash deploy/ops/configure-smtp.sh --env dev --user platform@richard-fischer.de
```

Das Skript fragt das Passwort verborgen ab. Beim ersten Lauf fragt es zusätzlich nach dem
SMTP-Host; danach werden Host, Port und TLS aus der Umgebungsdatei übernommen.

Für einen Provider mit expliziten Werten:

```bash
sudo bash deploy/ops/configure-smtp.sh --env dev \
  --user platform@richard-fischer.de \
  --host smtp.example.com --port 587 --tls starttls \
  --from platform@richard-fischer.de \
  --alert-to ops@richard-fischer.de
```

| Option | Bedeutung |
|---|---|
| `--env dev\|prod` | Umgebung; die Plattformdienste laufen auf `dev` |
| `--user` / `--username` | SMTP-Anmeldung, in der Regel die Mailadresse |
| `--host`, `--port`, `--tls` | SMTP-Server; `--tls` ist `none`, `starttls` oder `tls` |
| `--from`, `--from-name` | Absender (Default: `--user`) |
| `--alert-to` | Empfänger der Kuma-Alarme (Default: `--user`) |
| `--password-stdin` | Passwort aus stdin, z. B. aus einem Passwortmanager |
| `--service all\|gitea\|kuma\|coolify` | nur einen Dienst konfigurieren |
| `--test` | vor dem Schreiben eine Testmail über den Provider senden |
| `--dry-run` | nur anzeigen, was geändert würde |

Das Passwort wird **nie** als Kommandozeilenargument übergeben. Beispiele:

```bash
# Passwort aus einer Datei (Datei danach löschen)
sudo bash deploy/ops/configure-smtp.sh --env dev --user platform@example.com \
  --password-stdin < /root/smtp-password.txt

# Erst Verbindung und Zugangsdaten prüfen
sudo bash deploy/ops/configure-smtp.sh --env dev --user platform@example.com --test
```

## Was das Skript ändert

1. `config/environments/<env>.env` (Modus `0600`): `SMTP_HOST`, `SMTP_PORT`, `SMTP_TLS`,
   `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`, `SMTP_FROM_NAME`, `MAIL_ALERT_TO`.
   Eine Sicherung der vorherigen Datei bleibt als `*.env.bak-<Zeitstempel>` liegen.
2. **Gitea** wird mit `deploy/steps/30-gitea.sh` neu erzeugt; die Mailer-Konfiguration kommt aus
   den Container-Umgebungsvariablen (`GITEA__mailer__*`) und landet in `app.ini`.
3. **Uptime Kuma** erhält die Benachrichtigung `Mail (platform)` per `kuma-setup.js`. Eine
   vorhandene Benachrichtigung wird aktualisiert, nicht doppelt angelegt.
4. **Coolify** wird über seine API (`PATCH /api/v1/settings/email`) mit dem Root-Token aus
   `/data/.platform/coolify-api-token.json` konfiguriert.

Ein erneuter Lauf ist idempotent. Ein späteres `setup.sh --env dev` übernimmt die gespeicherten
Werte für Gitea und Uptime Kuma; die Coolify-Einstellung bleibt in der Datenbank erhalten.

## Prüfen

| Dienst | Prüfung |
|---|---|
| Gitea | Site Administration → Configuration → Mailer → **Send test mail** |
| Uptime Kuma | Notifications → `Mail (platform)` → **Test** |
| Coolify | Settings → Email → **Send test** |
| Provider | Zustellung im Postfach von `MAIL_ALERT_TO` prüfen |

Zusätzlich:

```bash
sudo bash deploy/ops/configure-smtp.sh --env dev --user platform@example.com --test
```

## Fehlerbilder

| Symptom | Ursache | Lösung |
|---|---|---|
| `SMTP test failed: authentication failed` | Benutzername/Passwort falsch | Zugangsdaten prüfen, erneut ausführen |
| `Connection refused` / Timeout | Host, Port oder Firewall | Port `587`/`465` ausgehend erlauben, Provider-Daten prüfen |
| `certificate verify failed` | Falscher Hostname oder eigener Mailserver | Hostname korrigieren; nur bei bewusst unsicherem Zertifikat `SMTP_TLS_VERIFY=false` setzen |
| Gitea sendet nicht | Container nicht neu erzeugt | `30-gitea.sh` erneut, `docker logs gitea` |
| Kuma meldet „notification unchanged“ | Werte schon aktuell | keine Aktion nötig |
| Coolify HTTP 403 | Token ohne Root-Rechte | Token aus `/data/.platform/coolify-api-token.json` verwenden oder neu erzeugen |
| Kein Alarm, aber Testmail kommt | Monitor ohne Benachrichtigung | Kuma: Monitor → Notifications → `Mail (platform)` anhaken |

## Geheimnisse

`SMTP_PASSWORD` steht nur in der `0600`-Umgebungsdatei auf dem Server und in der Coolify-Datenbank
(verschlüsselt). Nicht in Git, Tickets oder Chat kopieren. Bei einer Rotation das Skript mit
`--password-stdin` erneut ausführen; Gitea und Kuma werden dabei aktualisiert, Coolify ebenfalls.
