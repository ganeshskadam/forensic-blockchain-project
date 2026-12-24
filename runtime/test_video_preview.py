import json, subprocess, tempfile, unittest, sys
from pathlib import Path

class Video(unittest.TestCase):
    def test_transition(self):
        script = Path(__file__).resolve().parents[1]/"ai-engine/preview_media.py"
        with tempfile.TemporaryDirectory() as folder:
            subprocess.run(["ffmpeg","-v","error","-f","lavfi","-i","color=black:s=320x180:r=20:d=1",
                            "-f","lavfi","-i","color=white:s=320x180:r=20:d=1",
                            "-filter_complex","[0:v][1:v]concat=n=2:v=1:a=0","-threads","1","example.mp4"],cwd=folder,check=True)
            raw=(Path(folder)/"example.mp4").read_bytes()
            result=json.loads(subprocess.check_output([sys.executable,"-I",str(script),"mp4","User 12 | test","1"],input=raw,cwd=folder))
            index=result["videoIndex"]
            self.assertEqual(index["fps"],20)
            self.assertEqual(len(index["scores"]),40)
            self.assertEqual(len(index["thumbs"]),2)
            self.assertEqual(index["dark"],list(range(20)))
            self.assertGreater(index["scores"][20],80)
if __name__=="__main__":unittest.main()
