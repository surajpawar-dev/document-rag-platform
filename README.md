# Document RAG Platform

Parent repository for the Document RAG microservice platform. The service folders are Git submodules, so each service keeps its own Git history and GitHub repository.

## Services

- `rag-upload-service` - file upload, metadata, and S3 integration entrypoint.
- `rag-document-processing-service` - document ingestion, parsing, extraction, and chunk preparation.
- `rag-embedding-service` - embedding generation, vector indexing, and semantic search.
- `rag-query-service` - user question handling, retrieval orchestration, and streaming LLM answers.

## Clone

Clone the parent and all services in one command:

```powershell
git clone --recurse-submodules https://github.com/surajpawar-dev/document-rag-platform.git
```

If the parent was cloned without submodules:

```powershell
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

## Run

From this folder:

```bash
docker compose up --build
```

The first start pulls the Ollama models (`nomic-embed-text` for embeddings and `llama3.1` for
answers, about 5 GB), so it takes a while. Services start in order and wait for their
dependencies' health checks. Open the UI at http://localhost:3000.

This compose file is for local development. It uses:

- LocalStack for S3 and SQS. `localstack/init/ready.d/init-aws.sh` creates the `documents`
  bucket (with CORS for browser uploads) and the three queues with their DLQs.
- Two PostgreSQL containers for document processing and embedding state.
- OpenSearch (security plugin off, single node) for upload metadata and embedding vectors.
- Ollama for embeddings and answers, plus a one-off container that pulls the models.

Do not use the local compose file unchanged for production.

Default host ports:

- UI: `http://localhost:3000` (nginx proxies the four APIs under `/upload-api`, `/documents-api`,
  `/embedding-api`, `/query-api`)
- Upload service: `http://localhost:8080`
- Document processing service: `http://localhost:8081`
- Embedding service: `http://localhost:8082`
- Query service: `http://localhost:8083`
- OpenSearch: `http://localhost:9200`
- LocalStack: `http://localhost:4566`
- Ollama: `http://localhost:11434`

Useful overrides (set in your shell or a `.env` file next to `docker-compose.yml`):

| Variable | Default | What it changes |
| --- | --- | --- |
| `OLLAMA_EMBEDDING_MODEL` | `nomic-embed-text` | Embedding model (index is 768 dimensions) |
| `LLM_MODEL` | `llama3.1` | Model the query service streams answers from |

### Check it works

1. Upload a PDF in the UI, or with curl:

   ```bash
   curl -X POST localhost:8080/api/uploads/initiate -H 'Content-Type: application/json' \
     -d '{"bookId":"book-1","title":"Test","fileName":"test.pdf","contentType":"application/pdf",
          "size":<bytes>,"uploadedBy":"me","idempotencyKey":"try-1"}'
   curl -X POST localhost:8080/api/uploads/<fileId>/content -F file=@test.pdf
   ```

2. Watch the document move to `READY` and then `INDEXED`:
   `GET http://localhost:8081/documents/<fileId>`.
3. Ask a question:

   ```bash
   curl -N -X POST localhost:8083/api/v1/query/stream -H 'Content-Type: application/json' \
     -d '{"question":"What is this document about?","includeSources":true}'
   ```

4. If something stalls, look for messages in a DLQ:

   ```bash
   docker compose exec localstack awslocal sqs get-queue-attributes \
     --queue-url http://localhost:4566/000000000000/document-ready-dlq \
     --attribute-names ApproximateNumberOfMessages
   ```

### Run a service from your IDE

Start the infrastructure only, then run the service with the `local` profile:

```bash
docker compose up -d localstack opensearch document-processing-db embedding-db ollama ollama-pull
SPRING_PROFILES_ACTIVE=local AWS_ACCESS_KEY_ID=test AWS_SECRET_ACCESS_KEY=test ./mvnw spring-boot:run
```

The `local` profile points at the containers on `localhost` and uses the same ports as compose.

### Known limits

- Files over 100 MB use multipart upload, which the UI does not support yet.
- The `prod` profile turns on JWT checks; set the issuer settings before using it.
- Answers come from a local Ollama model. If you plan to use Claude on AWS (Amazon Bedrock)
  instead, that is a change to `rag-query-service`'s LLM client and is not part of this setup.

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

## Working On A Service

Each service is worked on independently inside its own folder:

```powershell
cd rag-upload-service
git status
git add .
git commit -m "Your service change"
git push origin main
```

After a service commit is pushed, update the parent repo pointer:

```powershell
cd ..
git add rag-upload-service
git commit -m "Update upload service submodule"
git push origin main
```

## Naming Convention

Use `rag-<capability>-service` for backend services added to this platform.

Examples:

- `rag-auth-service`
- `rag-query-service`
- `rag-chat-service`
- `rag-api-gateway`
- `rag-observability-service`
