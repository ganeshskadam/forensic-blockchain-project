import sys,types,unittest
from contextlib import nullcontext
from unittest.mock import Mock
sys.path.insert(0,"ai-engine")
def stub(name,**attrs):
    sys.modules[name]=types.SimpleNamespace(**attrs)
db=Mock()
stub("database",get_connection=lambda:db)
stub("forensic_analyzer",analyze_file=Mock())
stub("secure_evidence",prepare_evidence=Mock(),verify_prepared_evidence=Mock())
stub("snapshot_metadata",capture_registered_filesystem_metadata=Mock(),separate_snapshot_metadata=lambda r,*_:r)
import versioned_analyzer as v
class Checks(unittest.TestCase):
    def setUp(self):
        db.reset_mock()
        self.h="a"*64
        self.p=dict(sha256=self.h,size=1,source_path="src",snapshot_path="snap",
            registered=dict(storage_path="src",evidence_id="test",sha256_hash=self.h,file_size_bytes=1))
        v.prepare_evidence.return_value=nullcontext(self.p)
        self.result=dict(sha256=self.h,file_size=1,analysis={"type":"text","assessment":{"risk_score":32,"result":"REVIEW_REQUIRED"}})
        v.analyze_file.return_value=self.result
        self.cur=Mock()
        db.cursor.return_value=nullcontext(self.cur)
        self.cur.fetchone.side_effect=[(self.h,"src",1),(3,),(22,None,None)]
    def run_save(self,**kw):
        return v.run_versioned_analysis("test","src","manual_reanalysis",3,dry_run=False,chain_hash=kw.get("digest",self.h))
    def test_success(self):
        self.assertEqual(self.run_save()["saved"]["analysis_id"],22)
        db.commit.assert_called_once()
        self.assertIn("INSERT INTO ai_analysis",self.cur.execute.call_args.args[0])
    def test_db_drift(self):
        self.cur.fetchone.side_effect=[("b"*64,"src",1)]
        with self.assertRaises(v.EvidenceIntegrityError): self.run_save()
        db.rollback.assert_called_once()
        db.commit.assert_not_called()
    def test_chain_mismatch(self):
        with self.assertRaises(v.EvidenceIntegrityError): self.run_save(digest="b"*64)
        db.commit.assert_not_called()
    def test_file_mismatch(self):
        self.result["sha256"]="c"*64
        with self.assertRaises(v.EvidenceIntegrityError): self.run_save()
        db.commit.assert_not_called()
    def test_missing_user(self):
        with self.assertRaises(ValueError): v.run_versioned_analysis("test","src","manual_reanalysis")
    def test_preview(self):
        self.assertTrue(v.run_versioned_analysis("test","src")["dry_run"])
        db.commit.assert_not_called()
unittest.main()
