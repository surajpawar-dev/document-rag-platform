# Document RAG Platform

Upload PDFs and ask questions about them. The platform stores each PDF in S3, splits it into
chunks, embeds the chunks into OpenSearch, and answers questions with a local Ollama model,
streaming the answer with the passages it came from.

This is the parent repository. Each service is a Git submodule with its own repository, history
and pull requests, and each one can run and be tested on its own.

## Services

| Folder | Port | What it does | Runs on its own with |
| --- | --- | --- | --- |
| `rag-ui` | 3000 | React app: upload, document list, chat | `npm run dev` (see [The UI](#the-ui)) |
| `rag-upload-service` | 8080 | Upload API, S3 storage, upload metadata, sends `document-uploaded` | LocalStack + OpenSearch |
| `rag-document-processing-service` | 8081 | Reads the PDF, cleans and chunks the text, sends `document-ready` | LocalStack + PostgreSQL |
| `rag-embedding-service` | 8082 | Embeds chunks with Ollama, stores vectors in OpenSearch, search API | LocalStack + PostgreSQL + OpenSearch (mock embeddings by default) |
| `rag-query-service` | 8083 | Retrieves chunks, prompts the model, streams the answer | Two stand-in servers that return a fixed answer |

Each service folder has its own `docker-compose.yml` with only what that service needs, and a
README that shows how to start it, test it alone, and switch on its real neighbours one at a
time.

## Prerequisites

| Tool | Version | Needed for |
| --- | --- | --- |
| Git | 2.30+ | Cloning with submodules |
| Docker with Docker Compose v2 | Docker 24+ | Running the platform |
| Memory for Docker | 8 GB or more | OpenSearch and the Ollama models |
| Disk | About 10 GB free | Images and the models (`llama3.1` is about 5 GB) |
| JDK | 21 | Only to run or build a service from source |
| Node.js | 20+ | Only to run the UI from source |

On Windows, use Docker Desktop with the WSL 2 backend. On Linux, OpenSearch also needs
`sudo sysctl -w vm.max_map_count=262144`.

## Clone

Clone the parent and all services in one command:

```bash
git clone --recurse-submodules https://github.com/surajpawar-dev/document-rag-platform.git
```

If the parent was cloned without submodules:

```bash
git submodule update --init --recursive
```

## How a document flows

```text
rag-ui ──► rag-upload-service ──► S3 (PDF)
                 │
                 └─ SQS document-uploaded ──► rag-document-processing-service
                                                   │  (PDF text + chunks in Postgres)
                                                   └─ SQS document-ready ──► rag-embedding-service
                                                                                │  (Ollama embeddings → OpenSearch kNN index)
rag-document-processing-service ◄── SQS embedding-created ─────────────────────┘  (status READY → INDEXED)

rag-ui ──► rag-query-service ──► rag-embedding-service /search ──► Ollama chat (streamed answer)
```

The upload `fileId` is the document id in every service, so the UI can use one id to view,
reprocess, or scope a question to a document.

Every queue has a dead-letter queue (`<name>-dlq`). A message that fails is left on the queue and
retried after its visibility timeout; after 5 failed receives it moves to the DLQ. Malformed
messages are deleted straight away so they don't block the queue.

## Run the whole platform

From this folder:

```bash
cp .env.example .env      # optional: change the models here
docker compose up -d --build
docker compose ps         # every service should become "healthy"
```

The first start pulls the Ollama models (`nomic-embed-text` for embeddings and `llama3.1` for
answers, about 5 GB), so it takes a while. Services start in order and wait for their
dependencies' health checks. Then open the UI at http://localhost:3000.

Stop with `docker compose down`. Add `-v` to also delete the documents, databases and models.

This compose file is for local development. It uses:

- LocalStack for S3 and SQS. `localstack/init/ready.d/init-aws.sh` creates the `documents`
  bucket (with CORS for browser uploads) and the three queues with their dead-letter queues.
- Two PostgreSQL containers, for document processing and for embedding state.
- OpenSearch (single node, security plugin off) for upload metadata and embedding vectors.
- Ollama for embeddings and answers, plus a one-off container that pulls the models.

Do not use it unchanged for production.

### Ports

| URL | What |
| --- | --- |
| http://localhost:3000 | UI. nginx forwards `/upload-api`, `/documents-api`, `/embedding-api` and `/query-api` to the services |
| http://localhost:8080 | Upload service |
| http://localhost:8081 | Document processing service |
| http://localhost:8082 | Embedding service |
| http://localhost:8083 | Query service |
| http://localhost:9200 | OpenSearch |
| http://localhost:4566 | LocalStack (S3 and SQS) |
| http://localhost:11434 | Ollama |
| `localhost:5433`, `localhost:5434` | PostgreSQL for processing and for embeddings |

### Settings

Copy `.env.example` to `.env` next to `docker-compose.yml`; Docker Compose reads it by itself.
`.env` is git-ignored.

| Variable | Default | What it changes |
| --- | --- | --- |
| `OLLAMA_EMBEDDING_MODEL` | `nomic-embed-text` | Embedding model. The index is 768 dimensions, so a model with another size also needs a new index |
| `LLM_MODEL` | `llama3.1` | Model the query service answers with. A smaller one such as `llama3.2` is faster on a laptop |

Every other setting is in the service READMEs.

### Queues

| Queue | From | To | Meaning |
| --- | --- | --- | --- |
| `document-uploaded` | upload | processing | A PDF is in S3 |
| `document-ready` | processing | embedding | The PDF is chunked |
| `embedding-created` | embedding | processing | The chunks are embedded, so the document becomes `INDEXED` |

A message that fails stays on its queue and is tried again after its visibility timeout (300
seconds). After 5 failed tries it moves to `<queue>-dlq`.

### Check it works

1. Upload a PDF in the UI, or with curl (bash; on Windows use Git Bash or WSL):

   ```bash
   FILE=test.pdf
   curl -s -X POST localhost:8080/api/uploads/initiate -H 'Content-Type: application/json' \
     -d "{\"bookId\":\"book-1\",\"title\":\"Test\",\"fileName\":\"$FILE\",\"contentType\":\"application/pdf\",
          \"size\":$(wc -c < $FILE),\"uploadedBy\":\"me\",\"idempotencyKey\":\"try-$(date +%s)\"}"
   curl -s -X POST localhost:8080/api/uploads/<fileId>/content -F "file=@$FILE;type=application/pdf"
   ```

2. Watch the document move to `READY` and then `INDEXED` (a few seconds for a small PDF, longer
   on the first run while Ollama loads the model):

   ```bash
   curl -s localhost:8081/documents/<fileId>/status
   ```

3. Ask a question:

   ```bash
   curl -N -X POST localhost:8083/api/v1/query/stream -H 'Content-Type: application/json' \
     -d '{"question":"What is this document about?","includeSources":true}'
   ```

### Troubleshooting

| What you see | What to check |
| --- | --- |
| A container stays `starting` or `unhealthy` | `docker compose logs <service>`. The services wait for their dependencies, so look at the first unhealthy one |
| `opensearch` keeps restarting | Give Docker more memory (8 GB), and on Linux set `vm.max_map_count` as above |
| `ollama-pull` is still running | The first model download takes several minutes. `docker compose logs -f ollama-pull` shows progress |
| `QueueDoesNotExist` or `NoSuchBucket` in a log | The LocalStack init script did not run. On Windows, make sure `localstack/init/ready.d/init-aws.sh` has LF line endings (`.gitattributes` keeps them; clone again if you changed `core.autocrlf`) |
| `port is already allocated` | Another program, or a service's own compose stack, uses that port. Stop it with `docker compose down` in that folder |
| A document stays `READY` | The embedding step failed. `docker compose logs rag-embedding-service`, then check the DLQ below |
| A document is `FAILED` | `curl localhost:8081/documents/<fileId>/status` shows the reason |
| The answer is slow | The first question loads the model. Try a smaller `LLM_MODEL` |
| Empty service folders after cloning | Run `git submodule update --init --recursive` |

Messages that failed five times wait in a dead-letter queue:

```bash
docker compose exec localstack awslocal sqs get-queue-attributes \
  --queue-url http://localhost:4566/000000000000/document-ready-dlq \
  --attribute-names ApproximateNumberOfMessages
```

## Run one service on its own

Stop the whole platform first (`docker compose down`), because the service stacks use the same
ports. Then go into the service folder and follow its README. In short:

```bash
cd rag-embedding-service
docker compose up -d                                          # only this service's infrastructure
./mvnw spring-boot:run -Dspring-boot.run.profiles=local       # the service from source
# or: docker compose --profile app up -d --build              # the service in a container too
docker compose down -v                                        # stop and delete the data
```

The services talk to each other only through the queues and two HTTP calls (embedding reads
chunks from processing; query calls embedding's search), so you can run any one of them, or a
few, from your IDE while the rest run in Docker.

## The UI

`rag-ui` is a React and TypeScript app built with Vite. In the platform it runs in Docker behind
nginx on port 3000. To work on it with hot reload:

```bash
cd rag-ui
npm ci
npm run dev        # http://localhost:3000
```

The dev server forwards `/upload-api`, `/documents-api`, `/embedding-api` and `/query-api` to
`localhost:8080` through `8083`, so start the services first (the whole platform, or only the
ones you need). `npm run build` type-checks and builds the production files into `dist/`.

### Known limits

- Files over 100 MB use multipart upload, which the UI does not support yet.
- The `prod` profile turns on JWT checks; set the issuer settings before using it.
- Answers come from a local Ollama model. Moving to a hosted model such as one on Amazon Bedrock
  is a change to `rag-query-service`'s LLM client and is not part of this setup.

## Higher Environments

For dev, staging, or production deployments, run the services with:

```text
SPRING_PROFILES_ACTIVE=prod
```

Provide infrastructure values through environment variables, secrets, or your deployment platform:

- Real PostgreSQL databases for `rag-document-processing-service` and `rag-embedding-service`.
- Real S3 bucket for uploaded PDFs.
- Real SQS queues for `document-uploaded`, `document-ready` and `embedding-created` events, each with a dead-letter queue.
- Real OpenSearch endpoint for metadata and vector indexes.
- Real Ollama or embedding model endpoint reachable by `rag-embedding-service`.
- Real LLM endpoint reachable by `rag-query-service`.
- AWS credentials through IAM role, task role, instance profile, or the standard AWS SDK credential chain.

LocalStack endpoints such as `AWS_S3_ENDPOINT=http://localstack:4566` and `AWS_SQS_ENDPOINT=http://localstack:4566` are local-only. In production, leave AWS endpoint override variables empty or unset so the AWS SDK uses real AWS service endpoints automatically.

Each service README contains the detailed infrastructure checklist and required environment variables for that service.

## Working on a service

Each service is its own repository, so work on a branch inside the service folder and open a
pull request in that service's repository:

```bash
cd rag-upload-service
git switch -c feature/my-change
# ... change, then check it
./mvnw verify
git commit -am "Describe the change"
git push -u origin feature/my-change
```

After the service pull request is merged, point the parent at the new commit:

```bash
cd rag-upload-service && git switch main && git pull && cd ..
git switch -c update-upload-service
git add rag-upload-service
git commit -m "Update rag-upload-service"
git push -u origin update-upload-service
```

and open a pull request in this repository.

## Naming Convention

Use `rag-<capability>-service` for backend services added to this platform.

Examples:

- `rag-auth-service`
- `rag-query-service`
- `rag-chat-service`
- `rag-api-gateway`
- `rag-observability-service`
