"""Read-only file inventory. Never remove or move evidence."""
import sys,json,hashlib,os
from pathlib import Path
sys.path.insert(0,"ai-engine")
from database import get_connection
base=Path("backend").resolve()
root=base/"uploads/evidence"
if root.is_symlink() or not root.is_dir(): raise SystemExit("Unexpected upload directory")
conn=get_connection()
conn.set_session(readonly=True)
known=set()
findings=[]
try:
    with conn.cursor() as q:
        q.execute("select storage_path from evidence_registration_journal")
        for (path,) in q:
            if path: known.add((base/path).resolve())
        q.execute("select evidence_id,storage_path,sha256_hash,file_size_bytes from evidence")
        for eid,path,digest,size in q:
            try:
                if not path: raise ValueError("missing path")
                raw=base/path
                p=raw.resolve()
                known.add(p)
                if raw.is_symlink() or not p.is_relative_to(root) or not p.is_file():
                    raise ValueError("missing or unsafe file")
                if p.stat().st_size!=size: raise ValueError("size mismatch")
                h=hashlib.sha256()
                with p.open('rb') as f:
                    while chunk:=f.read(1048576): h.update(chunk)
                if h.hexdigest()!=digest: raise ValueError("hash mismatch")
            except (ValueError,OSError,RuntimeError) as e:
                findings.append([eid,str(e)])
finally: conn.close()
for p in root.rglob("*"):
    if p.is_symlink() or (p.is_file() and p.resolve() not in known):
        findings.append([str(p.relative_to(root)),"unlinked file or symlink - review only"])
print(json.dumps(findings,indent=2))
sys.exit(2 if findings else 0)
