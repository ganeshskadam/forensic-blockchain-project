"""Bounded still-image checks on decoded pixels and structured fields."""
import io
import re
from collections import defaultdict
import numpy as np
from PIL import Image, ImageChops, ImageFilter


def tool_fields(r, im):
    tags = dict(im.info)
    tags["EXIF:Software"] = im.getexif().get(305)
    r.tags(tags)
    params = str(tags.get("parameters", ""))[:32768]
    if all(re.search(r"(?:^|[,\n])\s*"+field+r"\s*:", params, re.I)
           for field in ("Steps", "Sampler", "Seed")):
        r.origin("GENERATION_SETTINGS", "The image contains generation settings with steps, sampler and seed. Parameters may be copied or edited.")
    workflow = str(tags.get("prompt", ""))[:65536]
    if re.search(r'"class_type"\s*:\s*"KSampler(?:Advanced)?"', workflow) and re.search(
            r'"class_type"\s*:\s*"(?:CLIPTextEncode|CheckpointLoaderSimple|VAEDecode)"', workflow):
        r.origin("GENERATION_WORKFLOW", "Embedded workflow references a sampler and generation nodes. This does not verify the image's history.")
    if im.getexif().get(271) or im.getexif().get(272):
        r.note("CAMERA_TAGS", "Camera make or model metadata is present. Camera tags can be edited.")


def repeated_tiles(r, gray):
    # Exact non-flat repeats only. Group equal offsets to reduce isolated coincidences.
    h,w = gray.shape
    blocks = gray[:h//16*16,:w//16*16].reshape(h//16,16,w//16,16).transpose(0,2,1,3)
    texture = blocks.std(axis=(2,3))
    seen, offsets = {}, defaultdict(int)
    for y,x in zip(*np.where(texture >= 15)):
        key = blocks[y,x].tobytes()
        if key in seen:
            a,b = seen[key]
            if max(y-a,abs(x-b))>=3:
                offsets[(int(y-a),int(x-b))]+=1
        else:
            seen[key]=(y,x)
    most=max(offsets.values(),default=0)
    r.measure("Repeated textured tiles at one offset", most)
    if most>=4:
        dy,dx=max(offsets,key=offsets.get)
        r.note("REPEATED_TILES", f"{most} identical textured 16×16 tiles share a displacement of {dx*16}, {dy*16} pixels in the working image. Inspect repeated graphics, patterns or copied regions.", True)


def inspect(r,path,ext,meta):
    if ext == "png":
        from .png_claims import inspect as read_claims
        read_claims(r, path)
    with Image.open(path) as im:
        if im.width*im.height>32_000_000:
            r.limit("Image exceeds the 32 MP supplementary inspection limit.",True)
            return
        expected={"jpg":"JPEG","jpeg":"JPEG","heif":"HEIF","heic":"HEIF"}.get(ext,ext.upper())
        if im.format!=expected:
            r.note("DECODER_CONFLICT","The image decoder reported a different format from the file extension.",True)
        if getattr(im,"n_frames",1)>1:
            r.limit("Only the first image was inspected.",True)
        tool_fields(r, im)
        r.measure("Decoded format",im.format)
        r.measure("Source pixels",f"{im.width} × {im.height}")
        jpeg_map=None
        if im.format=="JPEG" and im.width*im.height<=12_000_000:
            rgb=im.convert("RGB")
            buffer=io.BytesIO()
            rgb.save(buffer,"JPEG",quality=90,subsampling=2)
            buffer.seek(0)
            with Image.open(buffer) as encoded:
                diff=ImageChops.difference(rgb,encoded).convert("L")
                hist=np.asarray(diff.histogram(),dtype=np.float64)
            r.measure("JPEG mean absolute residual (0–255)",round(float(hist @ np.arange(256)/hist.sum()),3))
            r.measure("JPEG residual ≥ 16 (%)",round(float(hist[16:].sum()*100/hist.sum()),3))
            r.covered("Quality 90 JPEG recompression of the decoded image before resizing.")
            diff.thumbnail((1024,1024))
            jpeg_map=np.asarray(diff)
            del rgb,diff,buffer
        elif im.format=="JPEG":
            r.limit("JPEG residual skipped above 12 MP.",True)
        orientation=im.getexif().get(274,1)
        original=im.size
        im.thumbnail((1024,1024))
        r.data["image_grid"]=dict(width=im.width,height=im.height,source=list(original),orientation=orientation)
        mono=im.convert("L")
    r.covered(f"Metadata and {mono.width} × {mono.height} luminance samples. No preview watermark.")
    if min(mono.size)<64:
        r.limit("Too small for reliable tile and frequency measurements.",True)
        return
    g=np.asarray(mono)
    from .local_image import inspect as local_check
    local_check(r,g,jpeg_map)
    from .edits import regions
    regions(r,g)
    from .geometry import inspect as geometry_check
    geometry_check(r,g)
    from .geometry import seams
    seams(r,g)
    repeated_tiles(r,g)
    a=g.astype(np.float32)
    dx,dy=np.diff(a,axis=1),np.diff(a,axis=0)
    edges=(np.count_nonzero(abs(dx)>30)+np.count_nonzero(abs(dy)>30))/(dx.size+dy.size)
    r.measure("Strong neighbouring differences (%)",round(float(edges)*100,2))
    residual=a-np.asarray(mono.filter(ImageFilter.GaussianBlur(1)))
    h,w=g.shape
    noise=residual[:h//32*32,:w//32*32].reshape(h//32,32,w//32,32).std(axis=(1,3))
    lo,hi=np.percentile(noise,[10,90])
    r.measure("Local residual SD · 10th percentile",round(float(lo),2))
    r.measure("Local residual SD · 90th percentile",round(float(hi),2))
    # Compare an interior block with all eight neighbours. Strong edges can mimic edits.
    if min(noise.shape)>=5:
        from numpy.lib.stride_tricks import sliding_window_view
        from .edits import event
        neighbours=sliding_window_view(noise,(3,3)).reshape(noise.shape[0]-2,noise.shape[1]-2,9)
        surround=np.delete(neighbours,4,axis=2)
        center=noise[1:-1,1:-1]
        baseline=np.median(surround,axis=2)
        contrast=np.abs(center-baseline)
        unusual=(contrast>=8)&(np.maximum(center,baseline)>=4*np.maximum(1,np.minimum(center,baseline)))&(surround.std(axis=2)<3)
        points=np.argwhere(unusual)
        r.measure("Isolated residual changes",len(points))
        for y,x in sorted(points,key=lambda pt:-contrast[tuple(pt)])[:3]:
            event(r,f"({32*(x+1)}, {32*(y+1)}) · 32 × 32 pixels",
                  f"Residual spread {center[y,x]:.1f} versus nearby median {baseline[y,x]:.1f}. Check texture, lettering and focus.",[(32*(x+1),32*(y+1),32,32)])
        if len(points):
            r.note("LOCAL_RESIDUAL","An isolated area differs from its neighbours. Compare with an earlier copy before inferring a pasted region.",True)
    if hi>=12 and lo<2:
        r.note("TEXTURE_SPREAD","Smooth and detailed regions coexist. Focus, graphics and compression affect this measurement.")
    window=(a-a.mean())*np.hanning(h)[:,None]*np.hanning(w)[None,:]
    power=abs(np.fft.fft2(window))**2
    radius=np.fft.fftfreq(h)[:,None]**2+np.fft.fftfreq(w)[None,:]**2
    if power.sum()>1e-8:
        r.measure("FFT energy above 0.25 cycles/pixel (%)",round(float(power[radius>.0625].sum()/power.sum())*100,2))
    else:
        r.limit("Uniform image. Frequency distribution is undefined.",True)
    r.limit("Dimensions, missing EXIF, compression and smoothness cannot establish AI generation. Tile matching misses rotations, scaling and many recompressed edits.")
