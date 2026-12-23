import base64
import io
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from PIL import Image

worker = Path(__file__).resolve().parents[1]/"ai-engine"/"preview_media.py"


class Preview(unittest.TestCase):
    def check(self, raw, ext, mime, who="User 42"):
        with tempfile.TemporaryDirectory() as tmp:
            output = subprocess.check_output([sys.executable, "-I", worker, ext, who],
                cwd=tmp, input=raw, env={"PATH":"/usr/bin:/bin", "HOME":tmp, "LANG":"C.UTF-8"})
        obj = json.loads(output)
        self.assertEqual(obj.get("mime"), mime, obj.get("missing"))
        data = base64.b64decode(obj["content"])
        self.assertTrue(data and data != raw)
        return data

    def test_picture_and_pdf(self):
        for ext in ("JPEG", "PNG", "PDF"):
            buf = io.BytesIO()
            Image.new("RGB", (800, 500), "red").save(buf, ext)
            raw = buf.getvalue()
            first = self.check(raw, ext.lower(), "image/jpeg")
            self.assertNotEqual(first, self.check(raw, ext.lower(), "image/jpeg", "User 23"))
            self.assertFalse(Image.open(io.BytesIO(first)).getexif())

    def test_heic(self):
        try:
            import pillow_heif
        except ImportError:
            self.skipTest("pillow-heif missing")
        pillow_heif.register_heif_opener()
        buf = io.BytesIO()
        Image.new("RGB", (128, 128), "blue").save(buf, "HEIF")
        self.check(buf.getvalue(), "heic", "image/jpeg")

    def test_clips(self):
        with tempfile.TemporaryDirectory() as tmp:
            for ext, src, mime in [("mp4","color=red:s=160x100","video/mp4"),
                                   *[(e,"sine=frequency=440","audio/mpeg") for e in ("wav","aac","ogg","opus","flac","m4a","mp3")]]:
                path = Path(tmp)/("test."+ext)
                subprocess.run(["ffmpeg","-v","error","-f","lavfi","-i",src,"-t","1",str(path)],check=True)
                clip = self.check(path.read_bytes(), ext, mime)
                if ext == "m4a":
                    self.check(path.read_bytes(), "aac", mime)
                path.write_bytes(clip)
                subprocess.run(["ffmpeg","-v","error","-i",str(path),"-f","null","-"],check=True)


if __name__ == "__main__":
    unittest.main()
