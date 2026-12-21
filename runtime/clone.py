"""Build an independent database on the same local PostgreSQL cluster."""
from pathlib import Path
import os,subprocess,secrets,sys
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
c=connect(v["DB_NAME"])
with c.cursor() as q:
    q.execute("select engine_version,analysis_schema_version,recorded_at from ai_analysis limit 0")
    q.execute("""select exists(select 1 from evidence_registration_journal where registration_status <> 'completed')
                 or exists(select 1 from custody_transaction_journal where transaction_status <> 'completed')""")
    if q.fetchone()[0]: raise SystemExit("Pending journals need review before replay")
    q.execute("select storage_path from evidence where storage_path is not null")
    for (value,) in q:
        if Path(value).is_absolute() or ".." in Path(value).parts:
            raise SystemExit("Review absolute or unsafe evidence paths before copying.")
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
    q.execute("select count(*) from evidence")
    print("Copied evidence rows",q.fetchone()[0])
c.close()
target=Path("backend/.env")
target.write_text("")
for name in ("DB_HOST","DB_PORT","DB_USER","DB_PASSWORD"):
    if v.get(name): set_key(str(target),name,v[name])
for name,value in {"DB_NAME":new,"JWT_EXPIRES_IN":"2h","JWT_SECRET":secrets.token_hex(48),"PORT":"15000",
    "BLOCKCHAIN_RPC_URL":"http://127.0.0.1:18545"}.items():
    set_key(str(target),name,value)
