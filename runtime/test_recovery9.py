import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import MagicMock
import json
import shutil
from recovery9 import fingerprint, plan, install, read

class Recovery(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.home = h = Path(tmp.name).resolve()
        self.base = b = h/'original'
        (b/'backend/uploads/evidence').mkdir(parents=True)
        self.db = MagicMock()
        rows = []
        for key in ('EV005','screenshot'):
            path = 'uploads/evidence/'+key
            (b/'backend'/path).write_bytes(b'changed')
            rows.append((key,path,fingerprint(key.encode()),len(key)))
        self.rows = rows
        self.links = []
        self.db.__enter__.return_value.cursor.return_value.__enter__.return_value.fetchall.side_effect = [rows,self.links]
        folder = h/'forensic-demo-backup-test'
        (folder/'uploads').mkdir(parents=True)
        (folder/'uploads/test').write_bytes(b'EV005')
        (folder/'SHA256.json').write_text(json.dumps({'uploads/test':rows[0][2]}))
        (h/'Pictures').mkdir()
        self.pic = h/'Pictures/sample.png'
        self.pic.write_bytes(b'screenshot')

    def test_copy(self):
        items = plan(self.db,self.base,self.home,self.pic)
        dest = shutil.copytree(self.base,self.home/'copy')
        install(dest, items, 3, 'test')
        folder = next((dest/'backend/quarantine').iterdir())
        for r,data in items:
            self.assertEqual(read(dest/'backend',r['path']),data)
            self.assertEqual(read(self.base/'backend',r['path']),b'changed')
            self.assertEqual(read(folder,r['evidence_id']),b'changed')
        self.assertEqual(len((folder/'history.jsonl').read_text().splitlines()),2)

    def test_wrong_hash(self):
        self.pic.write_bytes(b'Xcreenshot')
        self.assertRaises(SystemExit,plan,self.db,self.base,self.home,self.pic)

    def test_link(self):
        self.pic.rename(self.home/'other')
        self.pic.symlink_to(self.home/'other')
        self.assertRaises(SystemExit,plan,self.db,self.base,self.home,self.pic)

    def test_shared_path(self):
        self.links.append(('other',self.rows[0][1]))
        self.assertRaises(SystemExit,plan,self.db,self.base,self.home,self.pic)

    def test_invalid_registration(self):
        self.rows[0] = ('EV005', self.rows[0][1], 'bad', 5)
        self.assertRaises(SystemExit,plan,self.db,self.base,self.home,self.pic)

if __name__ == '__main__':
    unittest.main()
