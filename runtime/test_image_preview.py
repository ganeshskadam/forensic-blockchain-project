import base64, io, json, subprocess, sys, unittest
from pathlib import Path
from PIL import Image

class Preview(unittest.TestCase):
    def convert(self, fmt, label, orientation=1):
        im = Image.new("RGB", (120, 70), "#356483")
        raw = io.BytesIO()
        exif = im.getexif()
        exif[274] = orientation
        im.save(raw, fmt, exif=exif.tobytes())
        script = Path(__file__).resolve().parents[1]/"ai-engine/preview_media.py"
        return json.loads(subprocess.check_output([sys.executable, "-I", str(script), fmt.lower(), label, "1"],input=raw.getvalue()))
    def test_orientation_and_marks(self):
        a = self.convert("JPEG","User 1",6)
        b = self.convert("JPEG","User 2",6)
        self.assertNotEqual(a["ela"],b["ela"])
        self.assertEqual(a["imageInfo"]["width"],120)
        for key in ("content","ela"):
            with Image.open(io.BytesIO(base64.b64decode(a[key]))) as im:
                self.assertEqual(im.size,(640,150))
                self.assertFalse(im.getexif())
    def test_png(self):
        self.assertNotIn("ela",self.convert("PNG","User 1"))

if __name__=="__main__":unittest.main()
