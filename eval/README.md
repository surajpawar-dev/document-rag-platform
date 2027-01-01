# Answer quality check

A fixed set of questions with known answers, a script that asks them through the query
service, and a report that says how good the answers and the retrieval are. Run it after you
change chunking, embeddings, search, reranking, the prompt or the model, and compare the
numbers with the last run.

## What is here

| Path | What it is |
| --- | --- |
| `documents/*.txt` | Six short test documents: two invoices from the same supplier, a leave policy and a travel policy from the same company, an incident report and a product spec. The look-alike pairs make search pick the right one of two similar documents |
| `documents/*.pdf` | The same documents as PDFs, for upload. Rebuild them with `python3 eval/documents/make_documents.py` after editing a `.txt` |
| `questions.jsonl` | 28 questions: 24 the documents answer and 4 they cannot |
| `run_eval.py` | Asks the questions, scores the answers and writes the report |
| `test_run_eval.py` | Tests for the scoring rules, the baseline and the question set |
| `baseline.json` | The saved retrieval scores the build compares with, and how far each may drop |
| `ci/docker-compose.quality.yml` | Changes to `docker-compose.yml` for the build: sign-in off and a small answer model |
| `reports/` | Reports land here (git-ignored) |

Nothing to install: the script uses only the Python 3.10+ standard library.

## Run it

Start the platform (`docker compose up -d`, see the main README), then from the repository root:

```bash
# First time: upload the six test PDFs, wait until they are searchable, then score
python3 eval/run_eval.py --upload

# Later runs: the documents are already indexed
python3 eval/run_eval.py

# With login on, sign in first (or pass --token / set GROUNDLY_TOKEN)
python3 eval/run_eval.py --email admin@groundly.local --password admin12345

# Through the UI's nginx instead of the service ports
python3 eval/run_eval.py --via-ui --base-url http://localhost:3000

# A few questions only, by id or category
python3 eval/run_eval.py --only numeric,inv-due
```

It prints one line per question and writes `reports/answer-eval-<time>.md` and `.json`.
The exit code is `1` when a score is under its threshold, so a pipeline can stop on it.

Upload the test documents into an environment you can clean up afterwards; they show up in the
document list like any other upload.

## What the report measures

| Measure | How it is worked out |
| --- | --- |
| Answer accuracy | Share of the 24 answerable questions whose answer contains every expected fact. Numbers match with or without thousands separators (`247,800`, `2,47,800`, `247800`), and each fact can list other wordings (`18 percent` or `18%`) |
| Fact recall | Share of expected facts found, averaged over the answerable questions. Shows partial answers that accuracy counts as wrong |
| Retrieval hit rate | Share of answerable questions where a returned source chunk holds the passage with the answer (the `evidence` line). A chunk holding 80% of the passage's words also counts, since a chunk boundary can cut it |
| Retrieval MRR | Mean of 1 / rank of the first such chunk, 0 when none. 1.0 means it is always the top source |
| Refusal accuracy | Share of the 4 unanswerable questions where the answer says there is not enough information (or the service finds no context at all) instead of making something up |
| Latency | Median and 95th percentile time for the whole answer, and median time to the first token |

The "Questions to look at" table lists every miss with the rank of the right chunk, the
missing facts and the start of the answer. A miss with the right chunk at rank 1 points at the
prompt or the model; a miss with no right chunk points at chunking, embeddings or search.

## Thresholds

| Option | Variable | Default |
| --- | --- | --- |
| `--min-answer` | `EVAL_MIN_ANSWER` | `70` (percent) |
| `--min-retrieval` | `EVAL_MIN_RETRIEVAL` | `85` |
| `--min-refusal` | `EVAL_MIN_REFUSAL` | `75` |
| `--gate` | `EVAL_GATE` | `all` (or `retrieval`) |
| `--baseline` | `EVAL_BASELINE` | none |

Any failed request also fails the run. Raise the thresholds as the scores improve so a change
that makes answers worse is caught.

## Baseline

A threshold only catches a big fall. `baseline.json` holds the scores of the last good run, and
`--baseline eval/baseline.json` fails the run when a score drops further below them than its
`tolerance` allows. The report then has a "Compared with the baseline" table.

| Measure | Allowed drop |
| --- | --- |
| Retrieval hit rate | 5 points, so one of the 24 answerable questions can slip but two cannot |
| Retrieval MRR | 0.05 |
| Answer accuracy, refusal accuracy | 10 and 25 points, when they are saved and `--gate all` is used |

`--gate retrieval` checks only the retrieval hit rate threshold, the retrieval baseline and
failed requests. Answer and refusal scores are still reported, but they depend on the answer
model, so they do not fail the run.

When a change makes retrieval better, save the new scores and commit the file with the change:

```bash
python3 eval/run_eval.py --gate retrieval --top-k 3 --baseline eval/baseline.json --update-baseline
```

Only the scores the gate checks are replaced; the tolerances and other saved scores stay.

## In the build

The **Answer quality** workflow (`.github/workflows/answer-quality.yml`) runs on every pull
request, on pushes to `main` and by hand from the Actions tab. It:

1. runs the scoring tests
2. starts the platform with `docker compose -f docker-compose.yml -f eval/ci/docker-compose.quality.yml`:
   sign-in off (so the auth service is not needed), `nomic-embed-text` for embeddings and
   `qwen2.5:0.5b` as the answer model
3. uploads the six test documents and waits until they are searchable
4. asks every question with three sources each (`--top-k 3`), so the right passage has to rank
   near the top, and compares with `baseline.json` (`--gate retrieval`)

The report is on the run's summary page and kept as the `answer-quality-report` artifact. When
the run fails, the last lines of each service's log are printed.

Run the same thing locally:

```bash
export SECURITY_JWT_ENABLED=false LLM_MODEL=qwen2.5:0.5b
docker compose -f docker-compose.yml -f eval/ci/docker-compose.quality.yml up -d --build \
  groundly-upload-service groundly-query-service
python3 eval/run_eval.py --upload --gate retrieval --top-k 3 --baseline eval/baseline.json
```

Every question is asked with `fresh` set, so a saved answer from an earlier run never stands in
for what search and the model do now.

## Add a question

Add one line to `questions.jsonl` (shown over several lines here):

```json
{"id": "rtr-usb", "category": "lookup", "question": "Does the Atlas X2 have a USB port?",
 "document": "atlas-x2-router-spec.pdf", "evidence": "1 USB 3.0 port for shared storage",
 "facts": [["usb 3.0", "usb 3"]]}
```

- `category`: `lookup`, `numeric`, `multi_fact` or `unanswerable` (an unanswerable question
  has no `document`, `evidence` or `facts`)
- `evidence`: words copied from the document that answer the question
- `facts`: every fact the answer must contain; a list inside the list means any one of those
  wordings

To test your own documents, put the `.txt` in `documents/`, rebuild the PDFs and add questions
for it. `python3 -m unittest discover -s eval` checks that each `evidence` line is really in its
document.

## Settings

| Option | Default | What it changes |
| --- | --- | --- |
| `--query-url`, `--upload-url`, `--auth-url` | `http://localhost:8083`, `8080`, `8084` | Service addresses |
| `--top-k` | the query service's setting | Sources asked for per question |
| `--timeout` | `180` | Seconds allowed per question. A large local model can need more |
| `--wait` | `300` | Seconds to wait for uploads to become searchable |
| `--out` | `eval/reports` | Where reports go |
