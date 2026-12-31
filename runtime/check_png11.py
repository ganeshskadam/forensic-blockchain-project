"""Read one local PNG only after checking its expected SHA-256. No database access."""
from pathlib import Path
import sys,hashlib,json,io
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"ai-engine"))
from fc_rules import Report
from fc_rules.png_claims import inspect

if __name__=="__main__":
    if len(sys.argv)!=3:
        raise SystemExit("Usage: check_png11.py PATH EXPECTED_SHA256")
    p=Path(sys.argv[1])
    if p.is_symlink() or not p.is_file() or p.stat().st_size>32*1024*1024:
        raise SystemExit("Expected a regular PNG up to 32 MiB")
    with p.open("rb") as f:
        raw=f.read(32*1024*1024+1)
    if len(raw)>32*1024*1024 or hashlib.sha256(raw).hexdigest()!=sys.argv[2].lower():
        raise SystemExit("File size or hash mismatch. Stopped.")
    class Snapshot:
        def open(self,mode):return io.BytesIO(raw)
        def stat(self):return self
        st_size=len(raw)
    r=Report("png")
    inspect(r,Snapshot())
    print("SHA-256 matched. PNG provenance checks only.")
    print(json.dumps(r.finish(),indent=2))
