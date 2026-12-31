import sys,unittest,tempfile,subprocess,json
from pathlib import Path
import numpy as np
from PIL import Image
from test_png11 import manifest,jumb,box
from fc_rules import Report,screen
from fc_rules.edits import motion,history,sound,regions
from fc_rules.png_claims import inspect

class EditTests(unittest.TestCase):
    def setUp(self):
        folder=tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.p=Path(folder.name)
        self.rng=np.random.default_rng(27)
    def test_copy(self):
        g=self.rng.integers(0,256,(256,256),dtype=np.uint8)
        r=Report("png")
        regions(r,g)
        self.assertEqual(r.finish()["status"],"NO_RULE_FLAGS")
        g[128:192,128:192]=g[:64,:64]
        path=self.p/"sample.png"
        Image.fromarray(g).save(path)
        data=path.read_bytes()
        result=screen(path,{"type":"image"},{})
        self.assertEqual(result["status"],"REVIEW_REQUIRED")
        self.assertIn("128, 128",result["review_points"][0]["where"])
        self.assertEqual(path.read_bytes(),data)
    def test_local_patch(self):
        a=np.full((256,256),110,dtype=np.uint8)
        a[96:128,128:160]=self.rng.integers(0,256,(32,32),dtype=np.uint8)
        path=self.p/"patch.png"
        Image.fromarray(a).save(path)
        result=screen(path,{"type":"image"},{})
        self.assertIn("LOCAL_RESIDUAL",[item["code"] for item in result["findings"]])
        self.assertIn("(128, 96)",result["review_points"][0]["where"])
    def test_tracked(self):
        from fc_rules.edits import tracked_dates
        from xml.etree.ElementTree import fromstring
        changes=tracked_dates(fromstring('<r><ins date="2026-01-01T10:00:00+05:30"/><del date="2026-01-02T05:00:00Z"/><ins date="unknown"/></r>'))
        self.assertEqual(changes["dated_changes"],2)
        self.assertEqual(changes["first_change"],"2026-01-01T04:30:00+00:00")
    def test_audio(self):
        a=self.rng.normal(0,.01,16000).astype("<f4")
        r=Report("wav")
        sound(r,0,a.tobytes())
        self.assertFalse(r.data["findings"])
        a[8000:]+=.5
        sound(r,0,a.tobytes())
        self.assertIn("0.5000",r.data["review_points"][0]["where"])
    def test_loop(self):
        clip=self.rng.normal(0,.04,6400).astype("<f4").tobytes()
        r=Report("wav")
        sound(r,0,clip*2)
        self.assertIn("REPEATED_AUDIO",[f["code"] for f in r.data["findings"]])
    def test_video(self):
        frames=np.stack([np.full((54,96),i*4,np.uint8) for i in range(12)])
        r=Report("mp4")
        motion(r,0,frames.tobytes())
        self.assertFalse(r.data["findings"])
        frames[6:9]=frames[:3]
        frames[3]=255
        frames[4]=frames[2]
        motion(r,0,frames.tobytes())
        self.assertEqual({f["code"] for f in r.data["findings"]},{"FRAME_RETURN","REPEATED_MOTION"})
        self.assertEqual(r.data["origin"],"UNDETERMINED")
    def test_real_video_decode(self):
        f=self.p/"sample.mp4"
        subprocess.run(["ffmpeg","-nostdin","-v","error","-f","lavfi","-i",
            "color=black:s=160x96:r=20:d=2,drawbox=color=white:t=fill:enable=eq(n\\,7)",
            "-f","lavfi","-i","sine=frequency=440:duration=2","-threads","1",str(f)],check=True,timeout=20)
        result=screen(f,{"type":"video"},{})
        self.assertIn("FRAME_RETURN",[item["code"] for item in result["findings"]])
        self.assertIn("frame 8",[row["where"].split(" · ")[-1] for row in result["review_points"]])
        self.assertIn("Peak absolute sample",result["metrics"])
        self.assertEqual(result["origin"],"UNDETERMINED")
        json.dumps(result,allow_nan=False)
    def test_provenance(self):
        f=self.p/"demo.mp4"
        uuid=bytes.fromhex("d8fec3d61b0e483c92975828877ec481")
        header=box(b"ftyp",b"isom"+bytes(4))
        credential=box(b"uuid",uuid+bytes(4)+b"manifest\0"+bytes(8)+jumb(b"c2pa",b"c2pa",manifest()))
        f.write_bytes(header+credential+box(b"mdat",b""))
        r=Report("mp4")
        inspect(r,f,True)
        self.assertEqual(r.finish()["origin"],"AI_GENERATION_METADATA_FOUND")
        f.write_bytes(header+box(b"mdat",credential))
        r=Report("mp4")
        inspect(r,f,True)
        self.assertEqual(r.finish()["origin"],"UNDETERMINED")
    def test_plain_text(self):
        r=Report("txt")
        history(r,{},{"registered_filesystem_metadata":{"modified_at":"2026-01-01T00:00:00Z"}})
        self.assertEqual(r.data["metrics"]["Declared creation"],"Unknown")
        self.assertEqual(r.data["metrics"]["Declared modification"],"Unknown")
        self.assertIn("Stored copy modified",r.data["metrics"])
    def test_dates(self):
        r=Report("pdf")
        history(r,{"creation_date":"D:20261223123000+05'30'","modification_date":"2026-12-23T06:00:00Z"},{})
        self.assertEqual(r.finish()["status"],"REVIEW_REQUIRED")
        r=Report("docx")
        history(r,{"creation_date":"2026-01-01T00:00:00Z","modification_date":"2026-01-02T00:00:00Z"},{})
        self.assertEqual(r.data["findings"][0]["code"],"LATER_SAVE")
if __name__=="__main__":unittest.main()
