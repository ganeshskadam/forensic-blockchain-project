"""Structural checks only. No content or identifying strings copied into the summary."""
import csv
from datetime import datetime
import io
import json
import re

STAMP=re.compile(r"^\s*\[?(\d{4}-\d\d-\d\d[T ]\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)?)")
BIDI=set(map(chr,[*range(0x202a,0x202f),*range(0x2066,0x206a)]))


def text(r,path,ext):
    if path.stat().st_size>2*1024*1024:
        r.limit("Supplementary text parsing is limited to 2 MiB.",True)
        return
    raw=path.read_bytes()
    encoding="utf-16" if raw.startswith((b"\xff\xfe",b"\xfe\xff")) else "utf-8-sig"
    value=raw.decode(encoding)
    r.covered("Whole decoded text. Counts only, no matching strings saved by these rules.")
    from .edits import event
    r.measure("Decoded encoding", "UTF-16" if encoding=="utf-16" else "UTF-8")
    r.measure("Byte order mark",raw.startswith((b"\xef\xbb\xbf",b"\xff\xfe",b"\xfe\xff")))
    r.measure("Characters",len(value))
    r.measure("Lines",len(value.splitlines()))
    if not value.strip():
        r.limit("There is no readable content to inspect.",True)
    count=sum(c in BIDI for c in value)
    r.measure("Directional controls",count)
    if count:
        shown=0
        for number,line in enumerate(value.splitlines(),1):
            for column,char in enumerate(line,1):
                if char in BIDI:
                    event(r,f"Line {number} · column {column}",f"Directional control U+{ord(char):04X}")
                    shown+=1
                    if shown==5:break
            if shown==5:break
        r.limit("First five direction controls shown. Columns count Unicode code points.")
        r.note("DIRECTION","Unicode direction controls can change displayed reading order. Check for legitimate multilingual formatting.",True)
    breaks=value.count("\r\n")
    for name,total in [("CRLF",breaks),("LF",value.count("\n")-breaks),("CR",value.count("\r")-breaks)]:
        r.measure(name+" line endings",total)
    if sum(v>0 for v in (breaks,value.count("\n")-breaks,value.count("\r")-breaks))>1:
        r.note("LINE_ENDINGS","Mixed newline conventions can result from combining exports.")
    if ext=="json":
        duplicates=objects=0
        def pairs(items):
            nonlocal duplicates,objects
            objects+=1
            duplicates+=len(items)-len({key for key,_ in items})
            return None
        def reject(_):
            raise ValueError()
        try:
            json.loads(value,object_pairs_hook=pairs,parse_constant=reject)
        except (ValueError,RecursionError):
            r.limit("JSON is invalid or beyond parser limits.",True)
            r.note("JSON_PARSE","Check JSON syntax, depth and completeness.",True)
            return
        r.measure("JSON objects",objects)
        r.measure("Repeated keys within objects",duplicates)
        if duplicates:
            r.note("DUPLICATE_KEYS","Duplicate object keys can be interpreted differently by different readers.",True)
    if ext=="csv":
        fields=set()
        rows=expressions=0
        for row in csv.reader(io.StringIO(value,newline=""),strict=True):
            if not row:continue
            rows+=1
            fields.add(len(row))
            expressions+=sum(c.lstrip().startswith(("=","@")) for c in row)
        r.measure("Nonempty CSV records",rows)
        r.measure("Distinct row widths",len(fields))
        r.measure("Cells starting with = or @",expressions)
        if len(fields)>1:
            r.note("CSV_WIDTH","Rows have inconsistent column counts. Confirm delimiter and export settings.",True)
        if expressions:
            r.note("CSV_EXPRESSION","Formula-like cell prefixes detected. Inspect as literal text. No cells were executed.",True)
    if ext in ("log","txt"):
        last={}
        timed=back=0
        for number,line in enumerate(value.splitlines(),1):
            match=STAMP.match(line)
            if not match:continue
            try:stamp=datetime.fromisoformat(match[1].replace("Z","+00:00"))
            except ValueError:continue
            timed+=1
            aware=stamp.tzinfo is not None
            if aware in last and stamp<last[aware]:
                back+=1
                if back<=4:
                    event(r,f"Line {number}","Leading time precedes the previous comparable entry.")
            last[aware]=stamp
        r.measure("ISO timestamps",timed)
        r.measure("Backward timestamp steps",back)
        if ext=="log" and (timed<2 or len(last)==timed):
            r.limit("Too few comparable ISO timestamps for ordering.",True)
        if back:
            r.note("LOG_ORDER","Timestamps decrease in file order. Check reverse sorting, merged systems or clock changes.",True)
        r.limit("Only leading ISO timestamps are compared. Zoned and unzoned times are checked separately.")
    r.limit("Writing style and filenames cannot establish authorship or AI generation.")


def inspect(r,path,ext,meta):
    if ext in ("txt","csv","json","log"):
        text(r,path,ext)
        return
    r.tags(meta)
    if ext=="pdf":
        r.tags({"CreatorTool":meta.get("creator")})
        r.covered("PDF catalog and document properties from the primary parser.")
        r.measure("Pages",meta.get("page_count"))
        if meta.get("encrypted") or not meta.get("page_count") or "open_action_present" not in meta:
            r.limit("PDF is encrypted, empty or incompletely parsed.",True)
        for key,label in [("javascript_name_tree","JavaScript name tree"),("embedded_files_name_tree","Embedded file tree"),
                          ("open_action_present","Open action"),("additional_actions_present","Additional actions")]:
            if key in meta:r.measure(label,bool(meta[key]))
            if meta.get(key):r.note(key.upper(),label+" present. Inspect the document structure in an isolated viewer.",True)
        if path.stat().st_size<=20*1024*1024:
            raw=path.read_bytes()
            tails=len(re.findall(rb"(?m)^%%EOF[ \t]*\r?$",raw))
            r.measure("PDF EOF marker lines",tails)
            offsets=re.findall(rb"(?m)^startxref[ \t]*[\r\n]+([0-9]{1,12})[ \t\r\n]+%%EOF[ \t]*\r?$",raw)
            r.measure("PDF startxref and EOF pairs",len(offsets))
            targets=sum(raw.startswith(b"xref",int(v)) or bool(re.match(rb"\d+\s+\d+\s+obj\b",raw[int(v):int(v)+64])) for v in offsets)
            r.measure("Offsets pointing to table or object headers",targets)
            if targets<len(offsets):
                r.note("PDF_OFFSET","A startxref offset has no expected header. Check export or transfer errors and embedded data.",True)
            r.limit("Marker counts can include stream contents. Header checks do not reconstruct PDF revisions.")
            if tails>1:
                r.note("PDF_REVISIONS","Multiple EOF markers can accompany incremental saves or signatures. The count is not a verified revision history.")
        else:
            r.limit("PDF marker scan skipped above 20 MiB.",True)
        r.limit("Catalog checks do not validate signatures or inspect every page object.")
        return
    r.covered("Office package structure and properties from the primary ZIP/XML parser.")
    if not meta.get("structure_valid"):
        r.limit("Office structure validation did not complete.",True)
        return
    keys=["archive_entry_count","xml_parts_checked","external_relationship_count","embedded_object_count",
          "embedded_media_count","macro_indicators_present","signature_indicators_present"]
    keys+={"docx":["tracked_change_element_count","table_count","paragraph_count"],
           "xlsx":["sheet_count","hidden_sheet_count","formula_element_count","external_workbook_link_parts"],
           "pptx":["slide_count","hidden_slide_count","notes_slide_count"]}[ext]
    for name in keys:
        r.measure(name.replace("_"," ").capitalize(),meta.get(name))
    for name,meaning in [
            ("tracked_change_element_count","Tracked revision elements"),("hidden_sheet_count","Hidden worksheets"),
            ("hidden_slide_count","Hidden slides"),("external_workbook_link_parts","External workbook references"),
            ("macro_indicators_present","Macro-related parts"),("embedded_object_count","Embedded objects"),
            ("external_relationship_count","External relationships")]:
        if meta.get(name):r.note(name.upper(),meaning+" detected. Verify these against the expected document workflow.",True)
    r.limit("Relationships and macros are not executed. Signature presence does not verify the signer. The document author remains unverified.")
