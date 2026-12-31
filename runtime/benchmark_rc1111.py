"""Offline detector evaluation. Redirect stdout to a new JSON file for archiving."""
import json
import sys
import platform
import tempfile
from pathlib import Path
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "ai-engine"))
from fc_rules import Report, VERSION, audio_scan, video_scan, records, geometry, edits
from engine_version import ENGINE_VERSION


def score(rows):
    counts = {key: 0 for key in ("TP", "FN", "FP", "TN")}
    for row in rows:
        hit, target = row["detected"], row["expected"]
        counts[("T" if hit == target else "F") + ("P" if hit else "N")] += 1
    tp, fn, fp, tn = counts.values()
    def pct(a, b):
        return round(100*a/b, 2) if b else None
    return dict(**counts, sensitivity_pct=pct(tp,tp+fn), precision_pct=pct(tp,tp+fp),
                false_positive_pct=pct(fp,fp+tn), accuracy_pct=pct(tp+tn,len(rows)))


def benchmark():
    groups = {}
    skipped = []
    stress = []
    versions = dict(engine=ENGINE_VERSION, rules=VERSION, python=platform.python_version(), numpy=np.__version__)
    def add(code, name, expected, report):
        if report.partial:
            raise RuntimeError("Incomplete fixture: "+name)
        hit = any(f["code"] == code for f in report.data["findings"])
        groups.setdefault(code, []).append(dict(case=name, expected=expected, detected=hit))

    for seed in range(10, 16):
        rng = np.random.default_rng(seed)
        from fc_rules import local_image
        for kind in ("control","copy","noise","edge"):
            gen=np.random.default_rng(seed+500)
            g=gen.integers(20,180,(256,256),dtype=np.uint8)
            if kind=="copy":
                g[160:224,160:224]=g[32:96,32:96]+20
            if kind in ("noise","edge"):
                g=gen.normal(120,2,(256,256)).astype(np.uint8)
                if kind=="noise":
                    g[96:160,96:160]=gen.normal(120,14,(64,64)).astype(np.uint8)
                else:
                    g[:,115:]+=50
            r=Report("png")
            local_image.inspect(r,g)
            add("LEVEL_COPY",f"{kind}-{seed}",kind=="copy",r)
            add("NOISE_CLUSTER",f"{kind}-{seed}",kind=="noise",r)
        sound = rng.normal(0,.025,16000*8).astype("<f4")
        for kind in ("original","repeat","silence","step"):
            samples = sound.copy()
            if kind=="repeat":
                samples[96000:102400]=samples[16000:22400]
            if kind=="silence":
                samples.fill(0)
            if kind=="step":
                samples[64000:]+=.8
            r=Report("wav")
            audio_scan.analyze(r,samples.tobytes(),8)
            add("REPEATED_AUDIO",f"{kind}-{seed}",kind=="repeat",r)
            add("AUDIO_GAIN_REPEAT",f"{kind}-{seed}",False,r)
            add("WAVEFORM_STEP",f"{kind}-{seed}",kind=="step",r)

        base=rng.integers(75,150,(90,54,96),dtype=np.uint8)
        for kind in ("original","repeat","flash","gap","dark"):
            frames=base.copy()
            times=np.arange(90)/30
            if kind=="repeat":
                frames[60:69]=frames[10:19]
            if kind=="flash":
                frames[44]=255
                frames[45]=frames[43]
            if kind=="gap":
                times[50:]+=.3
            if kind=="dark":
                frames[20:40]=0
            r=Report("mp4")
            video_scan.analyze(r,frames,times)
            add("VIDEO_SIMILAR",f"{kind}-{seed}",False,r)
            for code,target in [("FRAME_RETURN","flash"),("VIDEO_REPEAT","repeat"),
                                ("FRAME_TIMING","gap"),("VIDEO_DARK","dark")]:
                add(code,f"{kind}-{seed}",kind==target,r)

        # Near-copies are outside the exact-match rules. Report separately.
        altered=sound.copy()
        altered[96000:102400]=sound[16000:22400]*.98
        r=Report("wav")
        audio_scan.analyze(r,altered.tobytes(),8)
        add("AUDIO_GAIN_REPEAT",f"lower-gain-{seed}",True,r)
        stress.append(dict(seed=seed,case="Original exact rule · 2% lower audio gain",
                           flagged=any(x["code"]=="REPEATED_AUDIO" for x in r.data["findings"])))
        changed=base.copy()
        changed[60:69]=base[10:19]+1
        r=Report("mp4")
        video_scan.analyze(r,changed,np.arange(90)/30)
        add("VIDEO_SIMILAR",f"brighter-{seed}",True,r)
        stress.append(dict(seed=seed,case="Original exact rule · video copy one gray level brighter",
                           flagged=any(x["code"]=="VIDEO_REPEAT" for x in r.data["findings"])))

    with tempfile.TemporaryDirectory() as d:
        for ext in ("docx","pptx","xlsx","pdf"):
            for day in (1,2,3):
                r=Report(ext)
                edits.history(r,dict(creation_date="2026-01-02T00:00:00Z",
                    modification_date=f"2026-01-0{day}T00:00:00Z"),{})
                add("DATE_ORDER",f"{ext}-metadata-day-{day}",day<2,r)
        for encoding in ("utf-8","utf-16"):
            for ending in ("\n","\r\n","\r"):
                for kind in ("normal","backwards","direction"):
                    path=Path(d)/"sample.txt"
                    day=1 if kind=="backwards" else 3
                    value="2026-01-02T10:00:00Z"+ending+f"2026-01-0{day}T11:00:00Z"
                    if kind=="direction":
                        value+="\u202e"
                    path.write_bytes(value.encode(encoding))
                    r=Report("txt")
                    records.text(r,path,"txt")
                    label=f"{kind}-{encoding}-{ending!r}"
                    add("LOG_ORDER",label,kind=="backwards",r)
                    add("DIRECTION",label,kind=="direction",r)
    try:
        import cv2
    except ImportError:
        skipped.append("GEOMETRIC_REPEAT requires OpenCV")
    else:
        from benchmark_geometry11 import fixture
        versions["opencv"]=cv2.__version__
        for seed in range(10,13):
            for kind in ("original","blur","independent","copied","rotated","scaled"):
                r=Report("png")
                geometry.inspect(r,fixture(seed,kind))
                add("GEOMETRIC_REPEAT",f"{kind}-{seed}",kind in ("copied","rotated","scaled"),r)
    return dict(stress=stress,versions=versions, skipped=skipped,
        scope="Synthetic detector checks only. Shared controls and repeated metadata inputs are not independent. No estimate of real-world accuracy, AI detection or intent. Media inputs are decoded arrays. Document date tests use supplied properties.",
        results={code:score(rows) for code,rows in groups.items()},cases=groups)


if __name__=="__main__":
    report=benchmark()
    print(json.dumps(report,indent=2,allow_nan=False))
    for code,row in report["results"].items():
        print(code,row,file=sys.stderr)
    for name in sorted({x["case"] for x in report["stress"]}):
        flags=[x["flagged"] for x in report["stress"] if x["case"]==name]
        print("Outside exact-match scope:", name, sum(flags), "/", len(flags), "flagged", file=sys.stderr)
    for message in report["skipped"]:
        print("SKIPPED",message,file=sys.stderr)
    raise SystemExit(2 if report["skipped"] else int(any(
        v["FP"] or v["FN"] for v in report["results"].values())))
