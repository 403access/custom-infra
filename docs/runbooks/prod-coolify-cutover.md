# PROD-Cutover auf Coolify – Plan und Rollback

**Stand:** 08.12.2026 · **Status:** ausgeführt und verifiziert
**Hosts:** `intern` (Coolify/Receiver), PROD (`159.195.210.155`)
**Bezug:** [ADR 0006](../adr/0006-consolidate-test-onto-prod-host.md) ·
[Runbook](consolidate-test-server.md) ·
[Hybrid-Report](../reports/2026-12-08-coolify-hybrid-test.md)

## Ziel

Die PROD-App (Port 8088) wird von der Receiver-Compose auf einen Coolify-Service
umgestellt. Coolify verwaltet **nur den app-Container**; die PROD-DB
(`fischer-portal-prod-db-1`) und ihre Daten bleiben unverändert. Der
app-Container tritt dem bestehenden Netzwerk `fischer-portal-prod_default` bei
und erreicht die DB über den Alias `db`.

## Vorbereitung (erledigt)

- `fischer-portal-app:previous` = aktuelles `:prod` (`sha256:72a9a8…`).
- Pre-Cutover-DB-Dump: `/root/prod-pre-cutover-2026-12-08-1436.sql.gz`
  (78 Tabellen, 26 Inserts, gzip ok).
- Netzwerk-/DB-Test: Ein Container auf `fischer-portal-prod_default` löst `db`
  auf (`172.28.2.2`) und erreicht `db:3306`.

## App-only-Compose (Coolify „Docker Compose Empty“, Server `prod`)

```yaml
services:
  app:
    image: 127.0.0.1:5000/fischer-portal-app:prod
    restart: unless-stopped
    ports:
      - "127.0.0.1:8088:80"
    environment:
      TZ: Europe/Berlin
      DB_HOST: db
      DB_PORT: "3306"
      DB_NAME: bestellportal
      DB_USER: bestellportal
      DB_PASSWORD: ${DB_PASSWORD}
      TESTSYSTEM: "false"
      COOKIE_SECURE: "true"
    volumes:
      - /var/lib/bestellportal:/var/lib/bestellportal
    healthcheck:
      test: ["CMD", "curl", "-fsS", "http://127.0.0.1/"]
      interval: 15s
      timeout: 5s
      retries: 5
      start_period: 30s
    logging:
      driver: json-file
      options:
        max-size: "10m"
        max-file: "3"
    networks:
      - fischer-portal-prod_default

networks:
  fischer-portal-prod_default:
    external: true
```

- Kein `db`-Service; die bestehende DB bleibt unangetastet.
- `DB_PASSWORD` in Coolify setzen (Wert aus `/srv/fischer-portal-prod/live.env`).
- `TESTSYSTEM=false`, `COOKIE_SECURE=true`.
- `/var/lib/bestellportal` bleibt das reale Datenverzeichnis.

## Ergebnis (08.12.2026)

- Coolify-Service `fischer-portal-prod-coolify` (`n8jzy5b4…`) läuft; App
  `app-n8jzy5b4…` healthy auf `8088`.
- DB `fischer-portal-prod-db-1` unverändert (78 Tabellen).
- Öffentlich: `https://service.richard-fischer.de/` 200.
- Erster Build über den neuen Pfad: `222ea27e03c4`; `:prod`/`:previous` in der
  Registry; Deploy-Historie `prod build=ok coolify=ok`.
- Der alte App-Container `fischer-portal-prod-app-1` ist gestoppt und bleibt als
  Fallback liegen; alte Compose-Datei und `live.env` bleiben unverändert.

## Ablauf

1. Coolify-Service `fischer-portal-prod-coolify` anlegen (Compose + `DB_PASSWORD`),
   **nicht deployen**.
2. Kurzes Wartungsfenster: alten App-Container stoppen
   (`docker stop fischer-portal-prod-app-1`). Die DB bleibt.
3. Coolify-Service **Deploy**.
4. Prüfen: `8088` 200, `https://service.richard-fischer.de/` 200,
   App-Logs ohne DB-Fehler.
5. Receiver für PROD auf build+push-only umstellen;
   `COOLIFY_PROD_SERVICE=<uuid>` in `/etc/fischer-deploy.env`.
6. Nächsten Build testen: Commit → Registry → Coolify → 8088.

## Rollback

### A) Image-Rollback (nach fehlerhaftem neuen Build)

Auf PROD:

```bash
sudo docker tag fischer-portal-app:previous 127.0.0.1:5000/fischer-portal-app:prod
sudo docker push 127.0.0.1:5000/fischer-portal-app:prod
```

Dann den Coolify-Service neu deployen (UI → Deploy, oder API).

### B) Voller Rückfall auf den Receiver-Stack

1. Coolify-PROD-App stoppen (UI → Stop, oder `docker stop app-<uuid>`).
2. Alten App-Container starten:

```bash
sudo docker compose -p fischer-portal-prod \
  -f /srv/fischer-portal-prod/docker-compose.yml \
  --env-file /srv/fischer-portal-prod/live.env \
  up -d --no-deps --force-recreate app
```

3. Prüfen: `8088` 200.

DB und `/var/lib/bestellportal` werden in keinem Schritt verändert.

## Risiken

- Kurze Ausfallzeit beim Wechsel des app-Containers (Sekunden bis ~1 Minute).
- Der Custom-`:previous`-Rollback des Receivers entfällt; ersetzt durch A/B.
- Coolify muss `db` über das externe Netzwerk erreichen (getestet).

## Nach dem Cutover

- Build-Skript: PROD build+push-only; `:previous` aus dem laufenden
  Coolify-App-Container (Port 8088) ableiten.
- Coordinator: `COOLIFY_PROD_SERVICE` setzen; Health-Poll und automatischer
  Rollback auf `:previous` sind als Folgeschritt vorgesehen.
