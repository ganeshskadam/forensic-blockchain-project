import unittest,sys,tempfile
from pathlib import Path
from xml.etree.ElementTree import fromstring
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"ai-engine"))
from fc_rules import Report,records,edits

class History(unittest.TestCase):
    def test_word(self):
        root=fromstring('<r>'+14*'<ins date="2026-01-01T10:00:00+05:30">private</ins>'+'<del/></r>')
        r=Report("docx")
        edits.history(r,edits.tracked_dates(root),{})
        self.assertEqual(len(r.data["revision_examples"]),12)
        self.assertEqual(r.data["metrics"]["Deletion elements"],1)
        self.assertNotIn("private",str(r.finish()))

    def test_dates(self):
        r=Report("xlsx")
        edits.history(r,dict(creation_date="2026-01-01T10:00:00+05:30",modification_date="2026-01-01T05:30:00Z"),{})
        self.assertEqual(r.data["metrics"]["Modification minus creation (s)"],3600)

    def test_mixed(self):
        r=Report("pptx")
        edits.history(r,dict(creation_date="2026-01-01T10:00:00",modification_date="2026-01-01T05:30:00Z"),{})
        self.assertNotIn("Modification minus creation (s)",r.data["metrics"])

    def check(self,ext,data):
        with tempfile.TemporaryDirectory() as folder:
            path=Path(folder)/("test."+ext)
            path.write_bytes(data)
            r=Report(ext)
            records.inspect(r,path,ext,dict(page_count=1,open_action_present=False))
            self.assertEqual(path.read_bytes(),data)
            return r.finish()

    def test_pdf(self):
        d=self.check("pdf",b"%PDF-1.4\nxref\nstartxref\n9\n%%EOF\nstartxref\n999\n%%EOF\n")
        self.assertEqual(d["metrics"]["Offsets pointing to table or object headers"],1)
        self.assertIn("PDF_OFFSET",str(d))

    def test_text(self):
        d=self.check("txt","2026-01-02T10:00:00Z\r\n2026-01-01T09:00:00Z\u202eprivate".encode())
        self.assertEqual(d["metrics"]["Backward timestamp steps"],1)
        self.assertIn("Line 2",str(d))
        self.assertNotIn("private",str(d))

if __name__=="__main__":
    unittest.main()
