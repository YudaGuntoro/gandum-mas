"""Seed clearly labelled demo records into the project's isolated local MySQL instance.

Requires local-mysql/runtime.json from the local setup. Refuses to run if demo
masters already exist, and never deletes or changes existing records.
"""
import datetime as dt
import json
import os
from pathlib import Path
import re
import subprocess

root = Path(__file__).resolve().parent.parent
local = root / "local-mysql"
config = json.loads((local / "runtime.json").read_text(encoding="utf-8"))
username = config["admin_username"]
if not re.fullmatch(r"[A-Za-z0-9_.-]{3,80}", username):
    raise SystemExit("Invalid local username; demo data was not created.")
mysql_dir = Path(r"C:\Program Files\MySQL\MySQL Server 8.0\bin")
args = ["--protocol=TCP", "--host=127.0.0.1", "--port=13316", "--user=root", "--default-character-set=utf8mb4"]
env = os.environ.copy()
env["MYSQL_PWD"] = config["mysql_root_password"]

def query(sql: str) -> str:
    result = subprocess.run([str(mysql_dir / "mysql.exe"), *args, "-N", "db_gandum_mas_oee"], input=sql, text=True, capture_output=True, env=env)
    if result.returncode:
        raise RuntimeError(result.stderr)
    return result.stdout.strip()

if query("SELECT COUNT(*) FROM oee_machines WHERE Name LIKE '[DEMO]%';") != "0":
    raise SystemExit("[DEMO] masters already exist; existing data was not changed.")
backup_dir = local / "backups"
backup_dir.mkdir(exist_ok=True)
backup = backup_dir / ("before-demo-" + dt.datetime.now().strftime("%Y%m%d-%H%M%S") + ".sql")
with backup.open("wb") as output:
    result = subprocess.run([str(mysql_dir / "mysqldump.exe"), *args, "--single-transaction", "--no-tablespaces", "db_gandum_mas_oee"], stdout=output, stderr=subprocess.PIPE, env=env)
if result.returncode:
    raise SystemExit("Backup failed; demo data was not created.")

statements = ["START TRANSACTION;"]
def insert(statement: str, variable: str) -> None:
    statements.append(statement + "; SET @" + variable + " = LAST_INSERT_ID();")

for i, label in enumerate(["Mixing Line A", "Packaging Line B"]):
    insert(f"INSERT INTO oee_machines (Name) VALUES ('[DEMO] {label}')", f"machine{i}")
for i, (label, cycle) in enumerate([("Chocolate Compound", 10), ("Chocolate Filling", 12)]):
    insert(f"INSERT INTO oee_products (Name,IdealCycleSeconds,Unit) VALUES ('[DEMO] {label}',{cycle},'kg')", f"product{i}")
for i, (start, end) in enumerate([("06:00", "14:00"), ("14:00", "22:00")]):
    insert(f"INSERT INTO oee_shifts (Name,StartTime,EndTime,BreakMinutes) VALUES ('[DEMO] Shift {i+1}','{start}','{end}',60)", f"shift{i}")
for i, label in enumerate(["Mechanical", "Cleaning", "Material shortage", "Changeover"]):
    insert(f"INSERT INTO oee_downtime_types (Name,CountsForOee) VALUES ('[DEMO] {label}',1)", f"type{i}")

today = dt.date.today()
for day in range(14):
    date = today - dt.timedelta(days=13-day)
    for machine in range(2):
        for shift in range(2):
            n = day * 4 + machine * 2 + shift
            cycle = 10 if machine == 0 else 12
            downtime = 18 + (n * 7 % 38)
            runtime = 420 - downtime
            total = round(runtime * 60 / cycle * (0.78 + (n % 10) * .012), 2)
            reject = round(total * (0.012 + (n % 6) * .003), 2)
            good = round(total - reject, 2)
            status = "APPROVED" if day < 11 else ["PENDING", "DRAFT", "REJECTED"][day-11]
            reviewer = f"'{username}'" if status in ("APPROVED", "REJECTED") else "NULL"
            reviewed = "UTC_TIMESTAMP()" if status in ("APPROVED", "REJECTED") else "NULL"
            note = "'[DEMO] Sample rejection'" if status == "REJECTED" else "NULL"
            statements.append(f"INSERT INTO oee_plans (Date,MachineId,ProductId,ShiftId,PlannedMinutes,IdealCycleSeconds,Unit,Status,CreatedBy,ReviewedBy,ReviewedAt,ReviewNote,CreatedAt,UpdatedAt) VALUES ('{date}',@machine{machine},@product{machine},@shift{shift},420,{cycle},'kg','{status}','{username}',{reviewer},{reviewed},{note},UTC_TIMESTAMP(),UTC_TIMESTAMP()); SET @plan = LAST_INSERT_ID();")
            statements.append(f"INSERT INTO oee_plan_schedules VALUES (@plan,480,60,0,'[DEMO] Shift break','DEMO-{date:%Y%m%d}-{machine+1}-{shift+1}');")
            statements.append(f"INSERT INTO oee_production_results (PlanId,TotalCount,GoodCount,DefectReason) VALUES (@plan,{total},{good},'[DEMO] Sample quality data');")
            statements.append(f"INSERT INTO oee_quality_rejects (PlanId,Category,Quantity) VALUES (@plan,'[DEMO] BM',{reject});")
            start = dt.datetime.combine(date, dt.time(8 if shift == 0 else 16, 0))
            end = start + dt.timedelta(minutes=downtime)
            statements.append(f"INSERT INTO oee_downtimes (PlanId,DowntimeTypeId,StartAt,EndAt,Reason,Verified,VerifiedBy) VALUES (@plan,@type{n%4},'{start:%Y-%m-%d %H:%M:%S}','{end:%Y-%m-%d %H:%M:%S}','[DEMO] Sample downtime cause',1,'{username}');")
statements.append("COMMIT;")
query("\n".join(statements))
print("[DEMO] data created: 56 shift reports over 14 days, 2 machines, 2 products, 2 shifts, and 56 downtime events.")
print("Backup before seeding:", backup)
