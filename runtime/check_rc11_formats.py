"""Isolated 23-format test. Synthetic fixtures only, no DB writes or network requests."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import wave
from zipfile import ZipFile

from PIL import Image, PngImagePlugin

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT/"ai-engine"))
from fc_rules import FORMAT, screen

EXTENSIONS = "jpg jpeg png webp heic heif mp3 wav m4a aac flac ogg opus mp4 mov pdf txt log csv json docx xlsx pptx".split()


def fixture(path):
    ext=path.suffix[1:]
    kind=FORMAT[ext]
    if kind=="image":
        image=Image.linear_gradient("L").resize((320,256)).convert("RGB")
        if ext in ("heic","heif"):
            import pillow_heif
            pillow_heif.register_heif_opener()
            image.save(path,"HEIF")
        elif ext=="png":
            tags=PngImagePlugin.PngInfo()
            tags.add_text("Software","ComfyUI")
            image.save(path,pnginfo=tags)
        else:
            image.save(path)
    elif kind=="audio":
        # Silent PCM fixtures exercise the real container decoders.
        silence=path.with_name("silent.wav")
        with wave.open(str(silence),"wb") as f:
            f.setparams((1,2,44100,0,"NONE","NONE"))
            f.writeframes(bytes(44100*2))
        subprocess.run(["ffmpeg","-nostdin","-v","error","-i",str(silence),
                        "-threads","1",str(path)],check=True,timeout=15)
    elif kind=="video":
        subprocess.run(["ffmpeg","-nostdin","-v","error","-f","lavfi","-i",
                        "color=black:s=160x96:r=20:d=1","-f","lavfi","-i",
                        "color=white:s=160x96:r=20:d=1","-filter_complex",
                        "[0:v][1:v]concat=n=2:v=1:a=0","-threads","1",str(path)],
                       check=True,timeout=15)
    elif kind=="pdf":
        Image.new("RGB",(200,100),"white").save(path,"PDF")
    elif kind=="office":
        main,body={
          "docx":("word/document.xml","<document><p><ins/></p></document>"),
          "xlsx":("xl/workbook.xml",'<workbook><sheet state="hidden"/></workbook>'),
          "pptx":("ppt/presentation.xml","<presentation><sldId/></presentation>")
        }[ext]
        with ZipFile(path,"w") as z:
            z.writestr("[Content_Types].xml","<Types/>")
            z.writestr("_rels/.rels","<Relationships/>")
            z.writestr(main,body)
            if ext=="pptx":z.writestr("ppt/slides/slide1.xml",'<sld show="0"/>')
    else:
        path.write_text({"txt":"plain \u202etext", "csv":"a,b\n1,2,3\n",
                         "log":"2026-01-02 10:00:01 event\n2026-01-02 10:00:00 event",
                         "json":'{"key":1,"key":2}'}[ext],encoding="utf8")


def execute(path,full):
    ext=path.suffix[1:]
    data=path.read_bytes()
    if full:
        from forensic_analyzer import analyze_file
        from versioned_analyzer import extract_report
        from save_versioned_analysis import build_analysis_details
        result=analyze_file(path)
        assert result["sha256"]==hashlib.sha256(data).hexdigest()
        analysis=result["analysis"]
        assessment,details=extract_report(result)
    else:
        # Run the rule modules without the parent application in a development environment.
        analysis={"type":FORMAT[ext],"metadata":{}}
        if ext=="pdf":
            from document_forensics import analyze_pdf_document
            analysis=analyze_pdf_document(path)
        elif FORMAT[ext]=="office":
            from office_forensics import analyze_office_document
            analysis=analyze_office_document(path)
        details={}
    assert analysis["type"]==FORMAT[ext]
    rules=screen(path,analysis,details)
    if full:
        details["expert_rules"]=rules
        stored=build_analysis_details(assessment,details,result["sha256"])
        assert stored["forensic_analysis"]["expert_rules"]==rules
        assert stored["confidence_available"] is False
    assert rules["extension"]==ext and rules["coverage"]
    assert not any("checks stopped" in text for text in rules["limitations"])
    assert path.read_bytes()==data
    json.dumps(rules,allow_nan=False)
    metrics=rules["metrics"]
    if ext=="png":assert rules["origin"]=="AI_GENERATION_METADATA_FOUND"
    else:assert rules["origin"]=="UNDETERMINED"
    if FORMAT[ext]=="audio":assert metrics["Quiet runs ≥ 300 ms below −50 dBFS"]>=1
    if FORMAT[ext]=="video":
        assert metrics["Dark frames"]>=1 and metrics["Large changes ≥ 45 gray levels"]>=1
    expected={"json":"DUPLICATE_KEYS","txt":"DIRECTION","log":"LOG_ORDER","csv":"CSV_WIDTH",
              "docx":"TRACKED_CHANGE_ELEMENT_COUNT","xlsx":"HIDDEN_SHEET_COUNT","pptx":"HIDDEN_SLIDE_COUNT"}
    if ext in expected:assert expected[ext] in [f["code"] for f in rules["findings"]]
    if ext=="pdf":assert metrics["Pages"]==1
    return rules["status"]


if __name__=="__main__":
    if not __debug__:raise SystemExit("Use Python without -O")
    parser=argparse.ArgumentParser()
    parser.add_argument("--rules-only",action="store_true")
    args=parser.parse_args()
    print("Rules only" if args.rules_only else "Full analyzer and report serialization")
    assert set(EXTENSIONS)==set(FORMAT)
    passed=0
    with tempfile.TemporaryDirectory() as tmp:
        for ext in EXTENSIONS:
            try:
                path=Path(tmp)/("sample."+ext)
                fixture(path)
                status=execute(path,not args.rules_only)
                print("PASS",ext,"· fixture result",status,flush=True)
                passed+=1
            except Exception as error:
                import traceback
                print("FAIL",ext,type(error).__name__,str(error)[:150],flush=True)
                traceback.print_exc(limit=2)
    print("Formats passed",passed,"/",len(EXTENSIONS))
    sys.exit(0 if passed==len(EXTENSIONS) else 1)
