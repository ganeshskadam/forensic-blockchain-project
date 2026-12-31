"""Continuous first-track screening. No decoded samples retained in the report."""
import subprocess
import hashlib
import numpy as np
from .edits import event

RATE=16000
CAP=600


def analyze(r,pcm,reported=None):
    wave=np.frombuffer(pcm,dtype="<f4")
    if wave.size<320 or not np.isfinite(wave).all():
        raise ValueError("Invalid samples")
    truncated=wave.size>RATE*CAP
    wave=wave[:RATE*CAP]
    length=wave.size/RATE
    r.measure("Continuous audio seconds",round(length,4))
    r.covered(f"First audio track · 0 to {length:.3f} s decoded continuously at 16 kHz mono. Times are relative to the decoded track start.")
    if truncated or (reported and reported-length>max(.25,.005*reported)):
        r.limit("Audio scan ended before the reported end or reached the 600 s cap.",True)
    r.limit("Downmixing, compression and normal recording transitions can change these measurements. A detected change does not establish editing or voice synthesis.")
    # 20 ms frames. Use short batches to bound FFT memory.
    frames=wave[:len(wave)//320*320].reshape(-1,320)
    bands=[]
    levels=[]
    steps=[]
    matches=[]
    seen={}
    window=np.hanning(320)
    for start in range(0,len(frames),250):
        group=frames[start:start+250].astype(float)
        levels.extend(10*np.log10(np.maximum(1e-12,np.mean(group**2,axis=1))))
        spec=np.abs(np.fft.rfft(group*window,axis=1))[:,1:]
        spec=spec.reshape(len(group),8,20).sum(axis=2)
        bands.extend(spec/np.maximum(1e-10,spec.sum(axis=1,keepdims=True)))
        # Inspect the largest step per frame, including steps between frames.
        left=start*320
        segment=wave[left:left+group.size+1]
        diff=np.abs(np.diff(segment))
        if len(diff)<group.size:
            diff=np.pad(diff,(0,1))
        diff=diff.reshape(-1,320)
        for j in np.flatnonzero(diff.max(axis=1)>.18):
            i=left+int(j)*320+int(diff[j].argmax())
            if i<800 or i+801>=len(wave):
                continue
            # Compare both sides. Reject regularly recurring loud transitions.
            before=np.abs(np.diff(wave[i-800:i-2]))
            after=np.abs(np.diff(wave[i+3:i+801]))
            threshold=6*max(.005,float(np.percentile(before,95)),float(np.percentile(after,95)))
            if diff[j].max()>threshold and (not steps or i-steps[-1]>=1600):
                steps.append(i)
    levels=np.asarray(levels)
    bands=np.asarray(bands)
    # Exact 400 ms blocks, 100 ms stride, separated by at least 1 second.
    for i in range(0,len(wave)-6399,1600):
        block=wave[i:i+6400]
        if block.std()<.01:
            continue
        key=hashlib.sha256(block.tobytes()).digest()
        first=seen.setdefault(key,i)
        if i-first>=RATE and (not matches or i-matches[-1][1]>=6400):
            matches.append((first,i))
    gain_matches(r,wave)
    # Distinguish stable low-level shifts from a single change in volume.
    changes=[]
    gaps=[]
    silent=levels<=-80
    bounds=np.diff(np.r_[False,silent,False].astype(np.int8))
    for a,b in zip(np.flatnonzero(bounds==1),np.flatnonzero(bounds==-1)):
        if 2<=b-a<=25 and a and b<len(levels) and min(levels[a-1],levels[b])>-40:
            gaps.append((int(a),int(b)))
    for j in range(25,len(levels)-24,5):
        if changes and j-changes[-1]<50:
            continue
        a,b=levels[j-25:j],levels[j:j+25]
        if min(a.mean(),b.mean())<-65 or max(a.mean(),b.mean())>-24:
            continue
        if abs(a.mean()-b.mean())<9 or max(a.std(),b.std())>3:
            continue
        delta=np.abs(bands[j-25:j].mean(axis=0)-bands[j:j+25].mean(axis=0)).sum()/2
        if delta>.35:
            changes.append(j)
    for name,items in [("Isolated waveform steps",steps),("Exact repeated 400 ms blocks",matches),
                       ("Short near-silent gaps",gaps),("Stable low-level spectrum changes",changes)]:
        r.measure(name,len(items))
    if steps:
        r.note("WAVEFORM_STEP","An abrupt step exceeds both neighbouring signal levels. Listen for a splice, dropout or transient.",True)
    if matches:
        r.note("REPEATED_AUDIO","Identical decoded audio occurs at separated positions. Loops and repeated tones can explain this.",True)
    if gaps:
        r.note("SHORT_GAP","A short near-silent interval interrupts louder audio. Recording dropouts or deliberate muting can cause this.",True)
    if changes:
        r.note("BED_CHANGE","Level and spectral balance change between stable low-level intervals. Compare ambience, microphone changes and edits.",True)
    points=[]
    for i in steps[:4]:
        points.append(((i+1)/RATE,f"{(i+1)/RATE:.4f} s","Isolated waveform step. Listen on both sides."))
    for first,i in matches[:4]:
        points.append((i/RATE,f"{first/RATE:.2f} s ↔ {i/RATE:.2f} s","Identical 400 ms mono segments."))
    for a,b in gaps[:4]:
        points.append((a*.02,f"{a*.02:.2f}–{b*.02:.2f} s","Short near-silent gap."))
    for j in changes[:4]:
        points.append((j*.02,f"Near {j*.02:.2f} s","Level and spectrum changed across neighbouring half-second intervals."))
    for _,where,why in sorted(points):
        event(r,where,why)
    if len(points)<sum(map(len,(steps,matches,gaps,changes))):
        r.limit("Continuous scan lists up to four locations per indicator.")
    if len(frames)<50:
        r.limit("Under one second decoded. Background comparisons are incomplete.",True)


def scan(r,path,ext,reported):
    from .media import input_args
    try:
        pcm=subprocess.check_output(["ffmpeg","-nostdin","-v","error","-xerror","-threads","1",
            *input_args(path,ext),"-map","0:a:0","-vn","-sn","-dn","-t",str(CAP+1),
            "-ar",str(RATE),"-ac","1","-f","f32le","pipe:1"],stdin=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,timeout=40)
        analyze(r,pcm,reported)
    except (ValueError,subprocess.SubprocessError,OSError,MemoryError):
        r.limit("Continuous audio scan unavailable. Check decoder support, track duration and resource limits.",True)


def gain_matches(r,wave):
    """Candidate lookup by sample ordering, then verify the full 400 ms."""
    seen={}
    count=0
    last=-6400
    for i in range(0,len(wave)-6399,1600):
        block=wave[i:i+6400]
        pairs=block[::50]
        key=np.packbits(pairs[::2]>pairs[1::2]).tobytes()
        if key in (bytes(8),b"\xff"*8):
            continue
        refs=seen.setdefault(key,[])
        if i-last>=6400:
            for j in refs:
                if i-j<RATE:
                    continue
                a=wave[j:j+6400].astype(float)
                b=block.astype(float)
                a-=a.mean()
                b-=b.mean()
                x,y=np.dot(a,a),np.dot(b,b)
                if min(x,y)<6400*.005**2:
                    continue
                ratio=np.sqrt(y/x)
                if not .25<=ratio<=4 or abs(ratio-1)<.01:
                    continue
                corr=np.dot(a,b)/np.sqrt(x*y)
                if corr<.9999:
                    continue
                power=abs(np.fft.rfft(a*np.hanning(len(a))))**2
                if np.partition(power,-8)[-8:].sum()>.9*power.sum():
                    continue
                count+=1
                last=i
                if count<=4:
                    event(r,f"{j/RATE:.2f} s ↔ {i/RATE:.2f} s",
                          f"400 ms waveform correlation {corr:.5f}. Second level {20*np.log10(ratio):+.2f} dB relative to first.")
                break
        if len(refs)<3:
            refs.append(i)
    r.measure("Level-adjusted 400 ms matches",count)
    if count:
        r.note("AUDIO_GAIN_REPEAT","Similar waveform at different levels. Compare both times and check for playback loops or repeated source material.",True)
    r.limit("Level comparison uses 400 ms blocks every 100 ms, at least 1 s apart. Up to three references per pattern. Quiet or tonal blocks, timing shifts and re-encoding can hide matches.")
