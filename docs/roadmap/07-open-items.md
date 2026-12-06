# 07 – Offene Punkte nach der Test-Migration

Status: `[~]` in Arbeit.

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
- [ ] Push-to-Deploy-Regression bestätigen: kleiner Commit auf `main` → Coolify baut/deployt →
  öffentliche Seite 200 (bereits dreimal verifiziert).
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

- [ ] Schriftliche Freigabe für PROD einholen.
- [ ] Frisches Backup auf PROD anlegen (DB, Dateien, Konfiguration).
- [ ] DNS/TLS für PROD vorbereiten (eigene Zone/Records; Wildcard oder explizit).
- [ ] Portal als Git-App auf PROD aufsetzen (Gitea-Repo, Coolify-App, DB, Datenübernahme).
- [ ] Plattform (Gitea/Coolify/Kuma) wie auf TEST verifizieren.
- [ ] Verifikation, Monitoring und Rollback dokumentieren.
- [ ] Setup-Report für PROD ergänzen.

## Akzeptanzkriterien

- Die Plattform-Subdomains sind per HTTPS erreichbar; das Portal bleibt über die Root-Domain
  erreichbar.
- Ein Push auf `main` deployed automatisch und die öffentliche Seite bleibt gesund.
- Ein echtes Portal-Login und eine echte Rechnungserzeugung funktionieren.
- Backups liegen offsite und ein Restore ist getestet.
- PR-Vorschauen sind entweder bewusst separat umgesetzt oder bewusst als nicht benötigt dokumentiert.
- PROD ist mit einem eigenen, freigegebenen Lauf migriert und verifiziert.
