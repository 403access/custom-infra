# 07 – Offene Punkte nach der Test-Migration

Status: `[~]` in Arbeit. PROD ist seit 07.12.2026 migriert; offen sind vor allem echte PROD-Tests,
Offsite-Backup/Restore und Aufräumen nach dem Rollback-Fenster.

Ziel: Von der verifizierten Test-Migration zu einem belastbaren Test- und PROD-Betrieb. Diese Liste
ist die maßgebliche TODO-Liste; die ausführlichen Runbooks stehen in der Docusaurus-Doku.

## 7.1 DNS und TLS

- [ ] **Wildcard-DNS in Netcup anlegen:** `*.servicetest.richard-fischer.de A 62.83.133.82`
  (oder die drei expliziten A-Records für `coolify`, `gitea`, `uptime`).
  Anleitung: [`docs-site/docs/operations/dns-wildcard.md`](../../docs-site/docs/operations/dns-wildcard.md)
- [ ] DNS autoritativ und rekursiv prüfen (`dig @root-dns.netcup.net …`, `dig …`, `getent hosts …`).
- [ ] `sudo bash /opt/platform/deploy/ops/issue-certs.sh dev` ausführen und HTTPS für
  `coolify.`, `gitea.`, `uptime.` verifizieren.
- [ ] Optional: Wildcard-TLS per DNS-01/Netcup-API, falls zukünftige Subdomains automatisch TLS
  bekommen sollen. Aktuell sind die drei Namen explizit im certbot-Lauf.

## 7.2 Portal und Git-Flow

- [ ] Login mit einem echten Benutzer testen; Dokumente, Personalbereich und Rechnungen prüfen.
- [ ] Eine echte Rechnungserzeugung inkl. ZUGFeRD/X-Rechnung testen (der Dienst-Status ist grün, ein
  echter Beleg fehlt noch).
- [x] Push-to-Deploy bestätigen: `develop` → Coolify/TEST und `main` → Receiver/PROD, jeweils mit
  öffentlicher 200-Verifikation (PROD-Pipeline am 07.12.2026 viermal geprüft).
- [ ] **PR-Vorschauen entscheiden:** Der Gitea-Hook sendet `pull_request`-Events, aber Vorschauen
  sind für die zustandsbehaftete Compose-App deaktiviert. Für echte Vorschauen eine separate,
  zustandslose Preview-App mit eigenem Port/Domain, Seed-Datenbank und Routing bauen.
- [ ] Alte Coolify-Compose-Service (`khn9…`) löschen, sobald der Rollback-Pfad nicht mehr benötigt
  wird.

## 7.3 Betrieb, Sicherheit und Backups

- [ ] `BACKUP_REMOTE` konfigurieren und einen Restore von Plattform- und Portal-Backup testen.
- [ ] `portal-backup.timer` (02:45) und `platform-backup.timer` (02:30) prüfen; letzte Läufe mit
  `sha256sum -c` verifizieren.
- [ ] 2FA in Coolify/Gitea aktivieren; Secrets im Passwortmanager ablegen.
- [ ] Entscheiden, ob Uptime Kuma öffentlich bleibt oder nur per VPN/Tunnel erreichbar sein soll.
- [ ] Nach einem Host-Rebuild/Cloud-Init prüfen, ob `/etc/hosts` den Alias `127.0.0.1 gitea` noch
  enthält; `00-preflight.sh` ergänzt ihn.
- [ ] Security-Check erneut ausführen: `sudo bash /opt/platform/deploy/ops/security-check.sh dev`.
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
- [ ] Offsite-Backup für PROD konfigurieren (`BACKUP_REMOTE`) und einen vollständigen Restore in
  einer leeren Umgebung testen.
- [ ] Rollback-Fenster schließen: Staging-Daten (`/srv/fischer-portal-prod/staging-*`), alte
  Host-Releases und den deaktivierten `bestellportal`-Vhost erst nach Freigabe entfernen.
- [ ] Entscheiden, ob `bestellung.richard-fischer.de` dauerhaft nur der 301 bleibt oder einen
  eigenen Vhost/Anwendungsteil bekommt.
- [ ] Prüfen, ob die Status-Seite auf PROD alle Werte korrekt anzeigt (Dienste „im Container“,
  Sicherungsläufe, Ordnergrößen).
- [ ] **TEST-Systemseite korrigieren:** Auf TEST prüft das Status-Skript noch systemd-Dienste statt
  der Coolify-Container, daher erscheinen Datenbank, Rechnungsdienst, Prüfdienste und PHP als
  `inactive`. Das container-aware Skript von PROD übernehmen.
- [ ] Backup-Retention und Plattenverbrauch beobachten (`/var/backups/mariadb` wächst ~87 MB/Tag).
- [ ] **Monitoring reparieren:** Uptime Kuma meldet Gitea und Coolify als down, weil die Monitore
  auf `127.0.0.1` zeigen; außerdem gibt es keine Benachrichtigungskanäle. Monitor-URLs auf
  `http://172.20.3.1:3000/api/healthz` und `http://172.20.3.1:8000/api/health` ändern, PROD
  (`https://service.richard-fischer.de/`) aufnehmen, Mail-Alert einrichten und testen.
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
- PR-Vorschauen sind entweder bewusst separat umgesetzt oder bewusst als nicht benötigt dokumentiert.
- PROD ist mit einem eigenen, freigegebenen Lauf migriert und verifiziert.
