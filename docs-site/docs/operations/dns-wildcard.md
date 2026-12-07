---
sidebar_position: 7
title: Wildcard-DNS für servicetest (Netcup)
description: "Schritt-für-Schritt-Anleitung für Wildcard-DNS unter servicetest bei Netcup."
---

# Wildcard-DNS für servicetest (Netcup)

:::info Aktueller Stand
Der Wildcard-Record ist angelegt. `gitea.`, `coolify.` und `uptime.` sind per HTTPS erreichbar; das
Let's-Encrypt-Zertifikat gilt bis **2027-03-07** und wird automatisch erneuert.
:::

Diese Seite beschreibt die **einzige vorgesehene Variante** für alle Subdomains unter
`servicetest.richard-fischer.de`:

```text
*.servicetest.richard-fischer.de   A   62.83.133.82
```

Sie deckt `coolify.`, `gitea.`, `uptime.` und alle zukünftigen Subdomains ab. Einzelne A-Records
für die drei Namen sind nicht vorgesehen.

## Voraussetzung: Zugriff auf die Netcup-Zone

Die Zone `richard-fischer.de` liegt bei Netcup:

```text
root-dns.netcup.net
second-dns.netcup.net
third-dns.netcup.net
```

`servicetest.richard-fischer.de` ist **keine eigene delegierte Zone**, sondern ein A-Record in der
Parent-Zone. Die Wildcard muss daher in der Netcup-Zone `richard-fischer.de` angelegt werden.

Im Repository liegen **keine Netcup-Zugangsdaten**. Die Änderung erfolgt über das Netcup-CCP oder
über die Netcup-API, wenn ein API-Key/Customer-Number/API-Password bereitgestellt wird.

## Schritt für Schritt (Netcup-CCP)

1. Bei Netcup anmelden und **Domains → richard-fischer.de → DNS** öffnen.
2. Einen neuen Record anlegen:

   | Feld | Wert |
   |---|---|
   | Host | `*.servicetest` (ggf. als `*.servicetest.richard-fischer.de` angezeigt) |
   | Typ | `A` |
   | Ziel | `62.83.133.82` |
   | TTL | `300` (oder `3600`) |
   | Priorität | leer / nicht zutreffend |

3. Speichern.
4. Diese bestehenden Records **nicht** ändern oder löschen:

   ```text
   servicetest.richard-fischer.de   A   62.83.133.82
   *.richard-fischer.de             A   202.61.233.63
   ```

   Die neue Wildcard betrifft nur den `servicetest`-Teilbaum; die Parent-Wildcard bleibt für andere
   Namen zuständig. Die beiden Records kollidieren nicht.

Wenn die Netcup-Oberfläche die Wildcard ablehnt, sie über die Netcup-API oder den Support anlegen.
Einzelne A-Records für `coolify.`, `gitea.` und `uptime.` sind **kein** Ersatz; die Wildcard ist
die einzige vorgesehene Variante.

## DNS prüfen

Autoritativ bei Netcup (umgeht den lokalen Cache):

```bash
dig @root-dns.netcup.net +short gitea.servicetest.richard-fischer.de A
dig @root-dns.netcup.net +short coolify.servicetest.richard-fischer.de A
dig @root-dns.netcup.net +short uptime.servicetest.richard-fischer.de A
dig @root-dns.netcup.net +short beliebig.servicetest.richard-fischer.de A
```

Erwartet: überall `62.83.133.82`.

Danach rekursiv prüfen:

```bash
dig +short gitea.servicetest.richard-fischer.de A
getent hosts gitea.servicetest.richard-fischer.de
```

Wenn die autoritative Abfrage stimmt, die rekursive aber noch nicht, TTL/Cache abwarten.

## HTTP und HTTPS

- **HTTP** funktioniert sofort nach der DNS-Auflösung; die nginx-Vhosts sind bereits installiert.
- **HTTPS** benötigt weiterhin Zertifikate. Nach der DNS-Prüfung:

```bash
ssh fadmin@62.83.133.82
sudo bash /opt/platform/deploy/ops/issue-certs.sh dev
```

Das Skript prüft, dass `coolify.`, `gitea.` und `uptime.` auf `62.83.133.82` zeigen, ruft certbot
für diese drei Namen auf und ergänzt die 443-Server-Blöcke plus HTTP→HTTPS-Redirect.

Wichtig: Eine Wildcard im **DNS** bedeutet nicht automatisch ein Wildcard-**TLS**-Zertifikat.
`issue-certs.sh` stellt Zertifikate für die drei aktuellen Namen aus. Zukünftige Subdomains
funktionieren per HTTP, brauchen aber eigene Zertifikate. Das gemeinsame Wildcard-Zertifikat per
DNS-01 ist separat dokumentiert: [Wildcard-TLS für servicetest](wildcard-tls). Es ist noch nicht
ausgestellt; die PR-Vorschauen laufen bis dahin über HTTP.

## Prüfen

```bash
curl -I http://coolify.servicetest.richard-fischer.de/
curl -I https://coolify.servicetest.richard-fischer.de/
curl -I https://gitea.servicetest.richard-fischer.de/
curl -I https://uptime.servicetest.richard-fischer.de/
sudo certbot certificates
```

## Rückbau

Wildcard-Record entfernen. Danach sind `coolify.`, `gitea.`, `uptime.` und alle anderen
Plattform-Subdomains nicht mehr erreichbar; das Portal auf der Root-Domain ist nicht betroffen.
Einzelne A-Records als Ersatz sind nicht vorgesehen.

## Fehlerbilder

| Symptom | Ursache | Lösung |
|---|---|---|
| `*.servicetest` wird abgelehnt | Provider-Oberfläche erlaubt Wildcard nicht | Wildcard über Netcup-API/Support anlegen |
| `gitea.servicetest…` löst nicht auf | Record fehlt, falscher Hostname oder TTL/Cache | autoritative Abfrage, Record prüfen |
| `issue-certs.sh` bricht ab | Name zeigt nicht auf `SERVER_IP` | DNS korrigieren, dann erneut |
| HTTPS 502 | App/Container startet noch | Container-Health abwarten, dann erneut |
| Zukünftige Subdomain ohne TLS | Wildcard-DNS ≠ Wildcard-TLS | Namen zu certbot hinzufügen oder DNS-01-Wildcard |

## Verwandte Seiten

- [DNS und TLS](dns-tls) – Namensraum, HTTP/HTTPS-Verhalten, Certbot
- [Host- und Integrationsänderungen](host-changes) – `/etc/hosts`, SSH, Coolify/Gitea
- [Roadmap – offene Punkte](../roadmap) – TODO-Liste für Test und PROD
