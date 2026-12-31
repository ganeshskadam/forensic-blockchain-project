"""Reproducible leads only. No statistical estimate of intent or origin."""
from datetime import datetime
from collections import defaultdict
import re
import numpy as np


def event(r, where, detail, boxes=None):
    rows = r.data.setdefault("review_points", [])
    if len(rows) < 24:
        row={"where":where,"detail":detail}
        if boxes:
            row["boxes"]=[[int(v) for v in box] for box in boxes]
        rows.append(row)
    else:
        r.limit("Only the first 24 review locations are displayed.")


def parsed(value):
    if not isinstance(value,str) or len(value)>48:
        return None
    value = value.strip().replace("Z","+00:00")
    if value.startswith("D:"):
        value = value[2:].replace("'","")
        if not re.match(r"^\d{14}",value):
            return None
        value = value[:8]+"T"+value[8:]
    value = re.sub(r"^(\d{4}):(\d\d):(\d\d)",r"\1-\2-\3",value)
    try:
        return datetime.fromisoformat(value)
    except ValueError:
        return None


def tracked_dates(root):
    from datetime import timezone
    first=last=None
    count=0
    kinds=defaultdict(int)
    samples=[]
    for element in root.iter():
        if element.tag.split("}")[-1] not in ("ins","del","moveFrom","moveTo","pPrChange","rPrChange","tblPrChange"):
            continue
        tag=element.tag.split("}")[-1]
        action={"ins":"Insertion","del":"Deletion","moveFrom":"Move source","moveTo":"Move destination"}.get(tag,"Formatting")
        kinds[action]+=1
        stamp=parsed(next((v for k,v in element.attrib.items() if k.split("}")[-1]=="date"),None))
        if stamp is None or stamp.tzinfo is None:
            continue
        try:
            stamp=stamp.astimezone(timezone.utc)
        except OverflowError:
            continue
        count+=1
        if len(samples)<12:
            samples.append([action,stamp.isoformat()])
        if first is None or stamp<first:
            first=stamp
        if last is None or stamp>last:
            last=stamp
    result={"revision_kinds":dict(kinds),"revision_examples":samples} if kinds else {}
    if count:
        result.update(dated_changes=count,first_change=first.isoformat(),last_change=last.isoformat())
    return result


def history(r, meta, advanced):
    kinds=meta.get("revision_kinds") or {}
    if kinds:
        for action,total in kinds.items():
            r.measure(action+" elements",total)
        r.measure("Revision elements without usable zone",sum(kinds.values())-meta.get("dated_changes",0))
        r.data["revision_examples"]=meta.get("revision_examples",[])[:12]
        r.limit("Main Word document only. Revision elements can describe parts of one edit. Accepted changes may leave no record.")
    if meta.get("dated_changes"):
        r.measure("Dated tracked changes",meta["dated_changes"])
        r.measure("Earliest tracked change · UTC",meta["first_change"])
        r.measure("Latest tracked change · UTC",meta["last_change"])
    storage = advanced.get("registered_filesystem_metadata") or {}
    modified = parsed(storage.get("modified_at"))
    if modified:
        r.measure("Stored copy modified",modified.isoformat())
    tags = {k.split(":")[-1]:v for k,v in (advanced.get("embedded_metadata") or {}).items()}
    created = parsed(meta.get("creation_date")) or parsed(tags.get("CreateDate"))
    edited = parsed(meta.get("modification_date")) or parsed(tags.get("ModifyDate"))
    for key,t in [("Declared creation",created),("Declared modification",edited)]:
        r.measure(key, (t.isoformat()+(" · zone unknown" if t.tzinfo is None else "")) if t else "Unknown")
    if created and edited and bool(created.tzinfo)==bool(edited.tzinfo):
        delta=(edited-created).total_seconds()
        r.measure("Modification minus creation (s)",round(delta,3))
        r.limit("Elapsed time between declared dates includes idle time. It cannot measure active editing.")
        if delta<0:
            r.note("DATE_ORDER","Declared modification precedes creation. Check time zones, clock settings and export history.",True)
        if delta>0:
            r.note("LATER_SAVE","The file declares a later save. An export or automatic save can update these fields.")
    elif created and edited:
        r.limit("Creation and modification have different time zone coverage. Elapsed time unavailable.")
    if str(meta.get("revision_number","")).isdigit():
        r.measure("Declared revision",str(meta["revision_number"])[:16])
    r.limit("Embedded dates are editable. Storage times refer to the uploaded copy. Neither establishes the author or a complete edit history.")
    if r.data["category"]=="text":
        r.limit("Plain text has no standard authoring history. Compare preserved versions or source-system logs to establish edits.")


def regions(r,gray):
    # Match exact 16x16 samples at an 8-pixel stride and require a 2x2 neighbourhood.
    from numpy.lib.stride_tricks import sliding_window_view
    blocks=sliding_window_view(gray,(16,16))[::8,::8]
    seen,offsets={},defaultdict(set)
    for y,x in zip(*np.where(blocks.std(axis=(2,3))>=15)):
        key=blocks[y,x].tobytes()
        y,x=int(y),int(x)
        matches=seen.setdefault(key,[])
        for a,b in matches:
            if max(y-a,abs(x-b))>=6:
                offsets[(y-a,x-b)].add((a,b))
        if len(matches)<4:
            matches.append((y,x))
    hits=0
    for (dy,dx),points in offsets.items():
        if len(points)<4:
            continue
        for y,x in sorted(points):
            if {(y+1,x),(y,x+1),(y+1,x+1)} <= points:
                hits+=1
                if hits<=3:
                    event(r,f"({8*x}, {8*y}) ↔ ({8*(x+dx)}, {8*(y+dy)})",
                          "Matching 24 × 24 luminance regions. Coordinates start at the top left of the screening image.",
                          [(8*x,8*y,24,24),(8*(x+dx),8*(y+dy),24,24)])
                break
    r.measure("Repeated region offsets",hits)
    if hits:
        r.note("MATCHED_AREAS","Repeated textured areas could be copied regions or repeated graphics. Check the source image.",True)
    r.limit("Matching uses an 8-pixel grid on the working image. Resampling, rotation and compression may conceal similar areas.")


def sound(r,start,raw):
    a=np.frombuffer(raw,dtype="<f4").astype(float)
    if len(a)<3200 or not np.isfinite(a).all():
        return
    # 50 ms either side of the boundary. Ignore isolated peaks within loud music.
    diff=np.abs(np.diff(a))
    idx=np.flatnonzero((diff>.18)&(diff>=np.roll(diff,1))&(diff>np.roll(diff,-1)))
    idx=idx[(idx>=800)&(idx<len(diff)-800)]
    for i in idx[np.argsort(-diff[idx])[:16]]:
        around=np.r_[diff[i-800:i-2],diff[i+3:i+801]]
        if diff[i]>6*max(.005,np.percentile(around,95)):
            event(r,f"{start+(i+1)/16000:.4f} s",f"Isolated waveform step of {diff[i]:.3f} full scale. Listen around this position.")
            r.note("WAVEFORM_STEP","A waveform discontinuity may indicate a hard splice, recording dropout or transient.",True)
            break
    # Repeated 200 ms non-silent, non-flat PCM blocks. Music loops are common.
    seen={}
    for i in range(0,len(a)-3199,3200):
        part=a[i:i+3200]
        if part.std()<.01:
            continue
        first=seen.setdefault(part.tobytes(),i)
        if i-first>=6400:
            event(r,f"{start+first/16000:.2f} s ↔ {start+i/16000:.2f} s","Identical 200 ms of decoded mono audio.")
            r.note("REPEATED_AUDIO","An exact audio segment recurs. Compare loops, repeated tones and intentional edits.",True)
            break


def motion(r,start,raw):
    frames=np.frombuffer(raw,dtype=np.uint8).reshape(-1,54,96).astype(float)
    if len(frames)<3:
        return
    def distance(a,b):
        return np.abs(a-b).mean(axis=(1,2))
    d=distance(frames[1:],frames[:-1])
    back=distance(frames[2:],frames[:-2])
    at=np.flatnonzero((d[:-1]>=25)&(d[1:]>=25)&(back<=4))+1
    for i in at[:3]:
        event(r,f"Window {start:.2f} s · frame {i+1}","Abrupt change followed by a return to a similar frame. Check flash, overlay or inserted frame.")
    if len(at):
        r.note("FRAME_RETURN","Single-frame visual excursions detected. Inspect adjacent frames before attributing an edit.",True)
    seen={}
    for i in range(len(frames)-2):
        if min(d[i:i+2])<2:
            continue
        first=seen.setdefault(frames[i:i+3].tobytes(),i)
        if i-first>=4:
            event(r,f"Window {start:.2f} s · frames {first+1} and {i+1}","Identical three-frame moving sequences start here.")
            r.note("REPEATED_MOTION","Moving frames repeat exactly at reduced resolution. Check loops and duplicate insertions.",True)
            break
