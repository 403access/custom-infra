# ADR 0004 – Self-hosted Sentry als kompakter Compose-Stack

## Status
Akzeptiert.

## Kontext
Sentry SaaS ist aus Datenschutz- und Netzwerkgründen nicht gewünscht. Das offizielle
`getsentry/self-hosted`-Setup ist sehr umfangreich (viele Container, Kafka, ClickHouse, …) und
widerspricht dem Ziel eines minimalen Stacks.

## Entscheidung
Es wird ein kompakter Sentry-Stack mit Postgres, Redis, Web, Worker und Cron betrieben. Die
Konfiguration orientiert sich an den offiziellen Images und wird über Umgebungsvariablen
gesteuert. Für sehr hohe Last kann später auf das offizielle Self-Hosted-Setup migriert werden.

## Konsequenzen
- Deutlich weniger Ressourcen und Komplexität.
- Kein Kafka/ClickHouse; für kleine Teams ausreichend.
- Updates werden über gepinnte Image-Tags gesteuert.
- Sentry ist Teil des regulären Backups (`/data/sentry`).
