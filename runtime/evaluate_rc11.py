"""Local synthetic evaluation. No live audit, user evidence or database needed."""
import hashlib, html, json, os, re, subprocess, sys, tempfile, time
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
PY=ROOT/"forensic-ai/bin/python3"


def render(data,checks):
    esc=lambda t:html.escape(str(t))
    rows=[]
    results=data.get("results",{})
    for code,row in results.items():
        fields=["TP","FN","FP","TN","sensitivity_pct","precision_pct","false_positive_pct"]
        cells="".join(f"<td>{esc(row[k]) if row[k] is not None else '—'}</td>" for k in fields)
        rows.append(f'<tr><th>{esc(code.replace("_"," ").title())}</th>{cells}</tr>')
    cases={}
    for item in data.get("stress",[]):
        cases.setdefault(item["case"],[]).append(item["flagged"])
    stress="".join(f"<li>{esc(name)} · {sum(v)} of {len(v)} flagged</li>" for name,v in cases.items())
    status="Checks passed" if results and checks and all(x["ok"] for x in checks) and not data.get("skipped") else "Validation incomplete or requires review"
    checklist="".join(f'<li>{esc(c["name"])} · {"Passed" if c["ok"] else "Check log"} · {c["seconds"]} s</li>' for c in checks)
    versions=" · ".join(esc(k)+" "+esc(v) for k,v in data.get("versions",{}).items())
    skipped="".join(f"<li>{esc(v)}</li>" for v in data.get("skipped",[]))
    return f"""<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>ForensiChain | Local evaluation</title>
<style>body{{font:16px/1.55 system-ui;color:#132c40;margin:4% auto;padding:0 4%;max-width:1020px}}
header{{border-top:6px solid #078370;padding-top:1rem}}h1,h2{{line-height:1.2}}b,h2{{color:#046659}}
section{{overflow:auto}}table{{width:100%;border-collapse:collapse;font-size:14px;font-variant-numeric:tabular-nums}}
td,th{{padding:.5rem;border-bottom:1px solid #cfdfeb;text-align:right}}th:first-child{{text-align:left}}
li{{break-inside:avoid}}@media print{{body{{font-size:12px}}td,th{{font-size:10px;padding:3px}}section{{overflow:visible}}}}</style>
<header><b>ForensiChain · Capstone evaluation</b><h1>{status}</h1>{versions}</header>
<p>Local run · {esc(time.strftime('%Y-%m-%d %H:%M:%S %Z'))}. Synthetic test cases only. This report does not certify evidence authenticity or validate the live blockchain.</p>
<h2>Results by detector</h2><p>Each row measures one rule on its own controls. TP and TN are correct flags and correct negatives. FN counts missed targets. FP counts false alarms.</p>
<section><table><thead><tr><th>Rule</th><th>TP</th><th>FN</th><th>FP</th><th>TN</th><th>Sensitivity %</th><th>Precision %</th><th>False positives %</th></tr></thead><tbody>{''.join(rows)}</tbody></table></section>
<ul>{skipped}</ul><p>{esc(data.get('scope','Benchmark unavailable. See benchmark.log.'))}</p>
<h2>Original exact-match controls</h2><ul>{stress}</ul>
<p>The original rules require identical samples. Compare their limitations with Audio Gain Repeat and Video Similar above. Positive matches alone cannot prove editing.</p>
<h2>Validation log</h2><ul>{checklist}</ul>
<p>Keep benchmark.json for individual cases, checks.json for exit codes and SHA256SUMS for file comparison. No overall accuracy is inferred from shared controls.</p></html>"""


def main():
    os.umask(0o077)
    folder=Path(tempfile.mkdtemp(prefix="forensichain-rc11-evaluation-",dir=Path.home()))
    print("Private report directory",folder,flush=True)
    checks=[]
    def run(name,command,output=None):
        print("Running",name,flush=True)
        start=time.monotonic()
        log=folder/(name+".log")
        with log.open("wb") as stream:
            try:
                env={**os.environ,"VITE_API_URL":"http://127.0.0.1:15000/api","OPENBLAS_NUM_THREADS":"1","OMP_NUM_THREADS":"1","NO_COLOR":"1"}
                with (folder/output if output else log).open("ab") as out:
                    status=subprocess.run(command,cwd=ROOT,env=env,stdout=out if output else stream,
                                        stderr=stream,timeout=900,stdin=subprocess.DEVNULL).returncode
            except (OSError,subprocess.TimeoutExpired) as exc:
                stream.write((str(exc)+"\n").encode())
                status=125
        text=log.read_text(errors="replace")
        skipped=bool(re.search(r"skipped[ =]+[1-9]",text))
        ok=status==0 and not skipped
        checks.append(dict(name=name,ok=ok,exit=status,skips=skipped,seconds=round(time.monotonic()-start,2)))
        print("PASS" if ok else "REVIEW",name,"" if ok else str(log),flush=True)
        for line in text.splitlines():
            if re.search(r"Formats passed|^Ran \d+ tests|^ℹ (pass|fail)|^(LEVEL_COPY|NOISE_CLUSTER|VIDEO_SIMILAR|AUDIO_GAIN_REPEAT|GEOMETRIC_REPEAT) ",line):
                print(line)
    for file in sorted((ROOT/"runtime").glob("test_*.py")):
        run(file.stem,[PY,file])
    run("formats",[PY,"runtime/check_rc11_formats.py"])
    run("node",["node","--test","--test-concurrency=2",*sorted((ROOT/"runtime").glob("test_*.cjs"))])
    run("build",["npm","--prefix","frontend","run","build"])
    run("benchmark",[PY,"runtime/benchmark_rc1111.py"],"benchmark.json")
    try:
        data=json.loads((folder/"benchmark.json").read_text())
        if not data.get("results") or data.get("skipped"):
            checks[-1]["ok"]=False
    except (ValueError,OSError):
        data={}
        checks[-1]["ok"]=False
    (folder/"checks.json").write_text(json.dumps(checks,indent=2))
    (folder/"report.html").write_text(render(data,checks),encoding="utf-8")
    with (folder/"SHA256SUMS").open("w") as sums:
        for f in sorted(folder.iterdir()):
            if f.name!="SHA256SUMS":
                print(hashlib.sha256(f.read_bytes()).hexdigest(),f.name,sep="  ",file=sums)
    subprocess.run(["sha256sum","--check","--quiet","SHA256SUMS"],cwd=folder,check=True)
    print("Report checksums verified. Open",folder/"report.html")
    return 0 if all(c["ok"] for c in checks) else 2

if __name__=="__main__":
    sys.exit(main())
