import json
import sys
import tempfile
import unittest
from pathlib import Path

from PIL import Image,PngImagePlugin
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"ai-engine"))
from fc_rules import FORMAT,Report,screen
from fc_rules.media import windows,audio_stats,video_stats

class Rules(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root=Path(tmp.name)

    def run_check(self,path,metadata=None,**fields):
        before=path.read_bytes()
        output=screen(path,dict(type=FORMAT[path.suffix[1:]],metadata=metadata or {}),
            {"advanced_metadata":{"status":"COMPLETED","embedded_metadata":fields}})
        self.assertEqual(path.read_bytes(),before)
        self.assertFalse(output["confidence_available"])
        return output

    def test_same_pixels_different_labels(self):
        image=Image.linear_gradient("L").convert("RGB")
        path=self.root/"Midjourney.png"
        for field,value,expected in [
            ("Description","ComfyUI",False),("Software","ComfyUI",True),
            ("parameters","private text\nSteps: 10, Sampler: sample, Seed: 5",True),
            ("prompt",'[{"class_type":"KSampler"},{"class_type":"VAEDecode"}]',True),
            ("parameters","private text",False)]:
            tags=PngImagePlugin.PngInfo()
            tags.add_text(field,value)
            image.save(path,pnginfo=tags)
            result=self.run_check(path)
            self.assertNotIn("private text",json.dumps(result))
            self.assertEqual(result["origin"]=="AI_GENERATION_METADATA_FOUND",expected)
            self.assertFalse(any("checks stopped" in x for x in result["limitations"]))
            if result["coverage_status"]=="PARTIAL":
                self.assertTrue(any("ORB" in x or "Too few distinct features" in x for x in result["limitations"]))

    def test_metadata(self):
        r=Report("jpg")
        r.tags({"Title":"Stable Diffusion","Author":"ChatGPT","Software":"Sunocean"})
        self.assertEqual(r.finish()["origin"],"UNDETERMINED")
        r.tags({"XMP:DigitalSourceType":"Trained Algorithmic Media"})
        self.assertEqual(r.finish()["origin"],"AI_GENERATION_METADATA_FOUND")

    def test_no_text_attribution(self):
        for ext in ("log","csv","txt","json"):
            p=self.root/("ChatGPT."+ext)
            p.write_text('{"generator":"ChatGPT"}')
            result=self.run_check(p,Software="ComfyUI")
            self.assertEqual(result["origin"],"UNDETERMINED")
            self.assertNotIn("ChatGPT",json.dumps(result))

    def test_office_contract(self):
        for ext,key in [("docx","tracked_change_element_count"),("xlsx","hidden_sheet_count"),("pptx","hidden_slide_count")]:
            p=self.root/("fixture."+ext)
            p.touch()
            result=self.run_check(p,{"structure_valid":True,key:1,"creator":"ChatGPT"})
            self.assertEqual(result["origin"],"UNDETERMINED")
            self.assertEqual(result["findings"][0]["code"],key.upper())
            self.assertEqual(self.run_check(p)["status"],"INCONCLUSIVE")

    def test_missing_decoder_or_bad_input(self):
        for ext in ["heif","heic","jpg","png","pdf"]:
            path=self.root/("bad."+ext)
            path.write_bytes(b"broken")
            self.assertEqual(self.run_check(path)["status"],"INCONCLUSIVE")
        self.assertIsNone(screen("unsupported.bin",{},{}))

    def test_invalid_json(self):
        path=self.root/"bad.json"
        path.write_text('{"field":NaN}')
        self.assertEqual(self.run_check(path)["coverage_status"],"PARTIAL")

    def test_windows(self):
        self.assertEqual(windows(60),[0.,28.,56.])
        self.assertEqual(windows(3),[0.])
        self.assertEqual(audio_stats(bytes(320*4*16))["quiet"],[(0,16)])
        self.assertEqual(video_stats(bytes(96*54)+bytes([255])*(96*54))["cuts"],[1])

if __name__=="__main__":unittest.main()
