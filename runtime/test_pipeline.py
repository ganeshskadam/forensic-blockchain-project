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
    def test_rule_snapshot(self):
        import tempfile
        from pathlib import Path
        with tempfile.TemporaryDirectory() as tmp:
            path=Path(tmp)/"duplicate.json"
            path.write_text('{"x":1,"x":2}')
            self.p["snapshot_path"]=path
            result=v.run_versioned_analysis("test","src")
            rules=result["analysis_details"]["forensic_analysis"]["expert_rules"]
            self.assertEqual(rules["status"],"REVIEW_REQUIRED")
            self.assertEqual(rules["findings"][0]["code"],"DUPLICATE_KEYS")
            self.assertEqual(rules["origin"],"UNDETERMINED")
            db.commit.assert_not_called()
    def batch(self, previous):
        self.cur.fetchone.side_effect=[(3,),(self.h,"src",1),(3,),previous,(23,None,None)]
        return v.run_versioned_analysis("test","src","manual_reanalysis",3,
            dry_run=False,chain_hash=self.h,batch=True)["saved"]
    def test_batch_append(self):
        self.assertEqual(self.batch((1,"2.9.0",self.h))["analysis_id"],23)
        self.assertIn("admin_batch",self.cur.execute.call_args.args[1][4])
        self.assertTrue(any("FOR UPDATE" in c.args[0] for c in self.cur.execute.call_args_list))
        db.commit.assert_called_once()
    def test_batch_duplicate(self):
        self.assertTrue(self.batch((22,"2.11.0",self.h))["skipped"])
        db.commit.assert_not_called()
        self.assertFalse(any("INSERT" in c.args[0] for c in self.cur.execute.call_args_list))
    def test_batch_later(self):
        with self.assertRaises(ValueError):
            self.batch((22,"2.12.0",self.h))
        db.commit.assert_not_called()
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

    def test_access_denied_rolls_back(self):
        from save_versioned_analysis import ScreeningAccessError
        self.cur.fetchone.side_effect = [(self.h, "src", 1), None]
        with self.assertRaises(ScreeningAccessError):
            self.run_save()
        db.rollback.assert_called_once()
        db.commit.assert_not_called()
        self.assertEqual(self.cur.execute.call_count, 2)

    def test_requester_permissions(self):
        import sqlite3
        from save_versioned_analysis import ScreeningAccessError, check_requester
        conn = sqlite3.connect(":memory:")
        self.addCleanup(conn.close)
        conn.executescript("""
            CREATE TABLE users(user_id INTEGER, role TEXT);
            CREATE TABLE evidence(evidence_id TEXT, case_id INTEGER);
            CREATE TABLE case_assignments(user_id INTEGER, case_id INTEGER);
            INSERT INTO evidence VALUES ('test', 2);
            INSERT INTO users VALUES (1,'admin'), (2,'investigator'),
                (3,'forensic_analyst'), (4,'legal_staff'), (5,'forensic_analyst');
            INSERT INTO case_assignments VALUES (2,2),(3,2),(4,2),(5,1);
        """)
        class Cursor:
            def execute(self,sql,params):
                # Exercise the same SQL predicate without PostgreSQL row locks.
                sql = sql.replace("FOR SHARE OF ca","").replace("FOR SHARE OF u","")
                self.result = conn.execute(sql.replace("%s","?"),params)
            def fetchone(self):
                return self.result.fetchone()
        for uid in (1,2,3):
            check_requester(Cursor(),"test",uid,"manual_reanalysis")
        for uid in (4,5,99):
            with self.assertRaises(ScreeningAccessError):
                check_requester(Cursor(),"test",uid,"manual_reanalysis")
        for trigger in ("upload","maintenance","recovery"):
            with self.assertRaises(ScreeningAccessError):
                check_requester(Cursor(),"test",3,trigger)
        conn.execute("DELETE FROM case_assignments WHERE user_id=3")
        with self.assertRaises(ScreeningAccessError):
            check_requester(Cursor(),"test",3,"manual_reanalysis")

unittest.main()
