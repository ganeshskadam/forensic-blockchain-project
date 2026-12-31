"""Controlled decoded-frame and H.264 encode/decode tests."""
import sys, unittest, subprocess, tempfile
from pathlib import Path
import numpy as np
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"ai-engine"))
from fc_rules import Report,video_scan


def encode(data,path,quality):
    subprocess.run(["ffmpeg","-v","error","-nostdin","-f","rawvideo","-pix_fmt","gray",
        "-s","96x54","-r","24","-i","pipe:0","-c:v","libx264","-threads","1",
        "-crf",str(quality),"-pix_fmt","yuv420p",str(path)],input=data.tobytes(),check=True,timeout=20)


class Similarity(unittest.TestCase):
    def setUp(self):
        rng=np.random.default_rng(913)
        self.frames=rng.integers(30,210,(90,18,32),dtype=np.uint8).repeat(3,1).repeat(3,2)

    def inspect(self):
        r=Report("mp4")
        video_scan.analyze(r,self.frames,np.arange(90)/24)
        return r.finish()

    def test_brightness(self):
        self.frames[60:69]=self.frames[10:19]+1
        d=self.inspect()
        self.assertEqual(d["metrics"]["Similar moving blocks"],1)
        self.assertEqual(d["metrics"]["Repeated moving blocks"],0)
        self.assertTrue(any("frame 61" in p["where"] and "frame 11 " in p["detail"] for p in d["review_points"]))

    def test_unrelated(self):
        self.assertEqual(self.inspect()["metrics"]["Similar moving blocks"],0)

    def test_static_with_brightness_ramp(self):
        self.frames[:]=self.frames[0]//2+np.arange(90,dtype=np.uint8)[:,None,None]
        self.assertEqual(self.inspect()["metrics"]["Similar moving blocks"],0)

    def test_reverse(self):
        self.frames[60:69]=self.frames[10:19][::-1]+1
        self.assertEqual(self.inspect()["metrics"]["Similar moving blocks"],0)

    def test_exact(self):
        self.frames[60:69]=self.frames[10:19]
        m=self.inspect()["metrics"]
        self.assertEqual(m["Similar moving blocks"],0)
        self.assertEqual(m["Repeated moving blocks"],1)

    def test_reencoded(self):
        with tempfile.TemporaryDirectory() as tmp:
            source=Path(tmp)/"first.mp4"
            final=Path(tmp)/"second.mp4"
            encode(self.frames[10:22],source,21)
            raw=subprocess.check_output(["ffmpeg","-v","error","-i",str(source),"-pix_fmt","gray","-f","rawvideo","pipe:1"],timeout=20)
            self.frames[60:72]=np.frombuffer(raw,np.uint8).reshape(12,54,96)
            encode(self.frames,final,25)
            r=Report("mp4")
            video_scan.scan(r,final,"mp4",90/24)
            self.assertGreater(r.data["metrics"]["Similar moving blocks"],0)
            self.assertFalse(r.partial)

if __name__=="__main__":
    unittest.main()
