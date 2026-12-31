"""ForensiChain deterministic supplementary screening. No confidence or authenticity verdict."""
from pathlib import Path
import json
import math
import re

GROUPS = {
    "image": "jpg jpeg png webp heic heif",
    "audio": "mp3 wav m4a aac flac ogg opus",
    "video": "mp4 mov",
    "text": "txt log csv json",
    "office": "docx xlsx pptx",
    "pdf": "pdf",
}
FORMAT = {ext: kind for kind, names in GROUPS.items() for ext in names.split()}
VERSION = "rules-1.13"
TOOLS = {
    "Stable Diffusion": r"stable[ _-]?diffusion|automatic1111",
    "ComfyUI": r"comfyui",
    "Midjourney": r"midjourney",
    "DALL-E": r"dall[ ._-]?e",
    "Adobe Firefly": r"adobe firefly",
    "Google Imagen": r"google imagen",
    "OpenAI image tool": r"gpt-image-\d+",
    "ElevenLabs": r"elevenlabs",
    "Suno": r"suno(?: ai)?",
    "Runway": r"runwayml",
    "Sora": r"openai sora",
    "AI writing tool": r"chatgpt|openai gpt",
}


def kind_for(path):
    return FORMAT.get(Path(path).suffix.lower().lstrip("."))


class Report:
    def __init__(self, ext):
        self.data = dict(version=VERSION, extension=ext, category=FORMAT[ext], metrics={},
                         findings=[], limitations=[], coverage=[], origin="UNDETERMINED")
        self.partial = False

    def measure(self, name, value):
        if value is None or isinstance(value, (list, dict)):
            return
        if isinstance(value, float) and not math.isfinite(value):
            return
        self.data["metrics"][name] = value if not isinstance(value, str) else value[:80]

    def note(self, code, description, review=False):
        if not any(f["code"] == code for f in self.data["findings"]):
            self.data["findings"].append(dict(code=code, description=description, review=review))

    def limit(self, text, partial=False):
        self.partial |= partial
        if text not in self.data["limitations"]:
            self.data["limitations"].append(text)

    def covered(self, text):
        self.data["coverage"].append(text)

    def origin(self, code, message):
        self.note(code, message, True)
        self.data["origin"] = "AI_GENERATION_METADATA_FOUND"

    def tags(self, tags):
        # Only named fields. Never infer origin from a file name, title, free text or author.
        for name, raw in tags.items():
            name = str(name).split(":")[-1].lower()
            if not isinstance(raw, str):
                continue
            value = raw[:4096].strip()
            if name == "digitalsourcetype":
                source = "".join(value.rstrip("/").rsplit("/", 1)[-1].lower().split())
                if source in ("trainedalgorithmicmedia", "compositewithtrainedalgorithmicmedia"):
                    self.origin("SOURCE_DECLARATION", "Digital source metadata declares synthetic or composite content. The declaration is unverified.")
            if name not in ("software","creatortool","producer","application","encoder","generator","writing_application"):
                continue
            for n, (label, pattern) in enumerate(TOOLS.items()):
                if re.search(r"(?<![a-z0-9])(?:" + pattern + r")(?![a-z0-9])", value, re.I):
                    self.origin(f"TOOL_{n:02d}", f"The {name} field references {label}. A tool reference can also come from editing or export.")

    def finish(self):
        d = self.data
        d["coverage_status"] = "PARTIAL" if self.partial else "CHECKS_COMPLETED"
        review = any(f["review"] for f in d["findings"])
        d["status"] = "REVIEW_REQUIRED" if review else ("INCONCLUSIVE" if self.partial else "NO_RULE_FLAGS")
        d["confidence_available"] = False
        json.dumps(d, allow_nan=False)
        return d


def screen(path, analysis, forensic):
    path = Path(path)
    ext = path.suffix.lower().lstrip(".")
    if ext not in FORMAT:
        return None
    r = Report(ext)
    advanced = forensic.get("advanced_metadata") or {}
    if FORMAT[ext] != "text":
        r.tags(advanced.get("embedded_metadata") or {})
    if advanced.get("status") != "COMPLETED":
        r.limit("Extended metadata was unavailable or incomplete.", True)
    if (forensic.get("metadata_assessment") or {}).get("file_type_consistency") == "MISMATCH":
        r.note("FORMAT_CONFLICT", "The detected file type differs from the extension. Check the source and export process.", True)
    if FORMAT[ext] != analysis.get("type") or analysis.get("error"):
        r.limit("The primary analyzer could not confirm this file type.", True)
        return r.finish()
    try:
        if FORMAT[ext] in ("office","text","pdf"):
            from .edits import history
            history(r,analysis.get("metadata") or {},advanced)
        if ext in ("mp4","mov","m4a","heic","heif"):
            from .png_claims import inspect as provenance
            provenance(r,path,bmff=True)
        if FORMAT[ext] == "image":
            from .picture import inspect
        elif FORMAT[ext] in ("audio", "video"):
            from .media import inspect
        else:
            from .records import inspect
        inspect(r, path, ext, analysis.get("metadata") or {})
        return r.finish()
    except Exception:
        # Do not turn a failed optional decoder into a clean screening.
        r.limit("Supplementary checks stopped. Verify format, decoder availability and resource limits.", True)
        return r.finish()
