import json, sys, tempfile, unittest
from pathlib import Path
from unittest.mock import patch
from PIL import Image
import numpy as np
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"ai-engine"))
from fc_rules import picture, Report
from preview_media import convert


class Overlay(unittest.TestCase):
    def test_grid_and_canvas(self):
        with tempfile.TemporaryDirectory() as tmp:
            path=Path(tmp)/"demo.png"
            pixels=np.random.default_rng(43).integers(25,190,(256,384),dtype=np.uint8)
            pixels[128:192,256:320]=pixels[32:96,32:96]+16
            im=Image.fromarray(pixels)
            exif=im.getexif()
            exif[274]=6
            im.save(path,exif=exif)
            raw=path.read_bytes()
            r=Report("png")
            with patch("fc_rules.geometry.inspect"):
                picture.inspect(r,path,"png",{})
            result=json.loads(json.dumps(r.finish()))
            self.assertEqual(result["image_grid"],dict(source=[384,256],width=384,height=256,orientation=6))
            self.assertIn([[32,32,64,64],[256,128,64,64]],[p.get("boxes") for p in result["review_points"]])
            _,_,details=convert(raw,"png","Fixture",1)
            self.assertEqual(details["imageInfo"]["orientation"],6)
            self.assertEqual(details["imageInfo"]["frame"],[192,0,256,384])
            self.assertEqual(raw,path.read_bytes())

if __name__=="__main__":
    unittest.main()
