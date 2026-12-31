import sys,unittest
from pathlib import Path
from unittest.mock import patch
import numpy as np
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"ai-engine"))
from fc_rules import Report,geometry as geo

class Checks(unittest.TestCase):
    def setUp(self):
        self.rng=np.random.default_rng(123)
        self.p=np.array([(x,y) for y in (32,60,88) for x in (32,60,88,116)],float)
        self.src=self.rng.integers(0,256,(384,384),dtype=np.uint8)
    def test_rotate_scale(self):
        z=self.p[:,0]+1j*self.p[:,1]
        b=z*1.25*np.exp(.6j)+220+80j
        pairs=list(zip(self.p,np.c_[b.real,b.imag]))+list(zip(self.p,self.rng.random((12,2))*350))
        fit=geo.consensus(pairs)
        self.assertAlmostEqual(abs(fit[2]),1.25)
        self.assertAlmostEqual(np.angle(fit[2]),.6)
    def test_pixel_agreement(self):
        pairs=list(zip(self.p,np.c_[340-self.p[:,1],120+self.p[:,0]]))
        fit=geo.consensus(pairs)
        self.assertEqual(geo.confirm(self.src,fit).sum(),0)
        self.src[120:260,201:341]=np.rot90(self.src[:140,:140],-1)
        self.assertEqual(geo.confirm(self.src,fit).sum(),12)
        with patch.object(geo,"candidates",return_value=(100,pairs)):
            r=Report("png")
            geo.inspect(r,self.src)
            self.assertEqual(r.finish()["findings"][0]["code"],"GEOMETRIC_REPEAT")
            self.assertEqual(r.data["origin"],"UNDETERMINED")
    def test_reject_line(self):
        points=np.array([(i*12,35) for i in range(12)])
        self.assertIsNone(geo.consensus(list(zip(points,points+100))))
    def test_no_consensus(self):
        self.assertIsNone(geo.consensus(list(zip(self.p,self.rng.random((12,2))*350))))
    def test_seam_is_observation(self):
        a=np.zeros((256,256),np.uint8)
        a[32:96,64:128]=210
        r=Report("png")
        geo.seams(r,a)
        self.assertEqual(r.finish()["status"],"NO_RULE_FLAGS")
        self.assertEqual(r.data["findings"][0]["code"],"RECTANGULAR_EDGE")
        self.assertIn("(64, 32)",r.data["review_points"][0]["where"])
    def test_unavailable(self):
        with patch.object(geo,"candidates",side_effect=ImportError()):
            r=Report("png")
            geo.inspect(r,self.src)
            self.assertEqual(r.finish()["status"],"INCONCLUSIVE")
if __name__=="__main__":unittest.main()
