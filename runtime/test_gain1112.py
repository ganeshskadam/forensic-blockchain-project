import unittest,sys
from pathlib import Path
import numpy as np
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"ai-engine"))
from fc_rules import Report,audio_scan

class Gain(unittest.TestCase):
    def setUp(self):
        self.x=np.random.default_rng(801).normal(0,.04,64000).astype("<f4")

    def check(self,ratio,expected):
        self.x[32000:38400]=self.x[0:6400]*ratio
        r=Report("wav")
        audio_scan.analyze(r,self.x.tobytes(),4)
        self.assertEqual(r.data["metrics"]["Level-adjusted 400 ms matches"],expected)
        if expected:
            self.assertTrue(any(p["where"]=="0.00 s ↔ 2.00 s" for p in r.data["review_points"]))
            self.assertEqual(r.finish()["status"],"REVIEW_REQUIRED")

    def test_gain(self):
        for gain in (.98,.5,1.1,2):
            with self.subTest(gain=gain):
                self.check(gain,1)

    def test_exact(self):
        self.check(1,0)

    def test_tone(self):
        self.x[:]=.15*np.sin(2*np.pi*440*np.arange(64000)/16000)
        self.check(.98,0)

    def test_silence(self):
        self.x.fill(0)
        self.check(.98,0)

if __name__=="__main__":
    unittest.main()
