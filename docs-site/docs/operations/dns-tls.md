---
sidebar_position: 5
title: DNS und TLS
description: "DNS-Namen, TLS-Ausstellung und nginx-Verhalten der Plattform-Subdomains."
---

# DNS und TLS

:::info Aktueller Stand
Die Wildcard `*.servicetest…` ist angelegt; `coolify.`, `gitea.` und `uptime.` sind per HTTPS
erreichbar. Das gemeinsame Let's-Encrypt-Zertifikat ist bis **2027-03-07** gültig und wird
automatisch erneuert.
:::

Diese Seite beschreibt, was beim Hinzufügen der DNS-Einträge passiert, was sofort funktioniert und
was danach noch zu tun ist.

## Zwei getrennte Namensräume

| Zweck | Name | Weg |
|---|---|---|
| Fischer Portal | `servicetest.richard-fischer.de` | nginx → Coolify-App `127.0.0.1:8088` |
| Coolify | `coolify.servicetest.richard-fischer.de` | nginx → `127.0.0.1:8000` |
| Gitea | `gitea.servicetest.richard-fischer.de` | nginx → `127.0.0.1:3000` |
| Uptime Kuma | `uptime.servicetest.richard-fischer.de` | nginx → `127.0.0.1:3001` |

Das Portal liegt auf der **Root-Domain**, hat bereits ein Zertifikat und ist unabhängig von den drei
Plattform-Subdomains. Die Subdomains gehören zur Plattform (Coolify/Gitea/Kuma).

## Vor dem DNS-Eintrag

- Das Portal ist über `https://servicetest.richard-fischer.de` erreichbar.
- Die Plattform-Subdomains sind per Browser noch nicht erreichbar. Intern funktionieren die
  Integrationen trotzdem:
  - Gitea → Coolify-Webhook: `http://coolify:8080/webhooks/source/gitea/events` (Docker-Netz)
  - Monitoring und Health-Checks: `http://127.0.0.1:3000`, `:8000`, `:3001`
- Zum Testen ohne DNS kann man den Host-Header setzen:
  `curl -H 'Host: coolify.servicetest.richard-fischer.de' http://62.83.133.82/`

## DNS hinzufügen

Diese Wildcard muss auf den Server zeigen:

```text
*.servicetest.richard-fischer.de   A   62.83.133.82
```

Sie deckt `coolify.`, `gitea.`, `uptime.` und alle zukünftigen Subdomains ab. Einzelne A-Records
für die drei Namen sind nicht vorgesehen. Die vollständige Schritt-für-Schritt-Anleitung für Netcup
steht in [Wildcard-DNS für servicetest](dns-wildcard).

### Wer verwaltet die Zone?

Die Nameserver sind `root-dns.netcup.net`, `second-dns.netcup.net` und `third-dns.netcup.net`.
`servicetest.richard-fischer.de` ist **keine eigene delegierte Zone** (keine NS-Records), sondern
ein A-Record in der Zone `richard-fischer.de`. Subdomains werden daher in der Netcup-Zone
`richard-fischer.de` angelegt — nicht in einer separaten `servicetest`-Zone.

Die bestehende Wildcard `*.richard-fischer.de` zeigt auf `202.61.233.63`, nicht auf diesen Server.
Sie deckt Subdomains unter `servicetest` **nicht** ab, weil `servicetest.richard-fischer.de` als
Name existiert und die Wildcard nicht über einen vorhandenen Knoten hinaus greift. Deshalb ist eine
Wildcard `*.servicetest…` nötig; einzelne A-Records sind nicht vorgesehen.

Wenn eine eigene Zone gewünscht ist, müsste man `servicetest.richard-fischer.de` mit NS-Records an
einen anderen Provider delegieren. Für diese Plattform ist das nicht nötig.

`issue-certs.sh` prüft vor dem Zertifikatslauf, dass jeder Name wirklich auf `SERVER_IP` zeigt, und
bricht sonst ab. Eine Wildcard `*.servicetest…` erfüllt diese Prüfung für die drei Namen.

## Nach DNS: HTTP funktioniert sofort

Die nginx-Vhosts sind bereits installiert. Sobald die Wildcard aufgelöst wird, antworten die
Namen über **HTTP** ohne weitere Änderung:

```bash
curl -I http://coolify.servicetest.richard-fischer.de/
curl -I http://gitea.servicetest.richard-fischer.de/
curl -I http://uptime.servicetest.richard-fischer.de/
```

Es ist **kein** erneutes `setup.sh`, `apply` oder Neustart von Coolify/Gitea/Kuma nötig.

## HTTPS: ein zusätzlicher Befehl

Der 443-Default-Server lehnt unbekannte SNI ab (`ssl_reject_handshake on`), und für die drei Namen
gibt es noch keine Zertifikate. Deshalb nach dem DNS-Eintrag:

```bash
ssh fadmin@62.83.133.82
sudo bash /opt/platform/deploy/ops/issue-certs.sh dev
```

Das Skript:

1. prüft, dass alle drei Namen auf `62.83.133.82` zeigen,
2. ruft certbot für alle drei Namen auf,
3. ergänzt die 443-Server-Blöcke und den HTTP→HTTPS-Redirect in nginx.

Da das Skript alle drei Namen prüft, muss die Wildcard `*.servicetest…` existieren; sie deckt alle
drei Namen ab.

Nach dem Lauf sind HTTPS und der Redirect aktiv. Ein Neustart von Coolify, Gitea oder Kuma ist nicht
erforderlich.

## Muss die Konfiguration geändert werden?

**Bei den exakten Namen oben: nein.** Die Werte sind bereits gesetzt:

- `GITEA_ROOT_URL=https://gitea.servicetest.richard-fischer.de`
- Gitea-OAuth-Redirect: `https://coolify.servicetest.richard-fischer.de/webhooks/source/gitea/redirect`
- nginx `server_name` für alle drei Namen
- Coolify nutzt den Request-Host und `X-Forwarded-Proto` (nginx setzt beides)

Nur **andere** Namen erfordern Änderungen:

1. `PUBLIC_DOMAIN` in `/opt/platform/config/environments/dev.env` anpassen,
2. `server_name` in `/etc/nginx/sites-available/platform` anpassen,
3. Integrationen erneut anwenden und Coolify/Gitea neu starten,
4. Zertifikate für die neuen Namen ausstellen; die Wildcard `*.servicetest…` deckt sie bereits ab.

## Prüfen

```bash
dig +short coolify.servicetest.richard-fischer.de
curl -I http://coolify.servicetest.richard-fischer.de/
curl -I https://coolify.servicetest.richard-fischer.de/
sudo certbot certificates
```

## Wildcard-TLS

Die Plattform-Subdomains nutzen aktuell Einzelzertifikate. Ein gemeinsames Wildcard-Zertifikat für
`servicetest.richard-fischer.de` und `*.servicetest.richard-fischer.de` per DNS-01 ist separat
dokumentiert: [Wildcard-TLS für servicetest](wildcard-tls). Es ist noch nicht ausgestellt; die
PR-Vorschauen laufen bis dahin über HTTP.

## Hinweise

- Die internen Wege (Webhook über `http://coolify:8080`, Monitoring über `127.0.0.1`) bleiben
  unabhängig vom öffentlichen DNS gültig.
- Das Portal auf der Root-Domain ist von den Plattform-Subdomains unabhängig.
- Wenn später Coolifys eigener Proxy installiert wird, müssen nginx oder der Proxy sich 80/443
  teilen; beide gleichzeitig geht nicht.
- Öffentlich bleiben nur 80/443; die Admin-Ports 3000/3001/8000/6001/6002 und 3306 sind gefiltert.
