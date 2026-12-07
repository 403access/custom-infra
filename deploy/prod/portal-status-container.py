#!/usr/bin/python3
# Container-aware replacement for /usr/local/sbin/portal-status.py on PROD.
# Keeps the JSON schema consumed by the portal's System page.
import json, os, shutil, subprocess, time, tempfile

ST = "/var/lib/bestellportal/status"
PROJECT = "fischer-portal-prod"


def groesse(pfad):
    n = 0
    for wurzel, _, dateien in os.walk(pfad):
        for d in dateien:
            try:
                n += os.path.getsize(os.path.join(wurzel, d))
            except OSError:
                pass
    return n


def lauf(*cmd):
    try:
        return subprocess.run(cmd, capture_output=True, text=True, timeout=20).stdout.strip()
    except Exception:
        return ""


def container_running(service):
    out = lauf(
        "docker", "ps",
        "--filter", f"label=com.docker.compose.project={PROJECT}",
        "--filter", f"label=com.docker.compose.service={service}",
        "--format", "{{.State}}",
    )
    return out == "running"


du = shutil.disk_usage("/")

app_running = container_running("app")
db_running = container_running("db")
dienste = {
    "nginx": lauf("systemctl", "is-active", "nginx") or "unbekannt",
    "mariadb": "im Container" if db_running else "inactive",
    "fischer-rechnung": "im Container" if app_running else "inactive",
    "fischer-pruefer-zugferd": "im Container" if app_running else "inactive",
    "fischer-pruefer-xrechnung": "im Container" if app_running else "inactive",
    "fail2ban": lauf("systemctl", "is-active", "fail2ban") or "unbekannt",
    "php-fpm": "im Container" if app_running else "inactive",
}

db = 0
DB_CONTAINER = ""
if db_running:
    rows = lauf(
        "docker", "ps", "-q",
        "--filter", f"label=com.docker.compose.project={PROJECT}",
        "--filter", "label=com.docker.compose.service=db",
    ).splitlines()
    if rows:
        DB_CONTAINER = rows[0]
if db_running and DB_CONTAINER:
    raw = lauf(
        "docker", "exec", DB_CONTAINER, "sh", "-c",
        "mariadb -uroot -p\"$MARIADB_ROOT_PASSWORD\" -N -e "
        "\"SELECT COALESCE(SUM(data_length + index_length), 0) FROM information_schema.tables WHERE table_schema = 'bestellportal'\"",
    )
    try:
        db = int(raw or 0)
    except ValueError:
        db = 0

daten = {
    "stand": int(time.time()),
    "platte": {"gesamt": du.total, "belegt": du.used, "frei": du.free},
    "ordner": {
        "Bilder": groesse("/var/lib/bestellportal/bilder"),
        "Unterlagen und Fotos": groesse("/var/lib/bestellportal/dokumente"),
        "Rechnungen": groesse("/var/lib/bestellportal/rechnungen"),
        "Sicherungen": 0,
        "Datenbank": db,
        "Programm (alle Stände)": groesse("/srv/bestellportal"),
    },
    # Local backup data is no longer produced by the platform. Netcup server backups are
    # managed by the administrator and cannot be measured from this host.
    "sicherungen": [],
    "laeufe": [],
    "hoechstens": 0,
    "deploySicherungen": 0,
    "anzahlSicherungen": 0,
    "letzteSicherung": None,
    "naechsteSicherung": "Netcup (Admin)",
    "dienste": dienste,
    "last": os.getloadavg()[0],
    "laeuftSeit": lauf("uptime", "-s"),
    "anforderung": False,
}

fd, tmp = tempfile.mkstemp(dir=ST)
with os.fdopen(fd, "w") as f:
    json.dump(daten, f)
shutil.chown(tmp, "root", "bestellportal")
os.chmod(tmp, 0o640)
os.replace(tmp, ST + "/system.json")
