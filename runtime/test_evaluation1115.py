import unittest
from evaluate_rc11 import render
from benchmark_rc1111 import score


class Evaluation(unittest.TestCase):
    def test_metrics(self):
        result=score([dict(expected=x,detected=y) for x in (True,False) for y in (True,False)])
        self.assertEqual(result["accuracy_pct"],50)
        self.assertEqual(result["false_positive_pct"],50)
        self.assertIsNone(score([])["precision_pct"])

    def test_partial(self):
        report=render({"skipped":["<missing>"]},[])
        self.assertIn("incomplete",report)
        self.assertIn("&lt;missing&gt;",report)
        self.assertNotIn("<missing>",report)

if __name__=="__main__":
    unittest.main()
