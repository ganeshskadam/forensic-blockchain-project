"""Controlled audio regression tests. No microphone, stored evidence or DB access."""
import sys,unittest,tempfile,wave,hashlib
from pathlib import Path
from unittest.mock import patch
import numpy as np
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"ai-engine"))
from fc_rules import audio_scan as scan,Report,screen

class AudioTests(unittest.TestCase):
    def setUp(self):
        self.rng=np.random.default_rng(77)
        self.data=self.rng.normal(0,.025,16000*30).astype("<f4")

    def run_scan(self):
        r=Report("wav")
        scan.analyze(r,self.data.tobytes(),30)
        return r.finish()

    def test_all_containers(self):
        import subprocess
        from check_rc11_formats import fixture
        with tempfile.TemporaryDirectory() as d:
            for ext in "mp3 wav m4a aac flac ogg opus mp4 mov".split():
                with self.subTest(extension=ext):
                    path=Path(d)/("clip."+ext)
                    if ext in ("mp4","mov"):
                        subprocess.run(["ffmpeg","-v","error","-f","lavfi","-i","color=s=160x96:d=1",
                            "-f","lavfi","-i","sine=frequency=220:duration=1","-threads","1",str(path)],check=True,timeout=20)
                    else:
                        fixture(path)
                    result=screen(path,{"type":"video" if ext in ("mp4","mov") else "audio"},{})
                    self.assertGreater(result["metrics"]["Continuous audio seconds"],.85)
                    self.assertIn("Short near-silent gaps",result["metrics"])
    def test_noise(self):
        self.assertEqual(self.run_scan()["status"],"NO_RULE_FLAGS")

    def test_repeat(self):
        self.data[320000:326400]=self.data[96000:102400]
        self.assertIn("6.00 s ↔ 20.00 s",[x["where"] for x in self.run_scan()["review_points"]])

    def test_step(self):
        self.data[160000:]+=.8
        self.assertIn("10.0000 s",[x["where"] for x in self.run_scan()["review_points"]])

    def test_background(self):
        self.data[:16000]*=.18
        self.data[16000:32000]=.06*np.sin(np.arange(16000)*.15)
        self.assertGreater(self.run_scan()["metrics"]["Stable low-level spectrum changes"],0)

    def test_cap(self):
        with patch.object(scan,"CAP",5):
            result=self.run_scan()
            self.assertEqual(result["metrics"]["Continuous audio seconds"],5)
            self.assertEqual(result["coverage_status"],"PARTIAL")

    def test_one_second(self):
        self.data=self.data[:16000]
        self.assertEqual(self.run_scan()["coverage_status"],"PARTIAL")

    def test_decode_gap_outside_legacy_windows(self):
        self.data[96000:97600]=0
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/"fixture.wav"
            with wave.open(str(p),"wb") as out:
                out.setparams((1,2,16000,0,"NONE","NONE"))
                out.writeframes((self.data*32767).astype("<i2").tobytes())
            before=hashlib.sha256(p.read_bytes()).digest()
            r=screen(p,{"type":"audio"},{"advanced_metadata":{"status":"COMPLETED"}})
            self.assertEqual(before,hashlib.sha256(p.read_bytes()).digest())
            self.assertEqual(r["metrics"]["Continuous audio seconds"],30)
            self.assertEqual(r["metrics"]["Short near-silent gaps"],1)
            self.assertIn("6.00–6.10 s",[item["where"] for item in r["review_points"]])
            self.assertEqual(r["origin"],"UNDETERMINED")

if __name__=="__main__":unittest.main(verbosity=2)
