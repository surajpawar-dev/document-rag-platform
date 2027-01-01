"""Answer quality check for the Groundly.

Asks every question in questions.jsonl through the query service, then scores:

- retrieval: did a returned source chunk contain the passage that answers the question
  (hit rate, and mean reciprocal rank of the first such chunk)
- answer: did the answer contain every expected fact (or, for questions the documents
  cannot answer, did it say there is not enough information)
- latency: time to the first answer token and to the end of the stream

It writes a Markdown and a JSON report to eval/reports/ and exits with 1 when a score is
below its threshold, or has dropped too far below the scores saved in a baseline file, so it
can gate a pipeline.

Standard library only. Python 3.10 or newer.

Examples:
  python3 eval/run_eval.py --upload                      # upload the test PDFs, wait, then score
  python3 eval/run_eval.py                               # score documents already indexed
  python3 eval/run_eval.py --email admin@groundly.local --password admin12345
  python3 eval/run_eval.py --base-url http://localhost:3000 --via-ui
  python3 eval/run_eval.py --baseline eval/baseline.json --gate retrieval   # what CI runs
  python3 eval/run_eval.py --baseline eval/baseline.json --update-baseline  # save new scores
"""

from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import os
import pathlib
import re
import statistics
import sys
import time
import urllib.error
import urllib.request
import uuid

HERE = pathlib.Path(__file__).resolve().parent

# Measures a baseline can hold, with their report label and the unit a drop is counted in.
BASELINE_MEASURES = {
    "retrieval_hit_rate_pct": ("Retrieval hit rate", "points"),
    "retrieval_mrr": ("Retrieval MRR", ""),
    "answer_accuracy_pct": ("Answer accuracy", "points"),
    "refusal_accuracy_pct": ("Refusal accuracy", "points"),
}
RETRIEVAL_MEASURES = ("retrieval_hit_rate_pct", "retrieval_mrr")

REFUSAL_PATTERNS = [
    r"(do not|don't|does not|doesn't) (have|contain|include|provide|mention) (enough|any|the|that)",
    r"not (have )?enough information",
    r"(no|insufficient) (relevant )?(information|context)",
    r"(cannot|can't|could not|couldn't|unable to) (answer|find|determine|tell)",
    r"not (mentioned|stated|specified|provided|included) in the (context|documents?|sources?)",
]


# ---------------------------------------------------------------- text helpers


def normalize(text: str) -> str:
    text = text.lower().replace("\u2019", "'")
    text = re.sub(r"(?<=\d),(?=\d{2,3}\b)", "", text)  # 247,800 and 2,47,800 -> 247800
    return re.sub(r"\s+", " ", text).strip()


def tokens(text: str) -> list[str]:
    return re.findall(r"[a-z0-9.%:-]+", normalize(text))


def contains_fact(answer: str, fact: str | list[str]) -> bool:
    options = fact if isinstance(fact, list) else [fact]
    norm = normalize(answer)
    return any(normalize(option) in norm for option in options)


def chunk_has_evidence(chunk: str, evidence: str) -> bool:
    if normalize(evidence) in normalize(chunk):
        return True
    # A chunk boundary can cut the passage; accept a chunk holding most of its words.
    wanted = tokens(evidence)
    have = set(tokens(chunk))
    return bool(wanted) and sum(word in have for word in wanted) / len(wanted) >= 0.8


def is_refusal(answer: str) -> bool:
    norm = normalize(answer)
    return any(re.search(pattern, norm) for pattern in REFUSAL_PATTERNS)


# ---------------------------------------------------------------- HTTP


class Client:
    def __init__(self, args: argparse.Namespace):
        self.args = args
        self.token = args.token or os.environ.get("GROUNDLY_TOKEN")

    def url(self, service: str, path: str) -> str:
        if self.args.via_ui:
            return f"{self.args.base_url.rstrip('/')}/{service}-api{path}"
        port = {"auth": 8084, "upload": 8080, "query": 8083}[service]
        override = getattr(self.args, f"{service}_url")
        return f"{(override or f'http://localhost:{port}').rstrip('/')}{path}"

    def headers(self, extra: dict | None = None) -> dict:
        headers = dict(extra or {})
        if self.token:
            headers["Authorization"] = f"Bearer {self.token}"
        return headers

    def request(self, method: str, url: str, body: bytes | None = None, headers: dict | None = None,
                timeout: float = 30) -> tuple[int, bytes]:
        req = urllib.request.Request(url, data=body, method=method, headers=self.headers(headers))
        try:
            with urllib.request.urlopen(req, timeout=timeout) as response:
                return response.status, response.read()
        except urllib.error.HTTPError as error:
            return error.code, error.read()

    def json(self, method: str, url: str, payload: dict) -> tuple[int, dict]:
        status, body = self.request(method, url, json.dumps(payload).encode(),
                                    {"Content-Type": "application/json"})
        try:
            return status, json.loads(body or b"{}")
        except json.JSONDecodeError:
            return status, {"raw": body.decode(errors="replace")}

    def sign_in(self) -> None:
        email = self.args.email or os.environ.get("GROUNDLY_EMAIL")
        password = self.args.password or os.environ.get("GROUNDLY_PASSWORD")
        if self.token or not email:
            return
        status, body = self.json("POST", self.url("auth", "/api/v1/auth/login"),
                                 {"email": email, "password": password or ""})
        if status != 200:
            sys.exit(f"Sign-in failed ({status}): {body.get('message', body)}")
        self.token = body["accessToken"]

    # -- upload -------------------------------------------------------------

    def upload(self, path: pathlib.Path) -> str:
        data = path.read_bytes()
        checksum = hashlib.sha256(data).hexdigest()
        status, body = self.json("POST", self.url("upload", "/api/uploads/initiate"), {
            "bookId": "answer-eval",
            "title": path.stem,
            "fileName": path.name,
            "contentType": "application/pdf",
            "size": len(data),
            "uploadedBy": "answer-eval",
            "idempotencyKey": f"answer-eval-{checksum[:16]}-{uuid.uuid4().hex[:8]}",
            "checksum": checksum,
        })
        if status >= 300:
            sys.exit(f"Upload of {path.name} failed at initiate ({status}): {body}")
        file_id, strategy = body["fileId"], body.get("strategy")
        if strategy == "BACKEND":
            boundary = uuid.uuid4().hex
            form = (f"--{boundary}\r\nContent-Disposition: form-data; name=\"file\"; "
                    f"filename=\"{path.name}\"\r\nContent-Type: application/pdf\r\n\r\n").encode()
            form += data + f"\r\n--{boundary}--\r\n".encode()
            status, raw = self.request("POST", self.url("upload", f"/api/uploads/{file_id}/content"),
                                       form, {"Content-Type": f"multipart/form-data; boundary={boundary}"})
        elif strategy == "DIRECT_S3":
            put = urllib.request.Request(body["uploadUrl"], data=data, method="PUT",
                                         headers={"Content-Type": "application/pdf"})
            with urllib.request.urlopen(put, timeout=60):
                pass
            status, raw = self.request("POST", self.url("upload", f"/api/uploads/{file_id}/complete"))
        else:
            sys.exit(f"{path.name}: upload strategy {strategy} is not supported here; keep test files small")
        if status >= 300:
            sys.exit(f"Upload of {path.name} failed ({status}): {raw[:300]!r}")
        return file_id

    # -- query --------------------------------------------------------------

    def ask(self, question: str) -> dict:
        # fresh: a saved answer from an earlier run, or from before the documents were indexed,
        # would hide what search and the model do now.
        payload = {"question": question, "mode": "ALL_DOCUMENTS", "includeSources": True, "fresh": True}
        if self.args.top_k:
            payload["topK"] = self.args.top_k
        req = urllib.request.Request(
            self.url("query", "/api/v1/query/stream"),
            data=json.dumps(payload).encode(),
            method="POST",
            headers=self.headers({"Content-Type": "application/json", "Accept": "text/event-stream"}),
        )
        started = time.monotonic()
        first_token = None
        answer: list[str] = []
        sources: list[dict] = []
        error = None
        try:
            with urllib.request.urlopen(req, timeout=self.args.timeout) as response:
                data_lines: list[str] = []
                for raw in response:
                    line = raw.decode("utf-8").rstrip("\r\n")
                    if line.startswith("data:"):
                        data_lines.append(line[5:].lstrip())
                        continue
                    if line or not data_lines:
                        continue
                    event = json.loads("\n".join(data_lines))
                    data_lines = []
                    kind = event.get("type")
                    if kind == "token":
                        first_token = first_token or time.monotonic()
                        answer.append(event.get("content") or "")
                    elif kind == "sources":
                        sources = event.get("sources") or []
                    elif kind == "done":
                        break
        except urllib.error.HTTPError as http_error:
            body = http_error.read().decode(errors="replace")
            error = f"{http_error.code} {body[:200]}"
            if http_error.code == 404 and "NO_CONTEXT_FOUND" in body:
                error = "NO_CONTEXT_FOUND"
        except (urllib.error.URLError, TimeoutError, ConnectionError) as failure:
            error = str(failure)
        finished = time.monotonic()
        return {
            "answer": "".join(answer).strip(),
            "sources": sources,
            "error": error,
            "first_token_ms": round((first_token - started) * 1000) if first_token else None,
            "total_ms": round((finished - started) * 1000),
        }


# ---------------------------------------------------------------- scoring


def score(item: dict, result: dict) -> dict:
    answerable = item["category"] != "unanswerable"
    row = {
        "id": item["id"],
        "category": item["category"],
        "question": item["question"],
        "answer": result["answer"],
        "error": result["error"],
        "first_token_ms": result["first_token_ms"],
        "total_ms": result["total_ms"],
        "sources": len(result["sources"]),
    }
    if answerable:
        rank = next((i + 1 for i, chunk in enumerate(result["sources"])
                     if chunk_has_evidence(chunk.get("content") or "", item["evidence"])), None)
        facts = item.get("facts", [])
        found = [contains_fact(result["answer"], fact) for fact in facts]
        row.update(
            retrieval_hit=rank is not None,
            retrieval_rank=rank,
            fact_recall=(sum(found) / len(found)) if facts else 1.0,
            missing_facts=[fact if isinstance(fact, str) else fact[0]
                           for fact, ok in zip(facts, found) if not ok],
        )
        row["correct"] = result["error"] is None and all(found)
    else:
        row["correct"] = result["error"] == "NO_CONTEXT_FOUND" or (
            result["error"] is None and is_refusal(result["answer"]))
    return row


def summarize(rows: list[dict]) -> dict:
    answerable = [r for r in rows if r["category"] != "unanswerable"]
    unanswerable = [r for r in rows if r["category"] == "unanswerable"]
    latencies = [r["total_ms"] for r in rows if r["error"] is None]
    first = [r["first_token_ms"] for r in rows if r["first_token_ms"] is not None]

    def pct(values: list[float]) -> float:
        return round(100 * sum(values) / len(values), 1) if values else 0.0

    def p95(values: list[int]) -> int | None:
        if not values:
            return None
        ordered = sorted(values)
        return ordered[min(len(ordered) - 1, round(0.95 * (len(ordered) - 1)))]

    by_category = {}
    for category in sorted({r["category"] for r in rows}):
        group = [r for r in rows if r["category"] == category]
        by_category[category] = {"questions": len(group), "correct_pct": pct([r["correct"] for r in group])}

    return {
        "questions": len(rows),
        "answer_accuracy_pct": pct([r["correct"] for r in answerable]),
        "fact_recall_pct": pct([r["fact_recall"] for r in answerable]),
        "retrieval_hit_rate_pct": pct([r["retrieval_hit"] for r in answerable]),
        "retrieval_mrr": round(statistics.fmean(
            [1 / r["retrieval_rank"] if r["retrieval_rank"] else 0 for r in answerable]), 3) if answerable else 0,
        "refusal_accuracy_pct": pct([r["correct"] for r in unanswerable]),
        "errors": sum(1 for r in rows if r["error"] and r["error"] != "NO_CONTEXT_FOUND"),
        "latency_median_ms": round(statistics.median(latencies)) if latencies else None,
        "latency_p95_ms": p95(latencies),
        "first_token_median_ms": round(statistics.median(first)) if first else None,
        "by_category": by_category,
    }


def markdown(summary: dict, rows: list[dict], meta: dict, thresholds: dict, failed: list[str],
             comparison: list[dict] | None = None) -> str:
    lines = [
        f"# Answer quality report, {meta['finished_at']}",
        "",
        f"Query service: `{meta['query_url']}`. Questions: {summary['questions']}. "
        f"Result: **{'PASS' if not failed else 'FAIL'}**"
        + (f" ({', '.join(failed)})." if failed else "."),
        "",
        "| Measure | Value | Threshold |",
        "| --- | --- | --- |",
        f"| Answer accuracy (all facts present) | {summary['answer_accuracy_pct']}% | {thresholds['answer']}% |",
        f"| Fact recall | {summary['fact_recall_pct']}% | |",
        f"| Retrieval hit rate | {summary['retrieval_hit_rate_pct']}% | {thresholds['retrieval']}% |",
        f"| Retrieval MRR | {summary['retrieval_mrr']} | |",
        f"| Says \"not enough information\" when it should | {summary['refusal_accuracy_pct']}% | {thresholds['refusal']}% |",
        f"| Failed requests | {summary['errors']} | 0 |",
        f"| Latency median / p95 | {summary['latency_median_ms']} / {summary['latency_p95_ms']} ms | |",
        f"| First token median | {summary['first_token_median_ms']} ms | |",
    ]
    if meta.get("gate") == "retrieval":
        lines += ["", "Only retrieval is checked in this run. Answer and refusal scores are shown "
                      "but do not fail it, since they depend on the answer model."]
    lines += baseline_markdown(comparison or [])
    lines += [
        "",
        "## By category",
        "",
        "| Category | Questions | Correct |",
        "| --- | --- | --- |",
    ]
    lines += [f"| {name} | {data['questions']} | {data['correct_pct']}% |"
              for name, data in summary["by_category"].items()]
    misses = [r for r in rows if not r["correct"] or r.get("retrieval_hit") is False]
    lines += ["", "## Questions to look at", ""]
    if not misses:
        lines.append("None.")
    else:
        lines += ["| Question | Retrieved | Missing | Answer |", "| --- | --- | --- | --- |"]
        for r in misses:
            retrieved = ("rank " + str(r["retrieval_rank"])) if r.get("retrieval_rank") else (
                "n/a" if r["category"] == "unanswerable" else "no")
            missing = ", ".join(r.get("missing_facts") or []) or ("should refuse" if r["category"] == "unanswerable" else "")
            answer = (r["error"] or r["answer"]).replace("|", "\\|").replace("\n", " ")
            lines.append(f"| `{r['id']}` {r['question']} | {retrieved} | {missing} | {answer[:160]} |")
    return "\n".join(lines) + "\n"


# ---------------------------------------------------------------- baseline


def load_baseline(path: pathlib.Path) -> dict | None:
    """The saved baseline, or None when the file does not exist yet."""
    if not path.exists():
        return None
    baseline = json.loads(path.read_text())
    unknown = set(baseline.get("scores", {})) - set(BASELINE_MEASURES)
    if unknown:
        raise ValueError(f"{path}: unknown measures {', '.join(sorted(unknown))}")
    return baseline


def compare_with_baseline(summary: dict, baseline: dict, measures: tuple[str, ...]) -> list[dict]:
    """One row per measure in both the baseline and `measures`; `worse` is set when the score
    dropped by more than the tolerance saved for it."""
    rows = []
    for key in measures:
        if key not in baseline.get("scores", {}):
            continue
        saved = baseline["scores"][key]
        tolerance = baseline.get("tolerance", {}).get(key, 0)
        now = summary[key]
        rows.append({
            "measure": key,
            "label": BASELINE_MEASURES[key][0],
            "baseline": saved,
            "now": now,
            "change": round(now - saved, 3),
            "tolerance": tolerance,
            "worse": now < round(saved - tolerance, 3),
        })
    return rows


def updated_baseline(baseline: dict | None, summary: dict, when: str,
                     measures: tuple[str, ...] = tuple(BASELINE_MEASURES)) -> dict:
    """The baseline with the scores of `measures` replaced by this run's, keeping its tolerances
    and any other saved score."""
    result = dict(baseline or {})
    result.setdefault("tolerance", {"retrieval_hit_rate_pct": 5, "retrieval_mrr": 0.05,
                                    "answer_accuracy_pct": 10, "refusal_accuracy_pct": 25})
    result["scores"] = {**result.get("scores", {}), **{key: summary[key] for key in measures}}
    result["updated"] = when
    return result


def baseline_markdown(comparison: list[dict]) -> list[str]:
    if not comparison:
        return []
    lines = ["", "## Compared with the baseline", "",
             "| Measure | Baseline | Now | Change | Allowed drop | |", "| --- | --- | --- | --- | --- | --- |"]
    for row in comparison:
        unit = BASELINE_MEASURES[row["measure"]][1]
        allowed = f"{row['tolerance']} {unit}".strip()
        sign = "+" if row["change"] > 0 else ""
        lines.append(f"| {row['label']} | {row['baseline']} | {row['now']} | {sign}{row['change']} | "
                     f"{allowed} | {'worse' if row['worse'] else 'ok'} |")
    return lines


# ---------------------------------------------------------------- main


def wait_until_indexed(client: Client, items: list[dict], timeout: float) -> None:
    probes = {}
    for item in items:
        if item.get("document") and item["document"] not in probes:
            probes[item["document"]] = item
    deadline = time.monotonic() + timeout
    pending = dict(probes)
    while pending and time.monotonic() < deadline:
        for document, item in list(pending.items()):
            result = client.ask(item["question"])
            if any(chunk_has_evidence(c.get("content") or "", item["evidence"]) for c in result["sources"]):
                print(f"  indexed: {document}")
                del pending[document]
        if pending:
            time.sleep(5)
    if pending:
        sys.exit("Timed out waiting for: " + ", ".join(pending) + ". Check the processing and embedding logs.")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--questions", default=str(HERE / "questions.jsonl"))
    parser.add_argument("--only", help="comma-separated question ids or categories")
    parser.add_argument("--upload", action="store_true", help="upload eval/documents/*.pdf first and wait until searchable")
    parser.add_argument("--wait", type=float, default=300, help="seconds to wait for uploads to be searchable")
    parser.add_argument("--via-ui", action="store_true", help="call the services through the UI's /<service>-api paths")
    parser.add_argument("--base-url", default="http://localhost:3000", help="UI address, with --via-ui")
    parser.add_argument("--query-url", help="query service address (default http://localhost:8083)")
    parser.add_argument("--upload-url", help="upload service address (default http://localhost:8080)")
    parser.add_argument("--auth-url", help="auth service address (default http://localhost:8084)")
    parser.add_argument("--token", help="access token (or GROUNDLY_TOKEN)")
    parser.add_argument("--email", help="sign in with this account (or GROUNDLY_EMAIL)")
    parser.add_argument("--password", help="password for --email (or GROUNDLY_PASSWORD)")
    parser.add_argument("--top-k", type=int, help="sources per question (default: the service's setting)")
    parser.add_argument("--timeout", type=float, default=180, help="seconds per question")
    parser.add_argument("--min-answer", type=float, default=float(os.environ.get("EVAL_MIN_ANSWER", 70)))
    parser.add_argument("--min-retrieval", type=float, default=float(os.environ.get("EVAL_MIN_RETRIEVAL", 85)))
    parser.add_argument("--min-refusal", type=float, default=float(os.environ.get("EVAL_MIN_REFUSAL", 75)))
    parser.add_argument("--gate", choices=("all", "retrieval"), default=os.environ.get("EVAL_GATE", "all"),
                        help="what fails the run: every threshold, or retrieval only (answer and refusal "
                             "scores are still reported)")
    parser.add_argument("--baseline", default=os.environ.get("EVAL_BASELINE"),
                        help="JSON file of saved scores; the run fails when a score drops below it by more "
                             "than its tolerance")
    parser.add_argument("--update-baseline", action="store_true",
                        help="write this run's scores to --baseline instead of comparing with it")
    parser.add_argument("--out", default=str(HERE / "reports"))
    args = parser.parse_args()
    if args.update_baseline and not args.baseline:
        parser.error("--update-baseline needs --baseline")
    baseline_path = pathlib.Path(args.baseline) if args.baseline else None
    baseline = load_baseline(baseline_path) if baseline_path else None

    items = [json.loads(line) for line in pathlib.Path(args.questions).read_text().splitlines() if line.strip()]
    if args.only:
        wanted = {value.strip() for value in args.only.split(",")}
        items = [i for i in items if i["id"] in wanted or i["category"] in wanted]

    client = Client(args)
    client.sign_in()

    if args.upload:
        documents = sorted((HERE / "documents").glob("*.pdf"))
        print(f"Uploading {len(documents)} documents")
        for document in documents:
            print(f"  {document.name}: {client.upload(document)}")
        print("Waiting until they can be searched")
        wait_until_indexed(client, items, args.wait)

    started = dt.datetime.now(dt.timezone.utc)
    rows = []
    for number, item in enumerate(items, start=1):
        row = score(item, client.ask(item["question"]))
        rows.append(row)
        mark = "ok  " if row["correct"] else "MISS"
        hit = "" if row["category"] == "unanswerable" else ("  retrieved" if row["retrieval_hit"] else "  not retrieved")
        print(f"[{number:2}/{len(items)}] {mark} {item['id']}{hit}  {row['total_ms']} ms")

    summary = summarize(rows)
    thresholds = {"answer": args.min_answer, "retrieval": args.min_retrieval, "refusal": args.min_refusal}
    checked = (("retrieval hit rate", "retrieval_hit_rate_pct"),) if args.gate == "retrieval" else (
        ("answer accuracy", "answer_accuracy_pct"),
        ("retrieval hit rate", "retrieval_hit_rate_pct"),
        ("refusal accuracy", "refusal_accuracy_pct"))
    failed = [f"{name} below threshold" for name, key in checked if summary[key] < thresholds[name.split()[0]]]
    if summary["errors"]:
        failed.append("failed requests")

    finished = dt.datetime.now(dt.timezone.utc)
    comparison: list[dict] = []
    measures = RETRIEVAL_MEASURES if args.gate == "retrieval" else tuple(BASELINE_MEASURES)
    if baseline_path and args.update_baseline:
        saved = updated_baseline(baseline, summary, finished.date().isoformat(), measures)
        baseline_path.write_text(json.dumps(saved, indent=2) + "\n")
        print(f"Saved this run's scores to {baseline_path}")
    elif baseline is not None:
        comparison = compare_with_baseline(summary, baseline, measures)
        failed += [f"{row['label'][0].lower()}{row['label'][1:]} dropped below the baseline"
                   for row in comparison if row["worse"]]
    elif baseline_path:
        print(f"No baseline at {baseline_path} yet. Save one with --update-baseline.")

    meta = {
        "started_at": started.isoformat(timespec="seconds"),
        "finished_at": finished.strftime("%Y-%m-%d %H:%M UTC"),
        "query_url": client.url("query", "/api/v1/query/stream"),
        "gate": args.gate,
    }
    out = pathlib.Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    stamp = started.strftime("%Y%m%d-%H%M%S")
    (out / f"answer-eval-{stamp}.json").write_text(json.dumps(
        {"meta": meta, "thresholds": thresholds, "summary": summary, "baseline": comparison,
         "passed": not failed, "results": rows},
        indent=2))
    report = markdown(summary, rows, meta, thresholds, failed, comparison)
    (out / f"answer-eval-{stamp}.md").write_text(report)
    step_summary = os.environ.get("GITHUB_STEP_SUMMARY")
    if step_summary:
        with open(step_summary, "a", encoding="utf-8") as handle:
            handle.write(report)

    print()
    print(f"Answer accuracy {summary['answer_accuracy_pct']}%, retrieval hit rate "
          f"{summary['retrieval_hit_rate_pct']}% (MRR {summary['retrieval_mrr']}), refusals "
          f"{summary['refusal_accuracy_pct']}%, median {summary['latency_median_ms']} ms")
    print(f"Report: {out / f'answer-eval-{stamp}.md'}")
    for row in comparison:
        print(f"  {row['label']}: {row['now']} (baseline {row['baseline']}, allowed drop {row['tolerance']})"
              + ("  WORSE" if row["worse"] else ""))
    if failed:
        print("FAIL: " + ", ".join(failed))
        return 1
    print("PASS")
    return 0


if __name__ == "__main__":
    sys.exit(main())
