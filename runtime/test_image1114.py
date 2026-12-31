import sys,unittest,io
from pathlib import Path
from PIL import Image,ImageChops
import numpy as np
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"ai-engine"))
from fc_rules import Report,local_image

def run(g,jpeg=None):
    r=Report("jpg" if jpeg is not None else "png")
    local_image.inspect(r,g,jpeg)
    return r.finish()

def jpeg(g,q):
    buf=io.BytesIO()
    Image.fromarray(g).save(buf,"JPEG",quality=q)
    return Image.open(buf).copy()

class Local(unittest.TestCase):
    def setUp(self):
        self.rng=np.random.default_rng(14)
        self.gray=self.rng.normal(120,2,(256,256)).astype(np.uint8)

    def test_noise(self):
        for seed in range(6):
            g=self.gray.copy()
            g[96:160,96:160]=np.random.default_rng(seed).normal(120,14,(64,64)).astype(np.uint8)
            d=run(g)
            self.assertIn("NOISE_CLUSTER",str(d))
            self.assertIn("(96, 96)",str(d))

    def test_control(self):
        for seed in range(6):
            g=np.random.default_rng(seed).normal(128,10,(256,256)).astype(np.uint8)
            self.assertFalse(run(g)["findings"])

    def test_edge(self):
        self.gray[:,105:]+=65
        self.assertFalse(run(self.gray)["findings"])

    def test_one_tile(self):
        self.gray[32:64,32:64]=self.rng.integers(10,240,(32,32))
        self.assertFalse(run(self.gray)["findings"])

    def test_copy(self):
        for seed in range(6):
            g=np.random.default_rng(seed).integers(25,190,(256,256),dtype=np.uint8)
            g[160:224,160:224]=g[32:96,32:96]+15
            d=run(g)
            self.assertIn("LEVEL_COPY",str(d))
            self.assertIn("(32, 32) ↔ (160, 160)",str(d))

    def test_jpeg(self):
        self.gray=self.rng.normal(120,19,(256,256)).astype(np.uint8)
        image=jpeg(self.gray,90)
        control=ImageChops.difference(image,jpeg(np.asarray(image),90))
        self.assertNotIn("JPEG_CLUSTER",str(run(np.asarray(image),np.asarray(control))))
        image.paste(jpeg(self.gray[96:160,96:160],98),(96,96))
        diff=ImageChops.difference(image,jpeg(np.asarray(image),90))
        self.assertIn("JPEG_CLUSTER",str(run(np.asarray(image),np.asarray(diff))))

    def test_small(self):
        self.assertIn("require",str(run(self.gray[:96])))

if __name__=="__main__":
    unittest.main()
