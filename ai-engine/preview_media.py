"""Render one verified input in a private working directory."""
import base64
import io
import json
import resource
import subprocess
import sys, re, zipfile
import xml.etree.ElementTree as ET
from pathlib import Path
from PIL import ImageChops, Image, ImageDraw, ImageFont, ImageOps

Image.MAX_IMAGE_PIXELS = 32_000_000


def stamp(size, label):
    layer = Image.new("RGBA", size)
    draw = ImageDraw.Draw(layer)
    font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 14)
    for y in range(24, size[1], 125):
        for x in range(12, size[0], 240):
            draw.text((x, y), label.split(" | ")[0], font=font,
                      fill=(255, 255, 255, 155), stroke_width=1, stroke_fill=(0, 0, 0, 70))
    draw.rectangle((0, size[1]-30, size[0], size[1]), fill=(0, 0, 0, 185))
    draw.text((8, size[1]-24), label, font=font, fill="white")
    return layer


def run(*args):
    subprocess.run(args, check=True, timeout=12, stdin=subprocess.DEVNULL,
                   stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def office(raw, ext):
    # Read selected XML members only. No extraction, relationships or macros.
    with zipfile.ZipFile(io.BytesIO(raw)) as archive:
        if len(archive.infolist()) > 4096:
            raise ValueError()
        def xml(name):
            with archive.open(name) as stream:
                chunk = stream.read(4_000_001)
            if len(chunk) > 4_000_000 or b"<!DOCTYPE" in chunk or b"\x00" in chunk:
                raise ValueError()
            return ET.fromstring(chunk)

        def text(node):
            return "".join(t.text or "" for t in node.iterfind(".//{*}t"))
        if ext == "xlsx":
            shared = []
            if "xl/sharedStrings.xml" in archive.namelist():
                shared = [text(n) for n in xml("xl/sharedStrings.xml").iterfind(".//{*}si")]
            def cell(c):
                value = c.findtext("{*}v") or ""
                if c.get("t") == "s":
                    if not value.isdecimal():
                        raise ValueError()
                    return shared[int(value)]
                return text(c) if c.get("t") == "inlineStr" else value
            sheet = xml("xl/worksheets/sheet1.xml")
            lines = (" | ".join(cell(c)[:500] for c in row.findall("{*}c")[:40])
                     for row in sheet.iterfind(".//{*}row"))
            note = "Sheet 1 XML · Stored values only · Up to 40 cells per row"
        else:
            part = "word/document.xml" if ext == "docx" else "ppt/slides/slide1.xml"
            lines = (text(n) for n in xml(part).iterfind(".//{*}p"))
            note = "Document text" if ext == "docx" else "Slide 1 XML · Text only"
        result = ""
        for line in lines:
            if line.strip():
                result += line + "\n"
            if len(result) >= 8000:
                break
        return dict(mime="text/plain", content=result[:8000] or "No readable text in this section.",
                    note=note + " · Excerpt only, no formatting or embedded objects")


def inspection_maps(frame, label, budget):
    """Compute from the oriented display copy before any watermark or padding."""
    import os
    os.environ["OPENBLAS_NUM_THREADS"] = "1"
    os.environ["OMP_NUM_THREADS"] = "1"
    import numpy as np
    from PIL import ImageFilter
    w,h = frame.size
    if min(w,h)<16:
        return {}
    rgb = Image.new("RGB",frame.size,"#172122")
    rgb.paste(frame,mask=frame.getchannel("A"))
    lum = rgb.convert("L")
    a = np.asarray(lum,dtype=np.float32)
    result = {}
    def render(name, values, scale, spectral=False):
        nonlocal budget
        level = np.uint8(np.clip(values * (255/max(scale,1e-6)),0,255))
        palette = np.array([[9,18,39],[27,76,128],[22,192,174],[255,211,87],[255,249,231]])
        lut = np.stack([np.interp(np.arange(256),[0,64,128,192,255],c) for c in palette.T],axis=1)
        colored = Image.fromarray(lut.astype(np.uint8)[level])
        if not spectral:
            colored = colored.resize((w,h))
        out = Image.new("RGB",(max(640,colored.width),colored.height+30),"#172122")
        out.paste(colored,((out.width-colored.width)//2,0))
        mark = stamp(out.size,label)
        out.paste(mark,mask=mark)
        buf = io.BytesIO()
        out.save(buf,"JPEG",quality=82)
        if buf.tell()<=budget:
            result[name]=base64.b64encode(buf.getvalue()).decode()
            budget-=buf.tell()
    residual = np.abs(a-np.asarray(lum.filter(ImageFilter.GaussianBlur(1))))
    render("noise",residual,24)
    dy,dx = np.gradient(a)
    render("edges",np.hypot(dx,dy),64)
    # A central square avoids stretching frequencies on wide images.
    n=min(w,h,512)
    y,x=(h-n)//2,(w-n)//2
    crop=a[y:y+n,x:x+n]
    window=np.hanning(n)
    amp=np.abs(np.fft.fftshift(np.fft.fft2((crop-crop.mean())*window[:,None]*window[None,:])))
    peak=float(amp.max())
    db=20*np.log10(np.maximum(amp/max(peak,1e-8),1e-4))
    render("spectrum",db+80,80,True)
    result["crop"]=n
    # Group exact non-flat luminance tile pairs by their shared displacement.
    tiles=np.asarray(lum)[:h//16*16,:w//16*16].reshape(h//16,16,w//16,16).transpose(0,2,1,3)
    seen,groups={},{}
    for y,x in zip(*np.where(tiles.std(axis=(2,3))>=15)):
        key=tiles[y,x].tobytes()
        y,x=int(y),int(x)
        matches=seen.setdefault(key,[])
        for yy,xx in matches:
            if max(abs(x-xx),y-yy)>=3:
                groups.setdefault((y-yy,x-xx),[]).append((yy,xx,y,x))
        if len(matches)<8:
            matches.append((y,x))
    pairs=max(groups.values(),key=len,default=[])
    result["pairs"]=len(pairs)
    if len(pairs)>=4:
        overlay=a*.18
        for y0,x0,y1,x1 in pairs:
            for y,x,level in [(y0,x0,128),(y1,x1,192)]:
                overlay[16*y:16*y+16,16*x:16*x+16]=level
        render("repeat",overlay,255)
    return result


def jpeg_residual(image):
    # Compare in stored pixel order to preserve the JPEG block grid.
    rgb = image.convert("RGB")
    encoded = io.BytesIO()
    rgb.save(encoded, "JPEG", quality=90, subsampling=2)
    encoded.seek(0)
    with Image.open(encoded) as again:
        diff = ImageChops.difference(rgb, again)
    diff = diff.point([min(255, v * 12) for v in range(256)] * 3)
    diff.thumbnail((1200, 1200))
    orientation = image.getexif().get(274, 1)
    if orientation in range(2, 9):
        diff.getexif()[274] = orientation
        diff = ImageOps.exif_transpose(diff)
    return diff


def video_index():
    # Process only the already watermarked local derivative. Limit decoded output.
    raw = subprocess.check_output([
        "ffmpeg", "-nostdin", "-v", "error", "-threads", "1", "-i", "clip.mp4",
        "-map", "0:v:0", "-vf", "scale=160:90", "-frames:v", "300",
        "-threads", "1", "-f", "rawvideo", "-pix_fmt", "rgb24", "pipe:1"
    ], timeout=3, stdin=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    size = 160 * 90 * 3
    if not raw or len(raw) % size:
        raise ValueError()
    previous = None
    scores, dark, thumbs = [], [], []
    for index in range(len(raw)//size):
        frame = Image.frombytes("RGB", (160, 90), raw[index*size:(index+1)*size])
        # Ignore the footer strip. The repeated watermark and padding remain.
        gray = frame.crop((0, 0, 160, 82)).convert("L")
        pixels = gray.width * gray.height
        if sum(gray.histogram()[:25]) >= pixels * .90:
            dark.append(index)
        score = 0
        if previous is not None:
            delta = ImageChops.difference(previous, gray).histogram()
            score = round(sum(i*n for i, n in enumerate(delta)) / (255*pixels) * 100, 2)
        scores.append(score)
        previous = gray
        if index % 20 == 0:
            buf = io.BytesIO()
            frame.save(buf, "JPEG", quality=65)
            thumbs.append(base64.b64encode(buf.getvalue()).decode())
    return dict(fps=20, scores=scores, dark=dark, thumbs=thumbs)


def convert(raw, ext, label, page=1):
    if ext in ("mp4", "mov", "wav", "mp3", "m4a", "aac", "flac", "ogg", "opus"):
        source = Path("source." + ext)
        source.write_bytes(raw)
        fmt = "mov" if ext in ("mp4", "mov", "m4a") else ext
        if ext == "opus":
            fmt = "ogg"
        if ext == "aac" and raw[4:8] == b"ftyp":
            fmt = "mov"
        args = ["ffmpeg", "-nostdin", "-v", "error", "-filter_complex_threads", "1",
                "-threads", "1", "-protocol_whitelist", "file", "-f", fmt, "-i", str(source)]
        if ext in ("mov", "mp4"):
            stamp((640, 360), label).save("mark.png")
            run(*args, "-i", "mark.png", "-filter_complex",
                "[0:v:0]scale=640:360:force_original_aspect_ratio=decrease,"
                "pad=640:360:(ow-iw)/2:(oh-ih)/2,setsar=1[v];"
                "[v][1:v]overlay=0:0,format=yuv420p[out]",
                "-map", "[out]", "-an", "-map_metadata", "-1", "-map_chapters", "-1",
                "-t", "15", "-r", "20", "-fps_mode", "cfr", "-c:v", "libx264", "-threads", "1",
                "-preset", "veryfast", "-maxrate", "1M", "-bufsize", "2M", "clip.mp4")
            clip = Path("clip.mp4").read_bytes()
            details = dict(note="First 15 seconds or less · Muted")
            try:
                index = video_index()
                if len(clip) + sum(len(t) for t in index["thumbs"]) <= 4 << 20:
                    details["videoIndex"] = index
            except (subprocess.SubprocessError, ValueError, OSError, MemoryError):
                pass  # Playback remains available when optional indexing fails.
            return "video/mp4", clip, details
        run(*args, "-abort_on", "empty_output", "-map", "0:a:0", "-vn", "-t", "15", "-ar", "22050", "-af", "aformat=channel_layouts=mono|stereo",
            "-map_metadata", "-1", "-map_chapters", "-1", "-c:a", "libmp3lame",
            "-b:a", "128k", "clip.mp3")
        return "audio/mpeg", Path("clip.mp3").read_bytes(), "First 15 seconds or less · Audio has no embedded mark"

    formats = {"jpg": "JPEG", "jpeg": "JPEG", "png": "PNG", "webp": "WEBP",
               "heic": "HEIF", "heif": "HEIF", "pdf": "PNG"}
    if ext in ("heic", "heif"):
        from pillow_heif import register_heif_opener
        register_heif_opener()
    if ext == "pdf":
        if not raw.startswith(b"%PDF-"):
            raise ValueError()
        Path("source.pdf").write_bytes(raw)
        info = subprocess.check_output(["pdfinfo","source.pdf"],timeout=4)
        pages = int(re.search(rb"(?m)^Pages:\s+(\d+)", info)[1])
        if not 1 <= page <= pages:
            raise ValueError()
        run("pdftoppm", "-f", str(page), "-l", str(page), "-singlefile", "-scale-to", "1200", "-png", "source.pdf", "page")
        raw = Path("page.png").read_bytes()
    with Image.open(io.BytesIO(raw), formats=[formats[ext]]) as image:
        if image.width * image.height > Image.MAX_IMAGE_PIXELS:
            raise ValueError()
        meta = dict(format=image.format, width=image.width, height=image.height, mode=image.mode)
        residual = None
        if ext in ("jpg", "jpeg") and image.width * image.height <= 12000000:
            try:
                residual = jpeg_residual(image)
            except (ValueError, MemoryError, OSError):
                pass
        meta["orientation"]=image.getexif().get(274,1)
        image.thumbnail((1200, 1200))
        frame = ImageOps.exif_transpose(image).convert("RGBA")
    output = Image.new("RGB", (max(640, frame.width), frame.height+30), "#172122")
    output.paste(frame, ((output.width-frame.width)//2, 0), frame)
    mark = stamp(output.size, label)
    output.paste(mark, mask=mark)
    buf = io.BytesIO()
    output.save(buf, "JPEG", quality=84)
    if ext == "pdf":
        return "image/jpeg", buf.getvalue(), dict(page=page, pages=pages)
    meta["frame"]=[(output.width-frame.width)//2,0,frame.width,frame.height]
    details = dict(note="Watermarked copy", imageInfo=meta)
    if residual is not None and residual.size == frame.size:
        layer = Image.new("RGB", output.size, "#172122")
        layer.paste(residual, ((output.width-frame.width)//2, 0))
        layer.paste(mark, mask=mark)
        extra = io.BytesIO()
        layer.save(extra, "JPEG", quality=88)
        if buf.tell() + extra.tell() <= 4 << 20:
            details["ela"] = base64.b64encode(extra.getvalue()).decode()
    budget = (4 << 20) - buf.tell() - (extra.tell() if "ela" in details else 0)
    try:
        meta["maps"] = inspection_maps(frame,label,budget)
    except (ImportError,MemoryError,OSError,ValueError,RuntimeError):
        meta["maps"] = {}
    return "image/jpeg", buf.getvalue(), details


if __name__ == "__main__":
    for key, value in [(resource.RLIMIT_AS, 1536 << 20), (resource.RLIMIT_FSIZE, 36 << 20),
                       (resource.RLIMIT_CPU, 15), (resource.RLIMIT_CORE, 0)]:
        resource.setrlimit(key, (value, value))
    try:
        raw = sys.stdin.buffer.read(32 << 20)
        ext, label = sys.argv[1:3]
        if ext in ("docx", "xlsx", "pptx"):
            print(json.dumps(office(raw, ext)))
            sys.exit()
        mime, data, note = convert(raw, ext, label, int(sys.argv[3]) if len(sys.argv)>3 else 1)
        if not data or len(data) > 4 << 20:
            raise ValueError()
        print(json.dumps(dict(mime=mime, content=base64.b64encode(data).decode(), **(note if isinstance(note,dict) else dict(note=note)))))
    except (ImportError, FileNotFoundError):
        print('{"missing":true}')
