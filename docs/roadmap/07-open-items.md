# 07 – Offene Punkte nach der Test-Migration

Status: `[~]` in Arbeit. PROD ist seit 07.12.2026 migriert, die Uptime-Kuma-Monitore sind repariert
und grün (5/5). Offen sind vor allem echte PROD-Tests, Offsite-Backup/Restore, der Mail-Alert, die
Security-Check-Warnungen und das Aufräumen nach dem Rollback-Fenster.

Ziel: Von der verifizierten Test-Migration zu einem belastbaren Test- und PROD-Betrieb. Diese Liste
ist die maßgebliche TODO-Liste; die ausführlichen Runbooks stehen in der Docusaurus-Doku.

## 7.1 DNS und TLS

- [x] **Wildcard-DNS in Netcup angelegt:** `*.servicetest.richard-fischer.de A 62.83.133.82`
  (07.12.2026). Einzelne A-Records für `coolify`, `gitea`, `uptime` sind nicht vorgesehen.
  Anleitung: [`docs-site/docs/operations/dns-wildcard.md`](../../docs-site/docs/operations/dns-wildcard.md)
- [x] DNS autoritativ und rekursiv geprüft: `gitea.`, `coolify.`, `uptime.` und ein Testname unter
  `*.servicetest…` lösen auf `62.83.133.82` auf (07.12.2026).
- [x] `sudo bash /opt/platform/deploy/ops/issue-certs.sh dev` ausgeführt: HTTPS für `coolify.`,
  `gitea.` und `uptime.` verifiziert; ein Zertifikat mit SAN für alle drei, gültig bis 2027-03-07,
  Auto-Renew aktiv.
- [ ] Optional: Wildcard-TLS per DNS-01/Netcup-API, falls zukünftige Subdomains automatisch TLS
  bekommen sollen. Aktuell deckt das Zertifikat die drei Namen ab.

## 7.2 Portal und Git-Flow

- [ ] Login mit einem echten Benutzer testen; Dokumente, Personalbereich und Rechnungen prüfen.
- [ ] Eine echte Rechnungserzeugung inkl. ZUGFeRD/X-Rechnung testen (der Dienst-Status ist grün, ein
  echter Beleg fehlt noch).
- [x] Push-to-Deploy bestätigen: `develop` → Coolify/TEST und `main` → Receiver/PROD, jeweils mit
  öffentlicher 200-Verifikation (PROD-Pipeline am 07.12.2026 viermal geprüft).
- [x] **HTTP-01-Preview-TLS:** Der Bun-Controller `portal-preview-router` stellt pro Preview ein
  eigenes Let's-Encrypt-Zertifikat über HTTP-01 aus, schreibt die nginx-TLS-Config und räumt
  Zertifikate/Daten nach PR-Ende auf. Tests: `bun test tests/preview`. Doku:
  [`docs-site/docs/operations/previews.md`](../../docs-site/docs/operations/previews.md) und
  [`docs/preview-http01.md`](../preview-http01.md).
- [ ] **Coolify-Preview-Deployment reparieren:** Der Coolify-Preview-Job für die Compose-App
  bricht vor dem Start der Container ab (kein Netz, keine Container, Logs redigiert). Der
  Preview-Stack und HTTPS funktionieren manuell mit dem von Coolify erzeugten Compose. Ohne Fix
  werden keine automatischen PR-Previews erzeugt.
- [ ] **PRs nach `main`:** Vorschauen werden für PRs nach `develop` vorgesehen. Release-PRs
  nach `main` nutzen den bereits auf TEST geprüften Stand. Falls auch für `main`-PRs eine eigene
  Preview gewünscht ist, eine zweite Preview-App oder einen separaten Router-Pfad planen.
- [ ] **PRs nach `main`:** Vorschauen werden aktuell für PRs nach `develop` erzeugt. Release-PRs
  nach `main` nutzen den bereits auf TEST geprüften Stand. Falls auch für `main`-PRs eine eigene
  Preview gewünscht ist, eine zweite Preview-App oder einen separaten Router-Pfad planen.
- [ ] Alte Coolify-Compose-Service (`khn9…`) löschen, sobald der Rollback-Pfad nicht mehr benötigt
  wird. Stand 07.12.2026: `app-khn9…` und `db-khn9…` existieren noch als gestoppte Container
  (`Exited (0)`).

## 7.3 Betrieb, Sicherheit und Backups

- [ ] `BACKUP_REMOTE` für das **Plattform-Backup** (TEST) konfigurieren und einen Restore testen.
  Wichtig: Nur `deploy/ops/backup.sh` unterstützt `BACKUP_REMOTE`; `deploy/portal/backup-portal.sh`
  und das PROD-Backup-Skript haben keinen Offsite-Schritt.
- [ ] Offsite-Schritt für `deploy/portal/backup-portal.sh` (TEST) ergänzen; das Skript kopiert
  bisher nur lokal nach `/var/backups/portal`.
- [x] `platform-backup.timer` (02:30) und `portal-backup.timer` (02:45) geprüft; beide sind
  `enabled/active` und liefen am 07.12.2026. `sha256sum -c SHA256SUMS` ist für das letzte
  Plattform- und Portal-Backup **OK**.
- [ ] 2FA in Coolify/Gitea aktivieren; Secrets im Passwortmanager ablegen.
- [ ] Entscheiden, ob Uptime Kuma öffentlich bleibt oder nur per VPN/Tunnel erreichbar sein soll.
  Der Security-Check meldet Port `3001` aktuell als öffentlich erreichbar.
- [ ] Nach einem Host-Rebuild/Cloud-Init prüfen, ob `/etc/hosts` den Alias `127.0.0.1 gitea` noch
  enthält; `00-preflight.sh` ergänzt ihn. Stand 07.12.2026 ist der Alias vorhanden.
- [x] Security-Check am 07.12.2026 auf TEST ausgeführt (`deploy/ops/security-check.sh dev`).
  Ergebnis: 7× OK, 2 WARN (siehe nächster Punkt).
- [ ] **Security-Check-Warnungen beheben:** Administrative Ports sind öffentlich erreichbar
  (`2222`, `3000`, `3001`, `8000`); zusätzlich sind `6001`, `6002`, `8088`, `8099` unerwartet
  öffentlich. Über Firewall/VPN einschränken oder bewusst dokumentieren (Gitea-SSH, Kuma,
  Deploy-Receiver).
- [ ] Host- und Integrationsänderungen reviewen:
  [`docs-site/docs/operations/host-changes.md`](../../docs-site/docs/operations/host-changes.md).

## 7.4 PROD-Rollout

- [x] Schriftliche Freigabe für PROD einholen.
- [x] Frisches Backup auf PROD anlegen (DB, Dateien, Konfiguration) –
  `/root/fischer-pre-prod-infra-20261207-005211`, Checksummen verifiziert.
- [x] DNS/TLS für PROD vorbereiten – `service.richard-fischer.de` und
  `bestellung.richard-fischer.de` nutzen das bestehende Zertifikat (gültig bis 2027-02-16).
- [x] Portal auf PROD als Docker-Compose-Stack aufsetzen (App + MariaDB, Datenübernahme,
  Staging-Kopie auf `:8089`).
- [x] Plattform auf PROD bewusst minimal halten: Host-nginx als Edge, kein Gitea/Coolify/Kuma/Sentry.
- [x] Verifikation, Monitoring und Rollback dokumentieren –
  [`docs-site/docs/operations/production.md`](../../docs-site/docs/operations/production.md).
- [x] Setup-Report für PROD ergänzen – [`docs/setup-report-2026-12-07-prod.md`](../setup-report-2026-12-07-prod.md).
- [x] TEST→PROD-Pipeline installieren und viermal verifizieren (`main`-Push → Build → Transfer →
  Compose-Restart → öffentlich 200).

## 7.5 Nach dem PROD-Cutover

- [ ] Login mit einem echten PROD-Benutzer testen; Dokumente, Personalbereich und Rechnungen prüfen.
- [ ] Eine echte Rechnung inkl. ZUGFeRD/X-Rechnung auf PROD erzeugen und archivieren.
- [ ] **Offsite-Backup für PROD** nachrüsten und einen vollständigen Restore in einer leeren
  Umgebung testen. `backup-mariadb-container.sh` hat **keinen** `BACKUP_REMOTE`-Schritt; dafür
  einen rsync/rclone-Job ergänzen. Stand 07.12.2026: `backup-mariadb.timer` (01:30) läuft, die
  Dateien liegen aber nur lokal in `/var/backups/mariadb`, ohne Prüfsummendatei.
- [ ] Rollback-Fenster schließen: Staging-Daten (`/srv/fischer-portal-prod/staging-*`), alte
  Host-Releases und den deaktivierten `bestellportal`-Vhost erst nach Freigabe entfernen.
- [ ] **Rollback-Fenster terminieren:** Enddatum und Verantwortlichen festlegen, damit die
  Staging- und Alt-Daten nicht vergessen werden.
- [ ] Entscheiden, ob `bestellung.richard-fischer.de` dauerhaft nur der 301 bleibt oder einen
  eigenen Vhost/Anwendungsteil bekommt.
- [ ] Prüfen, ob die Status-Seite auf PROD alle Werte korrekt anzeigt (Dienste „im Container“,
  Sicherungsläufe, Ordnergrößen).
- [ ] **TEST-Systemseite korrigieren:** Auf TEST prüft das Status-Skript noch systemd-Dienste statt
  der Coolify-Container, daher erscheinen Datenbank, Rechnungsdienst, Prüfdienste und PHP als
  `inactive`. Das container-aware Skript von PROD übernehmen.
- [ ] Backup-Retention und Plattenverbrauch beobachten (`/var/backups/mariadb` wächst ~87 MB/Tag).
- [ ] **Testalarm bei Deploy-Fehler:** Fehler des Receivers bzw. des PROD-Deploys an denselben
  Mail-Kanal senden wie die Uptime-Monitore.
- [ ] **DB und Rechnungsdienst überwachen:** Uptime-Kuma-Monitore für MariaDB und
  `:8090/status` ergänzen, nicht nur die öffentliche Portal-Seite.
- [x] **Monitoring repariert:** Uptime Kuma nutzt `http://host.docker.internal:…`
  (Docker-Host-Gateway) statt `127.0.0.1`; `Portal TEST`/`Portal PROD` existieren und ein Apply
  aktualisiert bestehende Monitore. Stand 07.12.2026: **5/5 grün** (Gitea, Coolify,
  Coolify realtime, Portal TEST, Portal PROD). Screenshot aktualisiert in
  [`docs/reports/2026-12-07-prod-status.md`](../reports/2026-12-07-prod-status.md).
- [ ] **Mail-Alert für Uptime Kuma einrichten:** Es gibt **keine SMTP-Zugangsdaten in der Web-App**,
  die man wiederverwenden könnte. Geprüft wurden TEST und PROD: `.env`-Dateien (nur Schlüsselnamen),
  Portal-`config.php`, App-Code/Container-Env, Coolify-Env und das MariaDB-Schema – nirgends
  SMTP-Host, -Benutzer oder -Passwort. Auf keinem Host läuft ein lokaler MTA (25/465/587/2525).
  Der MX von `richard-fischer.de` zeigt auf Microsoft 365
  (`richardfischer-de01i.mail.protection.outlook.com`), daher ist ein authentifizierter Relay
  wahrscheinlich. Die Plattform-Konfiguration kennt aktuell **kein** `SMTP_USER`/`SMTP_PASSWORD`;
  authentifiziertes SMTP muss erst implementiert werden. Benötigt: SMTP-Host/Port/TLS, Mailbox +
  App-Passwort, Absenderadresse und Alarm-Empfänger.
- [ ] **PROD-Reboot testen:** In einem Wartungsfenster neu starten und Container, Timer, nginx und
  öffentliche 200 danach prüfen.
- [ ] **DB-Migrationsprozess festlegen:** Der Deploy-Pfad startet nur die App neu; für
  Schemaänderungen einen geprüften Ablauf (Dump, Migration, Verifikation, Rollback) dokumentieren
  und testen.
- [ ] **Secrets sichern und rotieren:** `live.env` und `/etc/fischer-prod-deploy.env` in den
  Passwortmanager aufnehmen; Gitea-Token und Webhook-Secret einmal probeweise rotieren.

Statusbericht mit Screenshots:
[`docs/reports/2026-12-07-prod-status.md`](../reports/2026-12-07-prod-status.md).

## Akzeptanzkriterien

- Die Plattform-Subdomains sind per HTTPS erreichbar; das Portal bleibt über die Root-Domain
  erreichbar.
- Ein Push auf `main` deployed automatisch und die öffentliche Seite bleibt gesund.
- Ein echtes Portal-Login und eine echte Rechnungserzeugung funktionieren.
- Backups liegen offsite und ein Restore ist getestet.
- Die Uptime-Kuma-Monitore sind grün und ein Testalarm kommt per Mail an.
- Der Security-Check läuft ohne WARN (oder verbleibende Ports sind bewusst dokumentiert).
- PR-Vorschauen sind für `develop` vorgesehen; der Coolify-Preview-Job ist noch blockiert. Wildcard-TLS ist nicht nötig (HTTP-01 gewählt).
- PROD ist mit einem eigenen, freigegebenen Lauf migriert und verifiziert.
