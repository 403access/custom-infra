#!/usr/bin/python3
# Container-aware replacement for /usr/local/sbin/portal-status.py on PROD.
# Keeps the JSON schema consumed by the portal's System page.
import json, os, re, shutil, subprocess, time, glob, tempfile

ST = "/var/lib/bestellportal/status"
BK = "/var/backups/mariadb"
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
sich = []
for f in glob.glob(BK + "/*.gz"):
    try:
        s = os.stat(f)
        sich.append({"datei": os.path.basename(f), "groesse": s.st_size, "zeit": int(s.st_mtime)})
    except OSError:
        pass
sich.sort(key=lambda x: -x["zeit"])
taeglich = [x for x in sich if x["datei"].startswith("bestellportal_") and "vor-deploy" not in x["datei"]]

laeufe = {}
for x in sich:
    m = re.search(r"_(\d{4}-\d{2}-\d{2}_\d{4})\.(sql|tar)\.gz$", x["datei"])
    if not m:
        continue
    l = laeufe.setdefault(m.group(1), {"lauf": m.group(1), "zeit": x["zeit"], "groesse": 0, "dateien": 0, "teile": []})
    l["groesse"] += x["groesse"]
    l["dateien"] += 1
    l["zeit"] = max(l["zeit"], x["zeit"])
    l["teile"].append(x["datei"].split("_")[0])
laeufe = sorted(laeufe.values(), key=lambda l: -l["zeit"])
deploy = [x for x in sich if "vor-deploy" in x["datei"]]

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
        "Sicherungen": groesse(BK),
        "Datenbank": db,
        "Programm (alle Stände)": groesse("/srv/bestellportal"),
    },
    "sicherungen": sich[:80],
    "laeufe": laeufe,
    "hoechstens": 30,
    "deploySicherungen": len(deploy),
    "anzahlSicherungen": len(laeufe),
    "letzteSicherung": taeglich[0]["zeit"] if taeglich else None,
    "naechsteSicherung": lauf("bash", "-c", "systemctl list-timers backup-mariadb.timer --no-legend | awk '{print $1, $2, $3}'"),
    "dienste": dienste,
    "last": os.getloadavg()[0],
    "laeuftSeit": lauf("uptime", "-s"),
    "anforderung": os.path.exists(ST + "/backup.anfordern"),
}

fd, tmp = tempfile.mkstemp(dir=ST)
with os.fdopen(fd, "w") as f:
    json.dump(daten, f)
shutil.chown(tmp, "root", "bestellportal")
os.chmod(tmp, 0o640)
os.replace(tmp, ST + "/system.json")
