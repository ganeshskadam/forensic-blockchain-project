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

    def test_maps(self):
        a=self.convert("JPEG","Investigator A",6)["imageInfo"]["maps"]
        b=self.convert("JPEG","Investigator B",6)["imageInfo"]["maps"]
        for key,height in (("edges",150),("noise",150),("spectrum",100)):
            self.assertNotEqual(a[key],b[key])
            with Image.open(io.BytesIO(base64.b64decode(a[key]))) as im:
                self.assertEqual(im.size,(640,height))
                self.assertFalse(im.getexif())

    def test_regions_and_budget(self):
        sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"ai-engine"))
        from preview_media import inspection_maps
        im=Image.new("RGBA",(256,128),"black")
        self.assertEqual(inspection_maps(im,"Test",1000000)["pairs"],0)
        tile=Image.linear_gradient("L").resize((16,16)).convert("RGBA")
        for x in range(4):
            im.paste(tile,(16*x,0))
            im.paste(tile,(128+16*x,64))
        result=inspection_maps(im,"Test",1000000)
        self.assertEqual(result["pairs"],4)
        self.assertIn("repeat",result)
        self.assertFalse(any(isinstance(v,str) for v in inspection_maps(im,"Test",0).values()))
        self.assertEqual(inspection_maps(im.resize((8,8)),"Test",100000),{})

if __name__=="__main__":unittest.main()
