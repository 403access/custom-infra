---
sidebar_position: 5
title: DNS und TLS
description: "DNS-Namen, TLS-Ausstellung und nginx-Verhalten: Plattform auf intern, Portale und Previews auf PROD."
---

# DNS und TLS

Nach der Migration gibt es zwei Namensräume:

| Zweck | Name | Weg |
|---|---|---|
| Plattform | `gitea.`, `coolify.`, `uptime.`, `infra.` + `deploys.intern.richard-fischer.de` | Wildcard `*.intern` → `185.46.129.177`; nur per VPN/Split-DNS; nginx auf intern, HTTP (kein öffentliches 80/443) |
| PROD-Portal | `service.richard-fischer.de`, `bestellung.richard-fischer.de` | explizite A-Records → `159.195.210.155`; nginx → `127.0.0.1:8088`; TLS |
| TEST-Portal | `servicetest.richard-fischer.de` | A-Record → `159.195.210.155`; nginx → `127.0.0.1:8089`; TLS |
| Previews | `pr-<ID>.servicetest.richard-fischer.de` | Wildcard `*.servicetest` → `159.195.210.155`; eigener HTTP-01-Cert pro Preview |

Die alten Plattform-Subdomains `gitea.servicetest…`, `coolify.servicetest…`, `uptime.servicetest…`
und `infra.servicetest…` sind stillgelegt; die Plattform liegt auf `*.intern`.

## Netcup-Zone

Alle Einträge liegen in der Zone `richard-fischer.de` bei Netcup. Die NS sind
`root-dns.netcup.net`, `second-dns.netcup.net` und `third-dns.netcup.net`. **Alle drei müssen die
Zone konsistent liefern**; ein leerer/veralteter Replica-NS führt bei Let's Encrypt (Secondary
Validation) zu NXDOMAIN und verhindert neue Zertifikate.

| Name | Typ | Ziel |
|---|---|---|
| `service`, `bestellung` | A | `159.195.210.155` |
| `servicetest` | A | `159.195.210.155` |
| `*.servicetest` | A | `159.195.210.155` (Previews) |
| `intern`, `*.intern` | A | `185.46.129.177` (NAT; intern) |

## TLS

- `service`/`bestellung`: gemeinsames Zertifikat unter
  `/etc/letsencrypt/live/bestellung.richard-fischer.de/`, gültig bis 2027-02-16.
- `servicetest`: eigenes Zertifikat unter
  `/etc/letsencrypt/live/servicetest.richard-fischer.de/`, gültig bis 2027-03-08.
- Previews: je ein eigenes HTTP-01-Zertifikat für `pr-<ID>.servicetest…` (certbot auf PROD).
- Die Plattform auf intern nutzt **kein** öffentliches TLS; der Zugriff läuft über VPN oder
  SSH-Tunnel. Ein internes Zertifikat ist nicht nötig.

## Prüfen

```bash
# Portal und TEST
curl -fsS -o /dev/null -w '%{http_code}\n' https://service.richard-fischer.de/
curl -fsS -o /dev/null -w '%{http_code}\n' https://servicetest.richard-fischer.de/

# DNS-Wildcard für Previews
dig @8.8.8.8 pr-<ID>.servicetest.richard-fischer.de A +short
dig @second-dns.netcup.net servicetest.richard-fischer.de A +short

# Zertifikate
sudo certbot certificates | grep -E 'Certificate Name|Domains|Expiry'
```

## Fehlerbilder

| Symptom | Prüfen |
|---|---|
| `NXDOMAIN` für einen neuen Preview-Namen | Alle drei Netcup-NS; `third-dns` darf nicht leer sein |
| TLS für Preview fehlt | certbot-Log, HTTP-01-Vhost (`/.well-known/acme-challenge/`), DNS |
| Plattform-UI im Browser nicht erreichbar | VPN/Split-DNS für `*.intern`, `/etc/hosts`-Cache, SSH-Tunnel |
| `certificate expired` | certbot-Timer auf PROD, Renewal-Log |
