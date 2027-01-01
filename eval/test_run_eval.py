"""Checks the scoring rules. Run: python3 -m unittest discover -s eval"""

import json
import pathlib
import tempfile
import unittest

import run_eval

HERE = pathlib.Path(__file__).resolve().parent


def result(answer="", sources=(), error=None):
    return {"answer": answer, "sources": [{"content": s} for s in sources], "error": error,
            "first_token_ms": 10, "total_ms": 20}


class ScoringTest(unittest.TestCase):
    item = {"id": "inv-gst", "category": "multi_fact", "question": "GST?",
            "evidence": "GST at 18 percent: INR 37,800", "facts": [["18 percent", "18%"], "37800"]}

    def test_all_facts_and_retrieval(self):
        row = run_eval.score(self.item, result(
            "GST was 18% of the subtotal, INR 37,800 [Source 2].",
            ["Subtotal: INR 210,000", "GST at 18 percent: INR 37,800 Total amount due"]))
        self.assertTrue(row["correct"])
        self.assertEqual(row["retrieval_rank"], 2)
        self.assertEqual(row["fact_recall"], 1.0)

    def test_missing_fact(self):
        row = run_eval.score(self.item, result("GST was 18 percent.", []))
        self.assertFalse(row["correct"])
        self.assertFalse(row["retrieval_hit"])
        self.assertEqual(row["missing_facts"], ["37800"])
        self.assertEqual(row["fact_recall"], 0.5)

    def test_indian_number_grouping(self):
        self.assertTrue(run_eval.contains_fact("INR 2,47,800 in total", "247800"))

    def test_evidence_cut_by_chunk_boundary(self):
        self.assertTrue(run_eval.chunk_has_evidence(
            "Late payment: invoices not paid by the due date attract a late fee of 1.5 percent per",
            "late fee of 1.5 percent per month"))
        self.assertFalse(run_eval.chunk_has_evidence("Delivery to Jaipur", "late fee of 1.5 percent per month"))

    def test_refusals(self):
        item = {"id": "none", "category": "unanswerable", "question": "?"}
        for answer in ("I do not have enough information to answer that.",
                       "The context doesn't mention the CEO's salary.",
                       "I can't find that in the documents."):
            self.assertTrue(run_eval.score(item, result(answer))["correct"], answer)
        self.assertTrue(run_eval.score(item, result(error="NO_CONTEXT_FOUND"))["correct"])
        self.assertFalse(run_eval.score(item, result("The CEO earns 40 lakh a year."))["correct"])

    def test_failed_request_is_never_correct(self):
        row = run_eval.score(self.item, result("18% and 37,800", error="500 boom"))
        self.assertFalse(row["correct"])


class BaselineTest(unittest.TestCase):
    baseline = {"tolerance": {"retrieval_hit_rate_pct": 5, "retrieval_mrr": 0.05},
                "scores": {"retrieval_hit_rate_pct": 90.0, "retrieval_mrr": 0.8, "answer_accuracy_pct": 70.0}}

    @staticmethod
    def summary(hit_rate, mrr, accuracy=70.0, refusals=100.0):
        return {"retrieval_hit_rate_pct": hit_rate, "retrieval_mrr": mrr,
                "answer_accuracy_pct": accuracy, "refusal_accuracy_pct": refusals}

    def test_a_drop_within_the_tolerance_passes(self):
        rows = run_eval.compare_with_baseline(self.summary(85.0, 0.75), self.baseline,
                                              run_eval.RETRIEVAL_MEASURES)
        self.assertEqual([r["measure"] for r in rows], ["retrieval_hit_rate_pct", "retrieval_mrr"])
        self.assertFalse(any(r["worse"] for r in rows))

    def test_a_drop_past_the_tolerance_fails(self):
        rows = run_eval.compare_with_baseline(self.summary(80.0, 0.74), self.baseline,
                                              run_eval.RETRIEVAL_MEASURES)
        self.assertTrue(all(r["worse"] for r in rows))
        self.assertEqual(rows[0]["change"], -10.0)

    def test_the_retrieval_gate_ignores_answer_scores(self):
        rows = run_eval.compare_with_baseline(self.summary(90.0, 0.8, accuracy=10.0), self.baseline,
                                              run_eval.RETRIEVAL_MEASURES)
        self.assertNotIn("answer_accuracy_pct", [r["measure"] for r in rows])
        all_rows = run_eval.compare_with_baseline(self.summary(90.0, 0.8, accuracy=10.0), self.baseline,
                                                  tuple(run_eval.BASELINE_MEASURES))
        self.assertTrue(next(r for r in all_rows if r["measure"] == "answer_accuracy_pct")["worse"])

    def test_an_update_keeps_the_tolerances(self):
        updated = run_eval.updated_baseline(self.baseline, self.summary(95.0, 0.9), "2027-01-01")
        self.assertEqual(updated["tolerance"], self.baseline["tolerance"])
        self.assertEqual(updated["scores"]["retrieval_hit_rate_pct"], 95.0)
        self.assertEqual(updated["updated"], "2027-01-01")
        self.assertIn("retrieval_mrr", run_eval.updated_baseline(None, self.summary(1, 1), "x")["tolerance"])

    def test_a_retrieval_update_keeps_the_other_saved_scores(self):
        updated = run_eval.updated_baseline(self.baseline, self.summary(95.0, 0.9, accuracy=5.0), "x",
                                            run_eval.RETRIEVAL_MEASURES)
        self.assertEqual(updated["scores"]["answer_accuracy_pct"], 70.0)
        self.assertNotIn("refusal_accuracy_pct", updated["scores"])

    def test_loading(self):
        with tempfile.TemporaryDirectory() as folder:
            path = pathlib.Path(folder) / "baseline.json"
            self.assertIsNone(run_eval.load_baseline(path))
            path.write_text(json.dumps({"scores": {"made_up": 1}}))
            with self.assertRaises(ValueError):
                run_eval.load_baseline(path)

    def test_the_committed_baseline_is_valid(self):
        baseline = run_eval.load_baseline(HERE / "baseline.json")
        self.assertIsNotNone(baseline)
        for key in run_eval.RETRIEVAL_MEASURES:
            self.assertIn(key, baseline["scores"])
            self.assertIn(key, baseline["tolerance"])

    def test_the_report_shows_the_comparison(self):
        rows = run_eval.compare_with_baseline(self.summary(80.0, 0.8), self.baseline, run_eval.RETRIEVAL_MEASURES)
        text = "\n".join(run_eval.baseline_markdown(rows))
        self.assertIn("| Retrieval hit rate | 90.0 | 80.0 | -10.0 | 5 points | worse |", text)
        self.assertIn("| Retrieval MRR | 0.8 | 0.8 | 0.0 | 0.05 | ok |", text)


class QuestionSetTest(unittest.TestCase):
    def test_every_question_is_well_formed_and_its_evidence_is_in_the_document(self):
        lines = (HERE / "questions.jsonl").read_text().splitlines()
        ids = set()
        for line in lines:
            item = json.loads(line)
            self.assertNotIn(item["id"], ids)
            ids.add(item["id"])
            if item["category"] == "unanswerable":
                continue
            text = (HERE / "documents" / item["document"]).with_suffix(".txt").read_text()
            self.assertIn(run_eval.normalize(item["evidence"]), run_eval.normalize(text), item["id"])
            self.assertTrue(item["facts"], item["id"])
            self.assertTrue((HERE / "documents" / item["document"]).exists(), item["document"])


if __name__ == "__main__":
    unittest.main()
