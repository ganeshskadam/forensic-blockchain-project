"""Build an independent database on the same local PostgreSQL cluster."""
from pathlib import Path
import os,subprocess,secrets,sys,json
from dotenv import dotenv_values,set_key
import psycopg2

src=Path(sys.argv[1]).resolve()
config=src/"backend/.env"
v=dotenv_values(config)
if v.get("DB_HOST") not in ("127.0.0.1","localhost","::1"):
    raise SystemExit("Only local PostgreSQL is supported.")
for name in ("DB_NAME","DB_USER","DB_PASSWORD"):
    if not v.get(name): raise SystemExit("Missing "+name)
new="forensic_demo_"+secrets.token_hex(5)
env=dict(os.environ,PGHOST=v["DB_HOST"],PGUSER=v["DB_USER"],PGPORT=v.get("DB_PORT","5432"),PGPASSWORD=v["DB_PASSWORD"])
def connect(db):
    return psycopg2.connect(dbname=db,user=env["PGUSER"],host=env["PGHOST"],port=env["PGPORT"],password=env["PGPASSWORD"])
def demo_path(value):
    backend = src / "backend"
    root = backend / "uploads/evidence"
    raw = Path(value)
    if ".." in raw.parts:
        raise ValueError("parent traversal")
    if raw.parts[:3] == ("backend", "uploads", "evidence"):
        raw = raw.relative_to("backend")
    candidate = backend / raw
    if candidate == root or not candidate.is_relative_to(root):
        raise ValueError("outside registered upload directory")
    if candidate.resolve() != candidate:
        raise ValueError("symbolic link")
    if candidate.exists() and not candidate.is_file():
        raise ValueError("not a regular file")
    return str(candidate.relative_to(backend))


def inspect_paths(cursor, *, cloned=False):
    findings = []
    for table in ("evidence", "evidence_registration_journal"):
        cursor.execute(f"SELECT evidence_id, storage_path FROM {table} WHERE storage_path IS NOT NULL")
        changed = 0
        for eid, original in cursor.fetchall():
            try:
                relative = demo_path(original)
            except (ValueError, RuntimeError, OSError) as error:
                reason = str(error) if isinstance(error, ValueError) else "path validation failed"
                print(f"REVIEW_REQUIRED {table} ID {eid!r}: {reason}. File unavailable.")
                # The original database and private baseline dump retain the source reference.
                # Journal paths are NOT NULL. Use an inert name outside the upload tree.
                relative = None if table == "evidence" else "unavailable/" + secrets.token_hex(24)
                findings.append({"table": table, "evidence_id": eid, "reason": reason,
                                 "status": "REVIEW_REQUIRED", "demo_path": relative})
            if original != relative:
                changed += 1
                if cloned:
                    cursor.execute(f"UPDATE {table} SET storage_path=%s WHERE evidence_id=%s AND storage_path=%s",
                                   (relative, eid, original))
                    if cursor.rowcount != 1:
                        raise RuntimeError("Unexpected path update count")
        print(table, "demo path changes", changed)
    return findings


c=connect(v["DB_NAME"])
with c.cursor() as q:
    q.execute("select engine_version,analysis_schema_version,recorded_at from ai_analysis limit 0")
    q.execute("""select exists(select 1 from evidence_registration_journal where registration_status <> 'completed')
                 or exists(select 1 from custody_transaction_journal where transaction_status <> 'completed')""")
    if q.fetchone()[0]: raise SystemExit("Pending journals need review before replay")
    inspect_paths(q)
c.close()
subprocess.run(["pg_dump","--format=custom","--file=runtime/state/baseline.dump","--dbname",v["DB_NAME"]],env=env,check=True)
print("Independent database",new,flush=True)
if subprocess.run(["createdb",new],env=env).returncode:
    print("Local PostgreSQL admin needed to create the empty demo database.",flush=True)
    subprocess.run(["sudo","-u","postgres","createdb","--port",env["PGPORT"],"--owner",env["PGUSER"],new],check=True,cwd="/tmp")
Path("runtime/state/database").write_text(new)
subprocess.run(["pg_restore","--single-transaction","--no-owner","--no-privileges","--dbname",new,"runtime/state/baseline.dump"],env=env,check=True)
c=connect(new)
with c.cursor() as q:
    q.execute("SELECT current_database()")
    if q.fetchone()[0] != new or new == v["DB_NAME"]:
        raise SystemExit("Refusing to edit source database")
    findings = inspect_paths(q, cloned=True)
    with Path("runtime/state/path-review.json").open("x") as report:
        json.dump(findings, report, indent=2)
    print("Unavailable references:", len(findings), "see runtime/state/path-review.json")
    q.execute("select count(*) from evidence")
    print("Copied evidence rows",q.fetchone()[0])
c.commit()
c.close()
target=Path("backend/.env")
target.write_text("")
for name in ("DB_HOST","DB_PORT","DB_USER","DB_PASSWORD"):
    if v.get(name): set_key(str(target),name,v[name])
for name,value in {"DB_NAME":new,"JWT_EXPIRES_IN":"2h","JWT_SECRET":secrets.token_hex(48),"PORT":"15000",
    "BLOCKCHAIN_RPC_URL":"http://127.0.0.1:18545"}.items():
    set_key(str(target),name,value)
