"""Checks the scoring rules. Run: python3 -m unittest discover -s eval"""

import json
import pathlib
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
