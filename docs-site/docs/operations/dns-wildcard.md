---
sidebar_position: 7
title: Wildcard-DNS (Netcup)
description: "Schritt-für-Schritt-Anleitung für die Wildcard-Records *.intern und *.servicetest bei Netcup."
---

# Wildcard-DNS (Netcup)

Nach der Migration gibt es zwei Wildcards in der Zone `richard-fischer.de`:

| Name | Typ | Ziel | Zweck |
|---|---|---|---|
| `*.intern.richard-fischer.de` | A | `185.46.129.177` | Plattform (Gitea, Coolify, Uptime, Doku, Deploy-Historie); nur per VPN/Split-DNS |
| `*.servicetest.richard-fischer.de` | A | `159.195.210.155` | PR-Previews `pr-<ID>.servicetest…` auf dem PROD-Host |

`intern.richard-fischer.de` und `servicetest.richard-fischer.de` selbst sind eigene A-Records auf
dieselben Ziele. Die Wildcards decken alle Subdomains ab; einzelne Records für `gitea.`,
`coolify.` oder `pr-<ID>` sind nicht nötig.

## Voraussetzung: Zugriff auf die Netcup-Zone

Die Zone `richard-fischer.de` liegt bei Netcup:

```text
root-dns.netcup.net
second-dns.netcup.net
third-dns.netcup.net
```

`intern` und `servicetest` sind **keine eigenen delegierten Zonen**, sondern Records in der
Parent-Zone. Die Wildcards werden daher direkt in der Netcup-Zone `richard-fischer.de` angelegt.

Im Repository liegen **keine Netcup-Zugangsdaten**. Die Änderung erfolgt über das Netcup-CCP oder
über die Netcup-API, wenn ein API-Key/Customer-Number/API-Password bereitgestellt wird.

## Schritt für Schritt (Netcup-CCP)

1. Bei Netcup anmelden und **Domains → richard-fischer.de → DNS** öffnen.
2. Die beiden Records anlegen:

   | Feld | `*.intern` | `*.servicetest` |
   |---|---|---|
   | Host | `*.intern` | `*.servicetest` |
   | Typ | `A` | `A` |
   | Ziel | `185.46.129.177` | `159.195.210.155` |
   | TTL | `300` (oder `3600`) | `300` (oder `3600`) |
   | Priorität | leer | leer |

3. Speichern.
4. Diese bestehenden Records **nicht** ändern oder löschen:

   ```text
   intern.richard-fischer.de       A   185.46.129.177
   servicetest.richard-fischer.de  A   159.195.210.155
   service.richard-fischer.de      A   159.195.210.155
   bestellung.richard-fischer.de   A   159.195.210.155
   *.richard-fischer.de            A   202.61.233.63
   ```

   Die Parent-Wildcard `*.richard-fischer.de` gehört zum anderen Webhost und kollidiert nicht mit
   den beiden spezifischeren Wildcards.

## DNS prüfen

Autoritativ bei Netcup (umgeht den lokalen Cache):

```bash
dig @root-dns.netcup.net +short gitea.intern.richard-fischer.de A
dig @root-dns.netcup.net +short coolify.intern.richard-fischer.de A
dig @root-dns.netcup.net +short pr-4242.servicetest.richard-fischer.de A
dig @root-dns.netcup.net +short intern.richard-fischer.de A
```

Erwartet: `gitea.`/`coolify.` → `185.46.129.177`, `pr-4242.` und `servicetest.` →
`159.195.210.155`.

Alle drei Netcup-NS müssen dieselbe Antwort liefern; ein leerer oder veralteter Replica-NS führt
bei Let's Encrypt zu NXDOMAIN und verhindert neue Preview-Zertifikate:

```bash
for ns in root-dns second-dns third-dns; do
  printf '%-12s %s\n' "$ns" \
    "$(dig @$ns.netcup.net +short pr-4242.servicetest.richard-fischer.de A)"
done
```

Danach rekursiv prüfen (Split-DNS beachten: intern löst `*.intern` lokal auf):

```bash
dig +short pr-4242.servicetest.richard-fischer.de A
dig +short intern.richard-fischer.de A
```

## HTTP und TLS

- **Intern:** nginx auf `192.168.16.10` liefert die Plattform-UIs über HTTP. Es gibt **kein**
  öffentliches 80/443 auf intern; der Zugriff läuft über VPN oder SSH-Tunnel.
- **Previews:** nginx auf PROD liefert `pr-<ID>.servicetest…` per HTTPS. Der Receiver stellt pro
  Preview ein eigenes HTTP-01-Zertifikat aus; die Wildcard im DNS bedeutet **kein**
  Wildcard-Zertifikat. Ein Wildcard-TLS-Zertifikat ist optional und unter
  [Wildcard-TLS für servicetest](wildcard-tls) beschrieben – es wird derzeit nicht verwendet.

## Fehlerbilder

| Symptom | Prüfen |
|---|---|
| `NXDOMAIN` für `*.intern` | Record im Netcup-CCP, alle drei NS, TTL/Cache |
| Preview-Name löst nicht auf | `*.servicetest` vorhanden, `dig` gegen alle NS |
| Plattform-UI im Browser nicht erreichbar | VPN/Split-DNS für `*.intern`, lokaler DNS-Cache |
| TLS für Preview fehlt | certbot-Log auf PROD, HTTP-01-Vhost, DNS-Propagation |
| `*.richard-fischer.de` überschreibt einen Namen | spezifischeren Record anlegen (A hat Vorrang vor Wildcard) |

## Verwandte Seiten

- [DNS und TLS](dns-tls)
- [Wildcard-TLS für servicetest](wildcard-tls)
- [PR-Vorschauen](previews)
