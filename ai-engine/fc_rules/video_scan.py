"""Bounded first-track scan in presentation order. No inferred authorship."""
import subprocess
from collections import defaultdict, deque
from hashlib import blake2s
import numpy as np
from .edits import event
from .media import input_args

MAX = 9000
SECONDS = 300
SIZE = 96 * 54


def analyze(r, frames, times):
    n = len(frames)
    r.measure("Continuous video frames", n)
    r.covered(f"First video stream · {n} consecutive frames from the beginning at 96 × 54 grayscale. Track numbers start at 1.")
    if n < 2:
        r.limit("Insufficient consecutive video frames.", True)
        return
    counts = defaultdict(int)

    def where(i):
        return f"Track frame {i+1}" + (f" · {times[i]:.3f} s" if times is not None else "")

    def mark(name, pos, detail):
        counts[name] += 1
        if counts[name] <= 2:
            event(r, pos, detail)

    if times is not None:
        delta = np.diff(times)
        base = float(np.median(delta))
        stable = base > 0 and np.mean(abs(delta-base) <= .12*base) >= .9
        r.measure("Last frame start (s)", round(float(times[-1]), 4))
        for j, step in enumerate(delta):
            if step <= 0 or (stable and step > 2.5*base):
                mark("Timing outliers", where(j+1), f"Presentation interval {step:.4f} s, median {base:.4f} s.")
        r.measure("Timing outliers", counts["Timing outliers"])
        if counts["Timing outliers"]:
            r.note("FRAME_TIMING", "Unusual presentation times. Check variable frame rate and capture interruptions before inferring missing footage.", True)
        if not stable:
            r.limit("Irregular cadence. Long-interval screening skipped.")
    else:
        r.limit("Frame times could not be aligned. Track positions use frame numbers only.", True)

    recent = deque(maxlen=6)
    differences = deque(maxlen=5)
    seen = {}
    previous = older = None
    dark = still = 0
    last_match = -10

    def run(kind, length, end):
        if length >= 6:
            mark(kind, where(end-length), f"{kind} · {length} frames through frame {end}.")

    for i, image in enumerate(frames):
        current = image.astype(np.int16)
        if current.mean() < 10 and current.std() < 5:
            dark += 1
        else:
            run("Dark intervals", dark, i)
            dark = 0
        recent.append(blake2s(image.tobytes(), digest_size=16).digest())
        if previous is not None:
            change = float(np.abs(current-previous).mean())
            if change >= 45:
                mark("Abrupt changes", where(i), f"Mean grayscale change {change:.1f} of 255. Check scene or lighting.")
                if older is not None and differences[-1] >= 45 and np.abs(current-older).mean() <= 4:
                    mark("Single-frame returns", where(i-1), "A distinct frame between similar views. Check flash or transition.")
            if change <= .5:
                still += 1
            else:
                run("Still intervals", still+1, i)
                still = 0
            differences.append(change)
            if len(recent) == 6 and min(differences) >= 1 and len(set(recent)) == 6:
                first = seen.setdefault(tuple(recent), i)
                if i-first >= 6 and i-last_match >= 6:
                    mark("Repeated moving blocks", where(i-5), f"Six matching reduced frames also begin at {where(first-5)}.")
                    last_match = i
        older, previous = previous, current
    similar_motion(r,frames,mark,where)
    run("Dark intervals", dark, n)
    run("Still intervals", still+1, n)
    for name, code, detail, review in [
        ("Similar moving blocks","VIDEO_SIMILAR","Similar motion occurs at separate positions. Compare both sequences for loops, replay or recurring action. This cannot establish manipulation.",True),
        ("Repeated moving blocks","VIDEO_REPEAT","Six-frame moving sequences match. Check loops or replay.",True),
        ("Single-frame returns","FRAME_RETURN","A brief visual change returns to a similar view. Check flashes.",True),
        ("Still intervals","STILL_RUN","Six or more near-static frames. Slides and stationary scenes are common causes.",False),
        ("Dark intervals","VIDEO_DARK","Six or more nearly black frames. Check fades and lighting.",False),
        ("Abrupt changes","SCENE_STEP","Abrupt visual changes can occur at ordinary scene boundaries.",False)]:
        if code=="VIDEO_SIMILAR" and n<12:
            continue
        r.measure(name, counts[name])
        if counts[name]:
            r.note(code, detail, review)
    r.limit("Up to two track locations per indicator. Times relative to first frame. Reduced frames can miss small or recompressed edits. These patterns cannot establish AI generation, insertion or deletion.")


def scan(r, path, ext, duration):
    args = input_args(path, ext)
    def read(command, timeout):
        return subprocess.check_output(command, stdin=subprocess.DEVNULL,
                                       stderr=subprocess.DEVNULL, timeout=timeout)
    try:
        raw = read(["ffmpeg","-v","error","-nostdin","-xerror","-threads","1",*args,
                    "-map","0:v:0","-an","-sn","-dn","-t",str(SECONDS),"-vf","scale=96:54",
                    "-fps_mode","passthrough","-frames:v",str(MAX+1),"-threads","1",
                    "-pix_fmt","gray","-f","rawvideo","pipe:1"], 45)
    except (OSError, subprocess.SubprocessError):
        r.limit("Continuous video decode failed or timed out.", True)
        return
    if len(raw)%SIZE:
        r.limit("Incomplete frame data.", True)
        return
    frames = np.frombuffer(raw, dtype=np.uint8).reshape(-1,SIZE)
    if len(frames)>MAX or (duration and duration>SECONDS):
        r.limit("Continuous video limited to 9,000 frames or 300 seconds.", True)
    frames = frames[:MAX]
    times = None
    try:
        data = read(["ffprobe","-v","error","-threads","1","-select_streams","v:0",
                     "-read_intervals",f"%+#{len(frames)+1}","-show_entries",
                     "frame=best_effort_timestamp_time","-of","csv=p=0",*args], 30)
        rows = [line.split(b",")[0] for line in data.splitlines() if line.strip()]
        if len(rows) >= len(frames) > 0:
            pts = np.array(rows[:len(frames)], dtype=float)
            if np.isfinite(pts).all():
                times = pts-pts[0]
    except (ValueError, OSError, subprocess.SubprocessError):
        pass
    analyze(r, frames, times)


def similar_motion(r,frames,mark,where):
    """Index spatial patterns, then compare six views and their five changes."""
    n=len(frames)
    if n<12:
        r.limit("At least 12 frames needed for two separate six-frame sequences.")
        return
    small=frames.reshape(n,18,3,32,3).mean(axis=(2,4),dtype=np.float32).reshape(n,576)
    small-=small.mean(axis=1,keepdims=True)
    spread=small.std(axis=1)
    small/=np.maximum(spread[:,None],.01)
    motion=np.diff(small,axis=0)
    strength=np.sqrt(np.mean(motion**2,axis=1))
    motion/=np.maximum(strength[:,None],.01)
    # Four partial sign patterns per frame. Multiple buckets tolerate some bit flips.
    keys=np.packbits(small[:,::9]>0,axis=1).view(">u2")
    buckets=defaultdict(list)
    last=-6
    for i in range(n-5):
        if spread[i:i+6].min()<4 or strength[i:i+5].min()<.08:
            continue
        candidates={}
        for slot,key in enumerate(keys[i]):
            refs=buckets[slot,int(key)]
            if i-last>=6:
                for j in refs:
                    if i-j>=6:
                        candidates[j]=None
            if len(refs)<3:
                refs.append(i)
        for j in candidates:
            if np.mean(small[i]*small[j])<.96:
                continue
            spatial=np.mean(small[i:i+6]*small[j:j+6],axis=1)
            if spatial.min()<.96:
                continue
            changes=np.mean(motion[i:i+5]*motion[j:j+5],axis=1)
            if changes.min()<.80 or np.array_equal(frames[i:i+6],frames[j:j+6]):
                continue
            mark("Similar moving blocks",where(i),
                 f"Six frames resemble {where(j)} onward. Minimum frame correlation {spatial.min():.3f}, motion correlation {changes.min():.3f}.")
            last=i
            break
    r.limit("Similarity compares six consecutive 32 × 18 grayscale views and their changes. Up to three references per pattern. Low motion, cropping, strong compression and speed changes can hide matches. Correlations are similarity measurements.")
