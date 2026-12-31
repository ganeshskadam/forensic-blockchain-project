"""Synthetic frame controls and actual local container tests."""
import sys, tempfile, unittest, subprocess
from pathlib import Path
import numpy as np
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"ai-engine"))
from fc_rules import Report
from fc_rules.video_scan import analyze, scan

class VideoTests(unittest.TestCase):
    def setUp(self):
        self.frames=np.random.default_rng(15).integers(70,155,(60,54,96),dtype=np.uint8)
        self.times=np.arange(60)/30

    def inspect(self):
        r=Report("mp4")
        analyze(r,self.frames,self.times)
        return r.data["metrics"]

    def test_control(self):
        self.assertEqual(self.inspect()["Repeated moving blocks"],0)
        self.assertEqual(self.inspect()["Single-frame returns"],0)

    def test_loop(self):
        self.frames[32:38]=self.frames[3:9]
        self.assertEqual(self.inspect()["Repeated moving blocks"],1)

    def test_static(self):
        self.frames[:]=0
        m=self.inspect()
        self.assertEqual((m["Still intervals"],m["Dark intervals"],m["Repeated moving blocks"]),(1,1,0))

    def test_gap(self):
        self.times[18:]+=.3
        self.assertEqual(self.inspect()["Timing outliers"],1)

    def test_variable(self):
        self.times=np.cumsum([.04,.16]*30)
        self.assertEqual(self.inspect()["Timing outliers"],0)

    def test_missing_times(self):
        r=Report("mov")
        analyze(r,self.frames,None)
        self.assertTrue(r.partial)

    def test_containers(self):
        with tempfile.TemporaryDirectory() as folder:
            for ext in ("mp4","mov"):
                with self.subTest(ext=ext):
                    p=Path(folder)/("demo."+ext)
                    frames=np.full((300,54,96),90,np.uint8)
                    frames[70]=248
                    subprocess.run(["ffmpeg","-v","error","-f","rawvideo","-pix_fmt","gray",
                       "-s","96x54","-r","10","-i","pipe:0","-threads","1","-c:v","mpeg4",str(p)],
                       input=frames.tobytes(),check=True,timeout=15)
                    r=Report(ext)
                    scan(r,p,ext,30)
                    self.assertEqual(r.data["metrics"]["Continuous video frames"],300)
                    self.assertEqual(r.data["metrics"]["Single-frame returns"],1)
                    self.assertTrue(any("frame 71 · 7.000 s" in x["where"] for x in r.data["review_points"]))
                    self.assertFalse(r.partial)
if __name__=="__main__":
    unittest.main()
