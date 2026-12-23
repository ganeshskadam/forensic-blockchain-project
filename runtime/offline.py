"""Offline backup and quarantine for the isolated demo only."""
import argparse, hashlib, os, subprocess, time, json, fcntl, shutil, socket, secrets
from pathlib import Path
from dotenv import dotenv_values, set_key
import psycopg2

base=Path(__file__).resolve().parents[1]
os.chdir(base)
os.umask(0o077)
state=Path("runtime/state")
lock=(state/"run.lock").open("a")
fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
for port in (18545,15000,15173):
    with socket.socket() as s:
        s.settimeout(1)
        if s.connect_ex(("127.0.0.1",port))==0:
            raise SystemExit("Stop the demo before maintenance")
cfg=dotenv_values("backend/.env")
if cfg["DB_NAME"] != (state/"database").read_text() or not cfg["DB_NAME"].startswith("forensic_demo_"):
    raise SystemExit("Wrong database")
env=dict(os.environ,PGHOST=cfg["DB_HOST"],PGPORT=cfg.get("DB_PORT","5432"),PGUSER=cfg["DB_USER"],PGPASSWORD=cfg["DB_PASSWORD"])
def digest(path):
    with path.open("rb") as f: return hashlib.file_digest(f,"sha256").hexdigest()
def conn():
    return psycopg2.connect(dbname=cfg["DB_NAME"],host=env["PGHOST"],port=env["PGPORT"],user=env["PGUSER"],password=env["PGPASSWORD"])
def backup():
    if not (state/"imported").is_file(): raise SystemExit("Complete import first")
    baseline=state/"baseline.dump"
    if baseline.is_symlink() or not baseline.is_file() or not baseline.stat().st_size:
        raise SystemExit("Missing historical baseline. Recover the original baseline.dump before backup.")
    out=Path.home()/("forensic-demo-backup-"+time.strftime("%Y%m%d-%H%M%S"))
    out.mkdir(mode=0o700)
    subprocess.run(["pg_dump","-Fc","-f",str(out/"database.dump"),cfg["DB_NAME"]],env=env,check=True)
    shutil.copytree(state,out/"state",ignore=shutil.ignore_patterns("run.lock","ready"))
    shutil.copy2("backend/.env",out/"backend.env")
    shutil.copytree("backend/uploads",out/"uploads")
    if Path("backend/quarantine").exists(): shutil.copytree("backend/quarantine",out/"quarantine")
    files={str(p.relative_to(out)):digest(p) for p in sorted(out.rglob("*")) if p.is_file()}
    (out/"SHA256.json").write_text(json.dumps(files,indent=2))
    print("Private backup:",out)
    print("Keep this folder offline. It contains evidence and secrets.")
    return out
def verify_backup(out):
    out=out.resolve()
    files=json.loads((out/"SHA256.json").read_text())
    actual={str(p.relative_to(out)) for p in out.rglob("*") if p.is_file() and p!=out/"SHA256.json"}
    if actual!=set(files): raise SystemExit("Backup inventory changed")
    for name,h in files.items():
        path=out/name
        if not path.resolve().is_relative_to(out) or path.is_symlink() or digest(path)!=h:
            raise SystemExit("Backup digest mismatch")
    if "state/baseline.dump" not in files:
        print("WARNING: legacy backup lacks baseline.dump. Historical journal verification requires the matching original baseline.")
    print("Backup verified",len(files),"files")
def restore(out, rehearsal=False):
    verify_backup(out)
    out=out.resolve()
    saved=dotenv_values(out/"backend.env")
    if any(saved.get(k)!=cfg.get(k) for k in ("DB_HOST","DB_PORT","DB_USER","DB_PASSWORD")):
        raise SystemExit("Backup database connection differs. Review credentials locally.")
    new="forensic_demo_"+secrets.token_hex(5)
    dest=Path.home()/("forensic-restored-"+secrets.token_hex(5))
    private={base:{".git"},base/"backend":{".env","uploads","quarantine","audit-reports","tmp"},base/"runtime":{"state","backups"}}
    shutil.copytree(base,dest,symlinks=True,ignore=lambda directory,names:private.get(Path(directory),set()) & set(names))
    shutil.copytree(out/"state",dest/"runtime/state")
    shutil.copytree(out/"uploads",dest/"backend/uploads")
    if (out/"quarantine").is_dir(): shutil.copytree(out/"quarantine",dest/"backend/quarantine")
    shutil.copy2(out/"backend.env",dest/"backend/.env")
    if subprocess.run(["createdb",new],env=env).returncode:
        subprocess.run(["sudo","-u","postgres","createdb","--port",env["PGPORT"],"--owner",env["PGUSER"],new],check=True,cwd="/tmp")
    print("Restore database:",new,flush=True)
    subprocess.run(["pg_restore","--single-transaction","--no-owner","--no-privileges","--dbname",new,str(out/"database.dump")],env=env,check=True)
    set_key(str(dest/"backend/.env"),"DB_NAME",new)
    (dest/"runtime/state/database").write_text(new)
    print("Restore created:",dest)
    if not rehearsal: print("Run its run-demo.sh; it checks original deployment, block and replay receipts.")
    return dest
def candidates():
    root=Path("backend/uploads/evidence").resolve()
    with conn() as c:
        c.set_session(readonly=True)
        with c.cursor() as q:
            q.execute("SELECT storage_path FROM evidence UNION SELECT storage_path FROM evidence_registration_journal")
            linked={(Path("backend")/p).resolve() for (p,) in q if p}
    return [p for p in sorted(root.iterdir()) if p.is_file() and not p.is_symlink() and p.stat().st_nlink==1 and p not in linked]
def quarantine(name,expected):
    root=Path("backend/uploads/evidence").resolve()
    file=root/name
    if file.parent!=root or file not in candidates() or digest(file)!=expected:
        raise SystemExit("File is linked or differs from the review digest")
    dest=Path("backend/quarantine")/time.strftime("%Y%m%d-%H%M%S")
    dest.mkdir(parents=True,mode=0o700)
    record={"source":str(file.relative_to(base)),"sha256":expected,"size":file.stat().st_size}
    (dest/"manifest.json").write_text(json.dumps(record,indent=2))
    # Same-filesystem rename; never delete or overwrite registered evidence.
    file.rename(dest/name)
    print("Quarantined with manifest:",dest/name)
parser=argparse.ArgumentParser()
sub=parser.add_subparsers(dest="op",required=True)
sub.add_parser("backup")
verify=sub.add_parser("verify-backup");verify.add_argument("folder",type=Path)
recover=sub.add_parser("restore");recover.add_argument("folder",type=Path)
sub.add_parser("orphans")
move=sub.add_parser("quarantine");move.add_argument("name");move.add_argument("sha256")
rehearsal=sub.add_parser("recovery-plan")
rehearsal.add_argument("--screenshot", type=Path, help="Absolute path to candidate under home")
rehearsal.add_argument("--create-copy",action="store_true")
a=parser.parse_args()
if a.op=="backup": backup()
elif a.op=="verify-backup": verify_backup(a.folder)
elif a.op=="restore": restore(a.folder)
elif a.op=="orphans":
    for p in candidates(): print(json.dumps({"name":p.name,"sha256":digest(p),"size":p.stat().st_size}))
elif a.op=="quarantine": quarantine(a.name,a.sha256)
elif a.op=="recovery-plan":
    import recovery9
    recovery9.run(a,base,conn,backup,restore)
