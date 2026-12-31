import struct,tempfile,unittest,zlib
from pathlib import Path
from PIL import Image
from check_png11 import inspect,Report

def box(kind,data):
    return struct.pack(">I4s",8+len(data),kind)+data

def jumb(uid,name,data):
    return box(b"jumb",box(b"jumd",uid+bytes.fromhex("00110010800000aa00389b71")+b"\x03"+name+b"\x00")+data)

def string(s):
    return (bytes([96+len(s)]) if len(s)<24 else bytes([120,len(s)]))+s

def manifest(action=b"c2pa.created",key=b"digitalSourceType"):
    source=b"http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia"
    data=b"\xa1"+string(b"actions")+b"\x81\xa2"+string(b"action")+string(action)+string(key)+string(source)
    assertion=jumb(b"cbor",b"c2pa.actions.v2",box(b"cbor",data))
    return jumb(b"c2ma",b"urn:c2pa:test",jumb(b"c2as",b"c2pa.assertions",assertion))

class Checks(unittest.TestCase):
    def check(self,data,bad=False,duplicate=False):
        with tempfile.TemporaryDirectory() as tmp:
            p=Path(tmp)/"test.png"
            Image.new("RGB",(64,64)).save(p)
            png=p.read_bytes()
            data=jumb(b"c2pa",b"c2pa",data)
            chunk=struct.pack(">I",len(data))+b"caBX"+data+struct.pack(">I",zlib.crc32(b"caBX"+data)^int(bad))
            original=png[:33]+chunk*(1+int(duplicate))+png[33:]
            p.write_bytes(original)
            r=Report("png")
            inspect(r,p)
            self.assertEqual(original,p.read_bytes())
            return r.finish()

    def test_creation(self):
        self.assertEqual(self.check(manifest())["findings"][0]["code"],"GENERATION_C2PA_CREATED")
    def test_component(self):
        self.assertEqual(self.check(manifest(b"c2pa.edited"))["findings"][0]["code"],"GENERATION_C2PA_COMPONENT")
    def test_prompt(self):
        self.assertEqual(self.check(manifest(key=b"prompt"))["origin"],"UNDETERMINED")
    def test_ingredient(self):
        self.assertEqual(self.check(manifest()+manifest(key=b"comment"))["origin"],"UNDETERMINED")
    def test_malformed(self):
        for obj in [self.check(manifest(),True),self.check(manifest(),duplicate=True),self.check(b"broken")]:
            self.assertEqual(obj["status"],"INCONCLUSIVE")
            self.assertEqual(obj["origin"],"UNDETERMINED")


    def test_five_box_history(self):
        def make(pairs,parent):
            entries=[]
            for name,source in pairs:
                entry=string(b"action")+string(b"c2pa."+name)
                if source:
                    entry+=string(b"digitalSourceType")+string(b"http://cv.iptc.org/newscodes/digitalsourcetype/"+source)
                entries.append((b"\xa2" if source else b"\xa1")+entry)
            body=b"\xa1"+string(b"actions")+bytes([128+len(entries)])+b"".join(entries)
            parts=jumb(b"cbor",b"c2pa.actions.v2",box(b"cbor",body))
            if parent:
                rel=b"\xa1"+string(b"relationship")+string(b"parentOf")
                parts+=jumb(b"cbor",b"c2pa.ingredient.v3",box(b"cbor",rel))
            return jumb(b"c2ma",b"urn:c2pa:test",jumb(b"c2as",b"c2pa.assertions",parts))
        ai=b"trainedAlgorithmicMedia"
        opened=(b"opened",None)
        edit=make([opened,(b"edited",ai)],True)
        resize=make([opened,(b"resized",b"compositeWithTrainedAlgorithmicMedia")],True)
        last=make([opened,(b"edited",b"composite"),(b"converted",None)],True)
        result=self.check(make([(b"created",ai)],False)+edit+resize+edit+last)
        self.assertEqual(result["metrics"]["Action records inspected"],10)
        self.assertEqual(result["metrics"]["Earlier AI declarations"],4)
        self.assertTrue(result["earlier_creation"])
        self.assertEqual([r["parents"] for r in result["manifest_history"]],[0,1,1,1,1])
        self.assertEqual(result["origin"],"UNDETERMINED")
        self.assertEqual(result["status"],"REVIEW_REQUIRED")

if __name__=="__main__":unittest.main()
