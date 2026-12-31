"""Measure contiguous windows in original media using the existing local decoders."""
import json
import math
import subprocess
import numpy as np

DEMUX = {"m4a":"mov","mp4":"mov","mov":"mov","opus":"ogg"}


def input_args(path,ext):
    fmt=DEMUX.get(ext,ext)
    if ext=="aac":
        with path.open("rb") as f:
            if f.read(8)[4:8]==b"ftyp":
                fmt="mov"
    return ["-protocol_whitelist","file","-f",fmt,"-i",str(path.resolve())]


def run(args):
    return subprocess.check_output(args,stdin=subprocess.DEVNULL,stderr=subprocess.DEVNULL,timeout=10)


def probe(path,ext):
    fields=("format=duration:format_tags=encoder,software,generator,writing_application:"
            "stream=codec_type,codec_name,start_time,duration,avg_frame_rate:"
            "stream_tags=encoder,software,generator")
    return json.loads(run(["ffprobe","-v","error","-of","json","-show_entries",fields,*input_args(path,ext)]))


def seconds(value):
    try:
        t=float(value)
        return t if math.isfinite(t) else None
    except (ValueError,TypeError):
        return None


def windows(duration):
    if not duration or duration<=4:
        return [0.]
    if duration<12:
        return [float(t) for t in range(0,math.ceil(duration),4)]
    return [0.,(duration-4)/2,duration-4]


def audio_stats(raw):
    signal=np.frombuffer(raw,dtype="<f4")
    if signal.size<320 or not np.all(np.isfinite(signal)):
        raise ValueError("Audio too short")
    frames=signal[:signal.size//320*320].reshape(-1,320).astype(np.float64)
    rms=np.sqrt(np.mean(frames**2,axis=1))
    db=20*np.log10(np.maximum(rms,1e-6))
    quiet=db < -50
    changes=np.diff(np.r_[False,quiet,False].astype(np.int8))
    starts,ends=np.where(changes==1)[0],np.where(changes==-1)[0]
    long=[(int(a),int(b)) for a,b in zip(starts,ends) if b-a>=15]
    peaks=np.mean(abs(signal)>=.99)
    power=abs(np.fft.rfft(frames*np.hanning(320),axis=1))
    power[:,0]=0
    shape=power/np.maximum(power.sum(axis=1,keepdims=True),1e-9)
    shift=np.sum(abs(np.diff(shape,axis=0)),axis=1)/2
    # Compare active windows only. Do not bridge unobserved intervals.
    active=(db[:-1]>-45)&(db[1:]>-45)
    jumps=np.where(active & (shift>.65) & (abs(np.diff(db))>=10))[0]+1
    floor=np.percentile(db,10)
    return dict(segments=len(frames), quiet=long, clipping=float(peaks), floor=float(floor),
                peak=float(np.max(abs(signal))),jumps=jumps.tolist(),
                flux=float(shift[active].max()) if np.any(active) else 0.)


def video_stats(raw):
    if not raw or len(raw)%(96*54):
        raise ValueError("No complete frames")
    frames=np.frombuffer(raw,dtype=np.uint8).reshape(-1,54,96)
    diffs=abs(np.diff(frames.astype(np.int16),axis=0)).mean(axis=(1,2))
    static=diffs<=.5
    change=np.diff(np.r_[False,static,False].astype(np.int8))
    freezes=[(int(a),int(b)) for a,b in zip(np.where(change==1)[0],np.where(change==-1)[0]) if b-a>=5]
    return dict(count=len(frames), repeats=int(static.sum()), freezes=freezes,
                cuts=(np.where(diffs>=45)[0]+1).tolist(),
                dark=int((np.mean(frames<=24,axis=(1,2))>=.9).sum()))


def audio(r,samples):
    quiet=jumps=0
    max_clip=max_peak=max_flux=0.
    floor=[]
    for start,raw in samples:
        from .edits import sound
        sound(r,start,raw)
        info=audio_stats(raw)
        r.covered(f"Audio from {start:.2f} s · {info['segments']*.02:.2f} s measured at 16 kHz mono.")
        floor.append(info["floor"])
        max_clip=max(max_clip,info["clipping"])
        max_peak=max(max_peak,info["peak"])
        max_flux=max(max_flux,info["flux"])
        quiet+=len(info["quiet"])
        jumps+=len(info["jumps"])
        if info["jumps"]:
            t=start+info["jumps"][0]*.02
            r.note("AUDIO_TRANSITION",f"First large spectral and level transition near {t:.2f} s. Compare with speech, music or recording changes.",True)
        if info["quiet"]:
            a,b=info["quiet"][0]
            r.note("QUIET_INTERVAL",f"First quiet interval near {start+a*.02:.2f}–{start+b*.02:.2f} s. Pauses can occur naturally.")
    r.measure("Quiet runs ≥ 300 ms below −50 dBFS",quiet)
    r.measure("Peak absolute sample",round(max_peak,4))
    r.measure("Highest near-full-scale share (%)",round(max_clip*100,3))
    r.measure("Largest active spectrum change (0–1)",round(max_flux,3))
    r.measure("Spectral and level transitions",jumps)
    r.measure("Window 10th percentiles (dBFS)",", ".join(f"{v:.1f}" for v in floor))
    if max_clip>=.01:
        r.note("NEAR_CLIPPING","At least 1% of samples in one window reached 0.99 absolute amplitude. Check gain and clipping.",True)
    if len(floor)>1 and max(floor)-min(floor)>20:
        r.note("LEVEL_SPREAD","Low-level sound differs by over 20 dB between windows. This can reflect a pause or change of background.")
    if max_peak<.003:
        r.limit("All measured windows have very little audible signal.",True)
    r.limit("A transition requires a 10 dB level change and over 0.65 normalized spectral distance in adjacent active 20 ms windows. This does not identify a splice or a cloned voice.")


def video(r,samples,v,a):
    count=dark=repeats=cuts=freezes=0
    for start,raw in samples:
        from .edits import motion,event
        motion(r,start,raw)
        info=video_stats(raw)
        for frame in info["cuts"][:3]:
            event(r,f"Window {start:.2f} s · frame {frame+1}","Sharp scene or lighting change.")
        for first,last in info["freezes"][:2]:
            event(r,f"Window {start:.2f} s · frames {first+1}–{last+1}","Near-static interval. Check for frozen video or a still subject.")
        count+=info["count"]
        dark+=info["dark"]
        repeats+=info["repeats"]
        cuts+=len(info["cuts"])
        freezes+=len(info["freezes"])
        r.covered(f"Video from {start:.2f} s · {info['count']} consecutive reduced frames.")
        if info["cuts"]:
            r.note("SCENE_STEP",f"Brightness changed sharply at relative frame {info['cuts'][0]+1} in the {start:.2f} s window. Check lighting or a scene cut.")
        if info["freezes"]:
            x,y=info["freezes"][0]
            r.note("STILL_RUN",f"Near-identical frames {x+1}–{y+1} in the {start:.2f} s window. A stationary camera or still graphic can explain this.")
    r.measure("Frames inspected",count)
    r.measure("Near-identical adjacent pairs",repeats)
    r.measure("Still runs ≥ 6 frames",freezes)
    r.measure("Dark frames",dark)
    r.measure("Large changes ≥ 45 gray levels",cuts)
    if count<2:
        r.limit("Too few frames for temporal comparison.",True)
    if a:
        for key,title in [("start_time","Start offset"),("duration","Duration difference")]:
            vt,at=seconds(v.get(key)),seconds(a.get(key))
            if vt is None or at is None:
                r.limit(f"{title} unavailable in stream metadata.")
                continue
            gap=abs(vt-at)
            r.measure(title+" (s)",round(gap,3))
            if gap>.5:
                r.note("AV_"+key.upper(),f"Audio/video {title.lower()} exceeds 0.50 s. Inspect edit lists, encoder delay or trimmed tracks.",True)
    else:
        r.note("VIDEO_ONLY","The container declares no audio stream.")
    r.limit("Frames are reduced to 96 × 54. Near-identical pairs differ by ≤ 0.5 gray levels on average. Track timing cannot verify lip synchronization or detect a deepfake.")


def inspect(r,path,ext,meta):
    obj=probe(path,ext)
    fmt=obj.get("format",{})
    streams=obj.get("streams",[])
    for item in [fmt,*streams]:
        r.tags(item.get("tags",{}))
    sound=next((s for s in streams if s.get("codec_type")=="audio"),None)
    visual=next((s for s in streams if s.get("codec_type")=="video"),None)
    is_audio=r.data["category"]=="audio"
    stream=sound if is_audio else visual
    if not stream:
        r.limit("Expected stream unavailable.",True)
        return
    duration=seconds(stream.get("duration")) or seconds(fmt.get("duration"))
    r.measure("Primary codec",stream.get("codec_name"))
    r.measure("Reported seconds",duration)
    if not duration or duration<=0:
        r.limit("Duration unavailable. Detailed sampling covers the beginning only.",True)
    if sound:
        from .audio_scan import scan
        scan(r,path,ext,seconds(sound.get("duration")) or (duration if is_audio else None))
    if not is_audio:
        from .video_scan import scan as inspect_frames
        inspect_frames(r,path,ext,duration)
    samples=[]
    for start in windows(duration):
        args=["ffmpeg","-v","error","-nostdin","-threads","1","-ss",str(start),
              *input_args(path,ext),"-t","4","-threads","1"]
        if is_audio:
            args+=["-map","0:a:0","-ac","1","-ar","16000","-f","f32le","pipe:1"]
        else:
            args+=["-map","0:v:0","-vf","scale=96:54","-fps_mode","passthrough",
                   "-frames:v","120","-pix_fmt","gray","-f","rawvideo","pipe:1"]
        try:
            raw=run(args)
            if len(raw)<(1280 if is_audio else 96*54):
                raise ValueError()
            samples.append((start,raw))
        except (ValueError,subprocess.SubprocessError):
            r.limit(f"Window at {start:.2f} s could not be measured.",True)
    if samples:
        if is_audio:
            audio(r,samples)
        else:
            video(r,samples,visual,sound)
            r.limit("Frame numbers start at 1 in each decoded window. Frame changes do not establish AI generation.")
            if sound:
                track=[]
                for start,_ in samples:
                    try:
                        pcm=run(["ffmpeg","-v","error","-nostdin","-threads","1","-ss",str(start),
                                 *input_args(path,ext),"-t","4","-map","0:a:0","-ac","1","-ar","16000","-f","f32le","pipe:1"])
                        if len(pcm)<1280:
                            raise ValueError()
                        track.append((start,pcm))
                    except (ValueError,subprocess.SubprocessError):
                        r.limit("A video audio window was unavailable.",True)
                if track:
                    audio(r,track)
    r.limit("Separate detailed sampling uses up to three 4-second windows and 120 video frames per window. Positions are approximate. Continuous scan metrics can extend beyond those windows.")
