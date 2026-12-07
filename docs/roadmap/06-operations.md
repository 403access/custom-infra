# 06 – Betrieb & Härtung

Ziel: Ein Setup, das nach dem ersten Tag weiter betreibbar ist: Backups, Updates, Rollback, sichere
Defaults und überprüfbare Gesundheit.

## Sub-Level-Tasks

- [x] **6.1 Backup & Restore** – ursprünglich konsistente Sicherung aller `/data`-Verzeichnisse,
  Checksummen, Retention und Restore-Dokumentation. Später an den Netcup-Administrator übergeben;
  die eigenen Skripte und Timer wurden entfernt.
  *Commit: `feat(ops): add backup and restore tooling`*
- [x] **6.2 Upgrade & Rollback** – gepinnte Images, Upgrade-Ablauf, Rollback über Compose und
  Datenbank-Dump.
  *Commit: `feat(ops): add upgrade and rollback workflow`*
- [x] **6.3 Security-Härtung** – Ports, Registrierung, Secrets, SSH-Zugriff, Sentry-Admin und
  Netzwerkgrenzen.
  *Commit: `feat(ops): harden defaults and document security model`*
- [x] **6.4 Verifikation & Observability** – `verify`-Kommando, Cross-System-Checks, Monitor-Katalog
  und Alarmpfad.
  *Commit: `feat(ops): add verification and observability checks`*

## Akzeptanzkriterien

- Ein Backup lässt sich in einer leeren Umgebung zurückspielen.
- Ein Upgrade ist ohne Datenverlust möglich; der Rollback ist dokumentiert und getestet.
- Alle administrativen Oberflächen sind standardmäßig nicht öffentlich.
- `bun run verify:dev` und `verify:prod` liefern einen maschinenlesbaren Status.
