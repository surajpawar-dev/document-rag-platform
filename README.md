<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/groundly-logo-dark.svg" />
    <img src="docs/brand/groundly-logo-light.svg" alt="Groundly" height="58" />
  </picture>
</p>

# Groundly

Upload documents and ask questions about them. The platform accepts PDF (including scanned PDFs,
read with Tesseract OCR), Word (.docx), plain text, Markdown and HTML. It stores each file in S3,
splits it into chunks, embeds the chunks into OpenSearch, and answers questions with a local
Ollama model, streaming the answer with the passages it came from and the page each one is on.

This is the parent repository. Each service is a Git submodule with its own repository, history
and pull requests, and each one can run and be tested on its own.

## Services

| Folder | Port | What it does | Runs on its own with |
| --- | --- | --- | --- |
| `groundly-ui` | 3000 | React app: upload, document list, chat | `npm run dev` (see [The UI](#the-ui)) |
| `groundly-upload-service` | 8080 | Upload API, S3 storage, upload metadata, sends `document-uploaded` | LocalStack + OpenSearch |
| `groundly-document-processing-service` | 8081 | Reads the document (OCR for scanned PDF pages), cleans and chunks the text, sends `document-ready` | LocalStack + PostgreSQL |
| `groundly-embedding-service` | 8082 | Embeds chunks with Ollama, stores vectors in OpenSearch, search API | LocalStack + PostgreSQL + OpenSearch (mock embeddings by default) |
| `groundly-query-service` | 8083 | Retrieves chunks, prompts the model, streams the answer | Two stand-in servers that return a fixed answer |
| `groundly-auth-service` | 8084 | Sign-in, accounts and signed tokens that every other service checks | PostgreSQL |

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

## Required configuration

What the platform needs, which service uses it, and how it is provided. Locally, the compose
file provides all of it, so you only need Docker. For dev, staging or production you create the
resources once and pass their names to the services as environment variables.

| Resource | Default name | Used by | Locally | In AWS |
| --- | --- | --- | --- | --- |
| S3 bucket | `documents` | upload (write), processing (read) | LocalStack, created by `localstack/init/ready.d/init-aws.sh` with CORS | Create it (script below); block public access; CORS for the UI's origin |
| SQS queue | `document-uploaded` + `document-uploaded-dlq` | upload → processing | LocalStack init script | Create it (script below) |
| SQS queue | `document-ready` + `document-ready-dlq` | processing → embedding | LocalStack init script | Create it (script below) |
| SQS queue | `embedding-created` + `embedding-created-dlq` | embedding → processing | LocalStack init script | Create it (script below) |
| PostgreSQL 16 | database `document_processing` | processing | `document-processing-db`, port 5433 | Amazon RDS or Aurora PostgreSQL: an empty database and its owner. Flyway creates the tables |
| PostgreSQL 16 | database `embedding` | embedding | `embedding-db`, port 5434 | Same, as a second database |
| OpenSearch 2.x with k-NN | index `files` (upload metadata) and `document_embeddings_v1` with aliases `document_embeddings_read` / `_write` | upload, embedding | `opensearch`, port 9200 | Amazon OpenSearch Service. Both services create their index on startup if their user may |
| Ollama | models `nomic-embed-text` and `llama3.1` | embedding, query | `ollama` container; `ollama-pull` downloads the models | An Ollama server on an internal address with both models pulled |
| OpenSearch search pipeline | `groundly-hybrid-search` | embedding (hybrid search) | Created by the embedding service on startup | Created on startup if the service's user may run `PUT _search/pipeline/*` (OpenSearch 2.19+); otherwise create it once or set `SEARCH_HYBRID_TECHNIQUE=client` |
| Reranker (optional) | `BAAI/bge-reranker-base` on Text Embeddings Inference | query | `reranker` container, profile `reranker`, port 8090 | A Text Embeddings Inference server on an internal address; off unless `RERANKER_PROVIDER=tei` |
| AWS credentials | | upload, processing, embedding | `test` / `test`, set by compose | One IAM role per service (policies below) |
| PostgreSQL 16 | database `auth` | auth | `auth-db`, port 5435 | Same, as a third database |
| Token signing key | RSA 2048 private key | auth | Created on first start and kept in the `auth-keys` volume | Create it once (see the auth service README) and pass it from a secret store |
| Service secrets | `embedding-service`, `upload-service` | auth, embedding, upload | `local-…-secret`, set by compose | Random values from a secret store, the same on the auth service and the calling service |

Each service README has a **Required configuration** section that lists every environment
variable that service needs, marked required or optional, locally and in AWS.

### Create the AWS resources

For `dev`, `sit`, `uat` and `prod`, [infra/terraform](infra/terraform/README.md) builds everything
in one run: network, load balancer, bucket, queues, databases, search, secrets, containers and
alarms, with the AWS parts suited to each environment. The script below makes only the bucket
and queues by hand, for a quick test account.

Run once per environment with the AWS CLI signed in to the target account. It creates the
bucket and all three queues, each with its dead-letter queue, the same way the LocalStack init
script does:

```bash
#!/usr/bin/env bash
set -euo pipefail
REGION=${REGION:-us-east-1}
BUCKET=${BUCKET:-documents-dev}               # bucket names are global, so pick a unique one
UI_ORIGIN=${UI_ORIGIN:-https://groundly.example.com}
export AWS_REGION=$REGION

if [ "$REGION" = "us-east-1" ]; then
  aws s3api create-bucket --bucket "$BUCKET"
else
  aws s3api create-bucket --bucket "$BUCKET" --create-bucket-configuration LocationConstraint="$REGION"
fi
aws s3api put-public-access-block --bucket "$BUCKET" --public-access-block-configuration \
  BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true
aws s3api put-bucket-cors --bucket "$BUCKET" --cors-configuration "{\"CORSRules\":[{
  \"AllowedOrigins\":[\"$UI_ORIGIN\"],\"AllowedMethods\":[\"GET\",\"PUT\",\"POST\",\"HEAD\"],
  \"AllowedHeaders\":[\"*\"],\"ExposeHeaders\":[\"ETag\"],\"MaxAgeSeconds\":3000}]}"

create_queue_with_dlq() {
  dlq_url=$(aws sqs create-queue --queue-name "$1-dlq" --query QueueUrl --output text)
  dlq_arn=$(aws sqs get-queue-attributes --queue-url "$dlq_url" --attribute-names QueueArn \
    --query Attributes.QueueArn --output text)
  aws sqs create-queue --queue-name "$1" --query QueueUrl --output text --attributes "{
    \"VisibilityTimeout\":\"300\",
    \"RedrivePolicy\":\"{\\\"deadLetterTargetArn\\\":\\\"$dlq_arn\\\",\\\"maxReceiveCount\\\":\\\"5\\\"}\"}"
}
create_queue_with_dlq document-uploaded
create_queue_with_dlq document-ready
create_queue_with_dlq embedding-created
```

It prints the three queue URLs; pass them to the services as `DOCUMENT_UPLOADED_QUEUE_URL`,
`DOCUMENT_READY_QUEUE_URL` and `EMBEDDING_CREATED_QUEUE_URL`. To keep environments apart in one
account, add a suffix to the names (for example `document-ready-staging`).

Databases, as the PostgreSQL admin user:

```sql
CREATE USER document_processing WITH PASSWORD '<strong password>';
CREATE DATABASE document_processing OWNER document_processing;
CREATE USER embedding WITH PASSWORD '<strong password>';
CREATE DATABASE embedding OWNER embedding;
```

### IAM permissions per service

| Service | S3 (bucket objects) | SQS |
| --- | --- | --- |
| `groundly-upload-service` | `s3:PutObject`, `s3:GetObject`, `s3:AbortMultipartUpload`, `s3:ListMultipartUploadParts` | `sqs:SendMessage` on `document-uploaded` |
| `groundly-document-processing-service` | `s3:GetObject` | `sqs:ReceiveMessage`, `sqs:DeleteMessage`, `sqs:ChangeMessageVisibility` on `document-uploaded` and `embedding-created`; `sqs:SendMessage` on `document-ready`; `sqs:GetQueueAttributes` on the two queues it reads and their `-dlq` queues |
| `groundly-embedding-service` | none | `sqs:ReceiveMessage`, `sqs:DeleteMessage`, `sqs:ChangeMessageVisibility` on `document-ready`; `sqs:SendMessage` on `embedding-created`; `sqs:GetQueueAttributes` on `document-ready` and `document-ready-dlq` |
| `groundly-query-service` | none | none |

Each service README has the matching IAM policy as JSON.

## Clone

Clone the parent and all services in one command:

```bash
git clone --recurse-submodules https://github.com/surajpawar-dev/document-rag-platform.git
```

If the parent was cloned without submodules:

```bash
git submodule update --init --recursive
```

## Login

Every service needs a signed token from `groundly-auth-service`, except health checks and API docs.
The UI shows a sign-in page and adds the token to every call. Behind the scenes:

- The person signs in on the auth service and gets a 15-minute access token and a refresh
  token. The UI renews the access token by itself.
- Upload, processing, embedding and query check each token's signature against the auth
  service's public keys (`/.well-known/jwks.json`), its expiry, issuer and audience.
- The query service passes the person's token on to the embedding service's search.
- The embedding service reads chunks from the processing service with a token of its own
  (`embedding-service` client, client credentials grant). Queues carry no tokens.

Locally the first admin is `admin@groundly.local` / `admin12345` (change it in `.env`), and anyone
can create an account on the sign-in page. Set `SECURITY_JWT_ENABLED=false` in `.env` to run
the whole platform without login.

### Sign in with Google (optional)

The sign-in page also shows **Sign in with Google** once a Google OAuth client is configured.
The auth service checks Google's answer, links the Google account to the account with the same
verified email (or creates one), and gives out its own tokens, so the other services see no
difference.

1. In [Google Cloud Console](https://console.cloud.google.com/), set up the OAuth consent screen
   and create an **OAuth client ID** of type **Web application**. Step by step:
   [groundly-auth-service/README.md](groundly-auth-service/README.md#create-the-google-oauth-client).
2. Add `http://localhost:3000/auth-api/oauth2/google/callback` under **Authorized redirect
   URIs**.
3. Put the client ID and secret in `.env`:

   ```bash
   GOOGLE_CLIENT_ID=1234567890-abc.apps.googleusercontent.com
   GOOGLE_CLIENT_SECRET=GOCSPX-...
   ```

4. `docker compose up -d groundly-auth-service` and reload the sign-in page.

Leave both empty and the button stays hidden.

### Account emails and two-step sign-in

Every account can reset a forgotten password, confirm its email, turn on two-step sign-in with an
authenticator app, change its password, download everything Groundly keeps about it, and delete
itself. All of it is under **Settings → Account** in the UI.

- **Emails.** Password reset and email confirmation links are sent through any SMTP server. Set
  `MAIL_HOST`, `MAIL_PORT`, `MAIL_USERNAME`, `MAIL_PASSWORD` and `AUTH_MAIL_FROM` in `.env`. While
  `MAIL_HOST` is empty nothing is sent, and locally the whole email, link included, is printed in
  the `groundly-auth-service` log so you can still try the flows.
- **Two-step sign-in.** Secrets are stored encrypted with `AUTH_TWO_STEP_KEY`. Locally a built-in
  key is used; anywhere else make one with `openssl rand -base64 32` and keep it safe, because
  losing it turns two-step sign-in off for everyone. Each person also gets ten recovery codes.
- **Confirming email before sign-in.** Off by default. Set `AUTH_EMAIL_CHECK_REQUIRED=true` once
  email sending works.
- **Deleting an account.** The UI asks for the password (and a two-step code when it is on),
  deletes the account, then deletes the person's documents, collections, chats and answers in the
  other services. The only admin can't delete their account.

### Import from a web link or Google Drive

On the Documents page, **From a link** takes the address of a web page or a Google Drive file and
adds it like an upload. The upload service fetches it, works out the file type and title, and sends
it through the same pipeline.

- Google Drive files must be shared as "Anyone with the link". Google Docs arrive as Word files,
  Slides as PDF. Sheets are not supported yet.
- Only `http` and `https` links are fetched. Links that point at private, loopback or link-local
  addresses are refused, and every redirect is checked the same way.
- Files are capped at `UPLOAD_IMPORT_MAX_BYTES` (10 MB by default) and the small-file upload limit.
- `UPLOAD_IMPORT_ENABLED=false` turns the feature off. `UPLOAD_IMPORT_ALLOW_PRIVATE_HOSTS=true` is
  for local testing only.

```bash
curl -X POST localhost:8080/api/uploads/import \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"url": "https://example.com/handbook.html", "title": "Handbook"}'
```

### Personal API keys

Scripts and other apps can call the platform as a person with a personal API key. Make one under
Settings, API keys in the UI: give it a name and a lifetime (30 days, 90 days, a year or none). The
key starts with `gly_` and is shown once; only its hash is stored. Swap it for a short access token,
then call the other APIs with that token:

```bash
TOKEN=$(curl -s -X POST http://localhost:8084/api/v1/auth/api-keys/token \
  -H 'Content-Type: application/json' \
  -d '{"apiKey":"gly_..."}' | jq -r .accessToken)
curl -s http://localhost:8083/api/v1/usage -H "Authorization: Bearer $TOKEN"
```

Tokens made from a key never carry the admin role and cannot make or revoke keys. Revoking a key
stops it at once. `AUTH_API_KEYS_ENABLED`, `AUTH_API_KEYS_MAX_PER_USER` (default 10) and
`AUTH_API_KEYS_MAX_LIFETIME_DAYS` (default 365) control them.

### Browser extension

`groundly-extension` asks your documents about text selected on any web page, from the toolbar,
**Alt+G** or the right-click menu, and signs in with a personal API key. Load it unpacked from
`chrome://extensions` and add the `chrome-extension://<id>` address its settings page shows to
`CORS_ALLOWED_ORIGINS`. See [groundly-extension/README.md](groundly-extension/README.md).

### Slack app

The query service can answer from Slack: `/groundly <question>` in any channel the app is in, or
a message that mentions it, which is answered in the thread. Answers keep their citations, list
the passages with file and page, and show the grounding score. Requests are checked against
Slack's signature, so nothing else can call it. It answers as one Groundly account, through that
account's personal API key, and sees only that account's documents. See the
[query service README](groundly-query-service/README.md#slack-app) for every setting.

To set it up:

1. Give the query service a public `https` address, such as `https://groundly.example.com`, with
   `/query-api/` going to it as the UI's nginx does. Slack can't reach `localhost`.
2. Sign in to Groundly as the account the app should answer from, and make a personal API key in
   Settings.
3. At [api.slack.com/apps](https://api.slack.com/apps), create an app from scratch in your
   workspace.
4. Under **OAuth & Permissions**, add the bot scopes `commands`, `chat:write` and
   `app_mentions:read`.
5. Under **Slash Commands**, create `/groundly` with the request URL
   `https://<your host>/query-api/api/v1/slack/commands`.
6. Set these in `.env` and restart the query service:
   `SLACK_ENABLED=true`, `SLACK_SIGNING_SECRET` from **Basic Information**,
   `SLACK_GROUNDLY_API_KEY` from step 2, and `SLACK_APP_URL` if you want an "Open Groundly" link.
7. Under **Event Subscriptions**, turn events on with the request URL
   `https://<your host>/query-api/api/v1/slack/events`. Slack checks it straight away, so the
   service must be running with the signing secret. Subscribe to the bot event `app_mention`.
8. **Install to Workspace**, then set `SLACK_BOT_TOKEN` to the **Bot User OAuth Token**
   (`xoxb-...`) and restart the query service again.
9. Invite the app to a channel with `/invite @<app name>`, then try `/groundly How many leave days
   do I get?`.

### Speaking a question

The microphone by the question box turns speech into text. Hold it and talk, then let go; or tap
it, talk, and tap the tick. The words appear in the box as they are heard and stay there to be
checked or changed before sending. Slide left while holding, press Esc or tap the cross to cancel;
cancelling puts back whatever was typed before. A recording stops by itself after two minutes.

By default the browser's own speech recognition does the work, in the language the browser is set
to. For browsers without it (Firefox, for example) or for better results in Hindi and other
languages, turn on speech to text in the query service. It sends the recording to any server with
an OpenAI-compatible `/v1/audio/transcriptions` endpoint, such as faster-whisper-server (speaches),
whisper.cpp's server or LocalAI:

```bash
TRANSCRIPTION_ENABLED=true
TRANSCRIPTION_BASE_URL=http://localhost:8000
TRANSCRIPTION_MODEL=Systran/faster-whisper-small
```

Settings, Voice in the UI picks where speech is turned into text: automatic (the browser when it
can, otherwise the server), always in the browser, or always on the server. The microphone is
hidden when neither can do it. `TRANSCRIPTION_API_KEY`, `TRANSCRIPTION_MAX_AUDIO_SIZE` (default
10MB) and `TRANSCRIPTION_MAX_SECONDS` (default 120) are optional.

### Sharing a chat

The Share button at the top of a chat makes a read-only link to it. Visitors see the questions,
the answers and the quoted passages with their file names; the files themselves, the owner's name
and email stay private. Pick who can open it: anyone with the link, or signed-in people only. The
link shows the chat as it was when shared; newer messages stay private until "Update link" is
pressed. A visitor who is signed in can press "Continue this chat" to get their own copy and keep
asking. Settings, Shared links lists every link with a way to copy, open or stop sharing it.

### Grounding score

Every answer from the documents shows how well they back it, under the answer: "Backed by your
documents", "Partly backed" or "Weakly backed", with a 0 to 100 meter and how many sentences were
found in the sources. A tap on "What isn't backed" lists the sentences the sources don't support,
and a weak answer carries a plain warning to treat it as a guess. When nothing in the documents is
about the question, Groundly says "I couldn't find this in your documents" instead of making up an
answer, and that reply is not reused, so the next upload can answer it. The score is kept with
saved chats and share links and goes into the Markdown and PDF exports. How it is worked out is in
the query service README.

### Check claims

The **Check claims** page takes a pasted paragraph, report or email and checks every sentence
against your documents (all of them, picked ones, or a collection). The text comes back marked:
green for supported, red for contradicted, a dashed line for not found. Each result shows why
("The document says 3, not 5."), the closest sentence from the document, and a link that opens the
passage. The counts at the top filter the list, and **Copy report** puts a plain-text summary on
the clipboard to paste into an email or a review.

### Conflicts

The **Conflicts** page compares your documents with each other and lists the places where two of
them say different things, such as an old policy allowing three remote days and a new one allowing
five. Each conflict shows both sentences side by side, older on the left and newer on the right,
with the differing numbers highlighted, the upload dates, and links that open each passage. It
checks all your documents when it opens; pick documents or a collection to narrow it. **Copy
list** puts the conflicts on the clipboard as plain text. Versions of the same document are not
compared, since a new version is meant to change things.

### What changed

When you upload a new version of a document, its details on the **Documents** page show a line such
as "What changed in v2: 1 sentence changed, 1 added and 1 removed." **See changes** opens a page
that lists each change: changed sentences side by side with the differing words highlighted and
the reason ("Was 3, now 5."), added sentences, and removed ones struck through, each with a link
that opens the passage in its version. Above the changes, **Answers this affects** lists your chat
answers and saved answers that used a part that changed, with the sentence each one relied on and
a link back to the chat, so you know which questions to ask again. **Forget saved answers** drops
the saved answers built from the old version, so the next ask is answered from the new one.

### Watched questions

**Watched** keeps an eye on questions for you. Type a question there, or press the eye button
under any answer in a chat. Groundly answers it once, then asks it again every few minutes while
the app is open and shortly after an upload. When a new upload changes the answer, the menu shows a
count next to **Watched**, and the question shows first with the answer before and the answer now
side by side, the new sources named, and each citation opening its passage. **Mark as seen** clears
the count; **Stop watching** removes the question. **Check now** asks every watched question again.

### The Groundly mark

The mark is a source dot held in citation brackets, because every answer points back to where it
came from. While a question runs, the brackets open and the dot becomes three typing dots, then it
settles back to the still mark as the answer starts streaming. The name is drawn with the o as the same cite dot.
Light and dark versions of the mark, the name and the full logo are in `docs/brand/`, and the app icons and favicon are in `groundly-ui/public/`.

## How a document flows

```text
groundly-ui ──► groundly-upload-service ──► S3 (file)
                 │
                 └─ SQS document-uploaded ──► groundly-document-processing-service
                                                   │  (text + chunks in Postgres)
                                                   └─ SQS document-ready ──► groundly-embedding-service
                                                                                │  (Ollama embeddings → OpenSearch kNN index)
groundly-document-processing-service ◄── SQS embedding-created ─────────────────────┘  (status READY → INDEXED)

groundly-ui ──► groundly-query-service ──► groundly-embedding-service /search ──► (optional reranker) ──► Ollama chat (streamed answer)
                                   (keyword + vector, merged by rank)
```

Questions use hybrid search by default: a keyword (BM25) search and a vector search run
together and their results are merged with reciprocal rank fusion, so exact terms such as an
invoice number or a clause id are found even when the embedding misses them. An optional
cross-encoder reranker then reorders the chunks before they go into the prompt. See the
embedding and query service READMEs for the details.

The upload `fileId` is the document id in every service, so the UI can use one id to view,
reprocess, or scope a question to a document.

Every queue has a dead-letter queue (`<name>-dlq`). A message that fails is left on the queue and
retried after its visibility timeout; after 5 failed receives it moves to the DLQ. Malformed
messages are deleted straight away so they don't block the queue.

## Run the whole platform

From this folder (a short version of every step is in [LOCAL_SETUP.txt](LOCAL_SETUP.txt)):

```bash
scripts/setup-local.sh    # optional: asks for the values only you can fill in, saves them in .env
docker compose up -d --build
docker compose ps         # every service should become "healthy"
```

The first start pulls the Ollama models (`nomic-embed-text` for embeddings and `llama3.1` for
answers, about 5 GB), so it takes a while. Services start in order and wait for their
dependencies' health checks. Then open the UI at http://localhost:3000.

Stop with `docker compose down`. Add `-v` to also delete the documents, databases and models.

This compose file is for local development. It uses:

- LocalStack for S3 and SQS. `localstack/init/ready.d/init-aws.sh` creates the `documents`
  bucket (with CORS for browser uploads) and the four queues with their dead-letter queues.
- Two PostgreSQL containers, for document processing and for embedding state.
- OpenSearch (single node, security plugin off) for upload metadata and embedding vectors.
- Ollama for embeddings and answers, plus a one-off container that pulls the models.
- The auth service with its own PostgreSQL. Its signing key is created on first start and
  kept in the `auth-keys` volume.

Do not use it unchanged for production.

### Ports

| URL | What |
| --- | --- |
| http://localhost:3000 | UI. nginx forwards `/auth-api`, `/upload-api`, `/documents-api`, `/embedding-api` and `/query-api` to the services |
| http://localhost:8080 | Upload service |
| http://localhost:8081 | Document processing service |
| http://localhost:8082 | Embedding service |
| http://localhost:8083 | Query service |
| http://localhost:8084 | Auth service |
| http://localhost:9200 | OpenSearch |
| http://localhost:4566 | LocalStack (S3 and SQS) |
| http://localhost:11434 | Ollama |
| http://localhost:8090 | Reranker, only with `--profile reranker` |
| `localhost:6379` | Redis question cache, only with `--profile cache` |
| `localhost:3310` | ClamAV virus scanner, only with `--profile scan` |
| http://localhost:16686 | Jaeger traces, only with `--profile observability` |
| http://localhost:9090 | Prometheus, only with `--profile observability` |
| http://localhost:3001 | Grafana (`admin` / `admin` unless `GRAFANA_ADMIN_PASSWORD` is set), only with `--profile observability` |
| `localhost:5433`, `localhost:5434`, `localhost:5435`, `localhost:5436` | PostgreSQL for processing, embeddings, auth and query |

### Settings

Copy `.env.example` to `.env` next to `docker-compose.yml`; Docker Compose reads it by itself.
`.env` is git-ignored.

### Filling in your own values

`scripts/setup-local.sh` goes through everything that is still pending on your side and saves the
answers in `.env`, the one place every local value lives:

| Group | What it asks for | Needed? |
| --- | --- | --- |
| `accounts` | A new admin password and new service secrets (it can make random ones) | Yes, before real use |
| `two-step` | The two-step sign-in key (it makes one) | Yes, before real use |
| `mail` | SMTP server, user, password and sender for reset and confirmation emails | Optional |
| `google` | Google OAuth client ID and secret | Optional |
| `slack` | Slack signing secret, bot token and the API key the app answers with | Optional |
| `alerts` | A Slack incoming webhook for alerts (written to a git-ignored Alertmanager file) | Optional |
| `grafana` | A Grafana admin password (it can make one) | Optional |
| `transcription` | The address of a transcription server | Optional |

Each step says what the value is and where to get it, and Enter skips it. Answers already in
`.env` are kept, so run it again whenever you like. `scripts/setup-local.sh --check` only lists
what is still pending, and `--group mail` goes through one group again. It writes `.env` with
owner-only permissions and stops if `.env` is not git-ignored. AWS keys are not needed locally,
because the services use LocalStack. Values for sit, uat and prod live in AWS Secrets Manager, not
in a file.

| Variable | Default | What it changes |
| --- | --- | --- |
| `OLLAMA_EMBEDDING_MODEL` | `nomic-embed-text` | Embedding model. The index is 768 dimensions, so a model with another size also needs a new index |
| `LLM_MODEL` | `llama3.1` | Model the query service answers with. A smaller one such as `llama3.2` is faster on a laptop |
| `SEARCH_MODE` | `hybrid` | `hybrid` (keyword + vector) or `vector` (vector only) |
| `SEARCH_HYBRID_TECHNIQUE` | `rrf` | How the embedding service merges the two searches: `rrf`, `normalization` or `client` |
| `RERANKER_PROVIDER` | `none` | `tei` to reorder chunks with the `reranker` container. Start it with `docker compose --profile reranker up -d` |
| `RERANKER_MODEL` | `BAAI/bge-reranker-base` | Model the reranker container serves |
| `TRANSCRIPTION_ENABLED` / `TRANSCRIPTION_BASE_URL` | `false` / `http://host.docker.internal:8000` | Speech to text on the server for spoken questions, with any OpenAI-compatible transcription server. Off uses the browser's own recognition |
| `VIRUS_SCAN_ENABLED` | `false` | Scan every uploaded file with the `clamav` container. Start it with `docker compose --profile scan up -d`; the first start downloads the signatures |
| `SECURITY_JWT_ENABLED` | `true` | Login on every service and the sign-in page in the UI. `false` turns both off |
| `AUTH_ADMIN_EMAIL` / `AUTH_ADMIN_PASSWORD` | `admin@groundly.local` / `admin12345` | First admin account, created on the first start only |
| `AUTH_REGISTRATION_ENABLED` | `true` | Lets people create accounts on the sign-in page |
| `AUTH_EMBEDDING_CLIENT_SECRET` / `AUTH_UPLOAD_CLIENT_SECRET` | `local-embedding-secret` / `local-upload-secret` | Secrets the embedding and upload services use to get their own tokens |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | empty (off) | Google OAuth client. Both set shows "Sign in with Google" |
| `GOOGLE_REDIRECT_URI` / `AUTH_UI_BASE_URL` | `http://localhost:3000/auth-api/oauth2/google/callback` / `http://localhost:3000` | Where Google sends the browser back, and the UI's address. Change both when the UI runs on another address |
| `MAIL_HOST` / `MAIL_PORT` / `MAIL_USERNAME` / `MAIL_PASSWORD` | empty / `587` / empty / empty | SMTP server for password reset and email confirmation. Empty prints the emails in the auth log instead |
| `AUTH_MAIL_FROM` | `Groundly <no-reply@groundly.local>` | Sender of account emails |
| `AUTH_TWO_STEP_KEY` | a local-only key | Encrypts two-step sign-in secrets. Set your own outside your machine |
| `AUTH_EMAIL_CHECK_REQUIRED` | `false` | People must confirm their email before they can sign in |

Every other setting is in the service READMEs.

### Queues

| Queue | From | To | Meaning |
| --- | --- | --- | --- |
| `document-uploaded` | upload | processing | A file is in S3 |
| `document-ready` | processing | embedding | The document is chunked |
| `embedding-created` | embedding | processing | The chunks are embedded, so the document becomes `INDEXED` (or `FAILED` when embedding gave up) |

A message that fails stays on its queue and is tried again. The embedding service retries a failed
job after 10s, 20s, 40s and 80s instead of the 300-second visibility timeout; the other queues
retry after their visibility timeout. After 5 failed tries a message moves to `<queue>-dlq`. When
embedding gives up, it sends a `FAILED` event on `embedding-created` and the document shows as
`FAILED` with the reason, so you can reprocess it from the UI.

### Check it works

1. Sign in at http://localhost:3000, or get a token with curl (bash; on Windows use Git Bash or
   WSL). Skip this when login is off, and leave out the `Authorization` headers below:

   ```bash
   TOKEN=$(curl -s -X POST localhost:8084/api/v1/auth/login -H 'Content-Type: application/json' \
     -d '{"email":"admin@groundly.local","password":"admin12345"}' | jq -r .accessToken)
   ```

2. Upload a document in the UI, or with curl:

   ```bash
   FILE=test.pdf
   curl -s -X POST localhost:8080/api/uploads/initiate -H "Authorization: Bearer $TOKEN" \
     -H 'Content-Type: application/json' \
     -d "{\"bookId\":\"book-1\",\"title\":\"Test\",\"fileName\":\"$FILE\",\"contentType\":\"application/pdf\",
          \"size\":$(wc -c < $FILE),\"uploadedBy\":\"me\",\"idempotencyKey\":\"try-$(date +%s)\"}"
   curl -s -X POST localhost:8080/api/uploads/<fileId>/content -H "Authorization: Bearer $TOKEN" \
     -F "file=@$FILE;type=application/pdf"
   ```

3. Watch the document move to `READY` and then `INDEXED` (a few seconds for a small PDF, longer
   on the first run while Ollama loads the model):

   ```bash
   curl -s localhost:8081/documents/<fileId>/status -H "Authorization: Bearer $TOKEN"
   ```

4. Ask a question:

   ```bash
   curl -N -X POST localhost:8083/api/v1/query/stream -H "Authorization: Bearer $TOKEN" \
     -H 'Content-Type: application/json' \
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
| A document stays `READY` | The embedding step is still retrying (about 3 minutes in total). `docker compose logs groundly-embedding-service` shows each attempt |
| A document is `FAILED` with `Embedding failed: …` | Embedding gave up after 5 tries, usually because Ollama or OpenSearch was down. Fix that, then reprocess the document in the UI |
| A document is `FAILED` | `curl localhost:8081/documents/<fileId>/status` shows the reason |
| The answer is slow | The first question loads the model. Try a smaller `LLM_MODEL` |
| The query service logs `Reranker failed, keeping the search order` | The `reranker` container is not up (start it with `--profile reranker`) or is still downloading its model. Answers still work |
| Empty service folders after cloning | Run `git submodule update --init --recursive` |
| `401` from a service | The token is missing or expired (15 minutes). Sign in again, or get a new token with curl |
| The sign-in page says the password is wrong for the admin | The admin is created only on the first start. If you changed `AUTH_ADMIN_PASSWORD` later, use the old one, or delete the auth data with `docker compose down -v` |
| A document stays `READY` and the embedding log shows `401` | The embedding service has no token for the processing service. `AUTH_EMBEDDING_CLIENT_SECRET` must be the same for both, which compose does by default |
| Google shows `redirect_uri_mismatch` | `GOOGLE_REDIRECT_URI` is not listed exactly under the OAuth client's authorized redirect URIs. Copy it from the error page into Cloud Console |
| No Google button on the sign-in page | `GOOGLE_CLIENT_ID` or `GOOGLE_CLIENT_SECRET` is empty, or `groundly-auth-service` was not restarted after changing `.env` |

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
cd groundly-embedding-service
docker compose up -d                                          # only this service's infrastructure
./mvnw spring-boot:run -Dspring-boot.run.profiles=local       # the service from source
# or: docker compose --profile app up -d --build              # the service in a container too
docker compose down -v                                        # stop and delete the data
```

The services talk to each other only through the queues and two HTTP calls (embedding reads
chunks from processing; query calls embedding's search), so you can run any one of them, or a
few, from your IDE while the rest run in Docker.

## The UI

`groundly-ui` is a React and TypeScript app built with Vite. In the platform it runs in Docker behind
nginx on port 3000. To work on it with hot reload:

```bash
cd groundly-ui
npm ci
npm run dev        # http://localhost:3000
```

The dev server forwards `/upload-api`, `/documents-api`, `/embedding-api`, `/query-api` and
`/auth-api` to `localhost:8080` through `8084`, so start the services first (the whole platform,
or only the ones you need). The UI asks the auth service whether sign-in is needed; when the auth
service is not running, it opens without a sign-in page, so run the other services with login off
too. `npm run build` type-checks and builds the production files into `dist/`. `npm test` runs the
unit tests with Vitest in a browser-like page; each test sits next to the file it checks, as
`*.test.ts` or `*.test.tsx`.

A chat can be saved with the buttons above it: **Download as Markdown** writes a `.md` file, and
**Save as PDF** opens the print dialog with a clean page of the chat. Both keep every question and
answer, and each answer's numbered sources with the file, the page and a short passage.

### Known limits

- Files over 100 MB use multipart upload, which the UI does not support yet.
- Tokens are kept in the browser's local storage. Signing out ends the refresh token on the
  auth service as well.
- Answers come from a local Ollama model. Moving to a hosted model such as one on Amazon Bedrock
  is a change to `groundly-query-service`'s LLM client and is not part of this setup.

## Answer quality

`eval/` holds 28 questions with known answers over six test documents, and a script that asks
them through the query service and reports answer accuracy, retrieval hit rate, how often it
says "not enough information" when it should, and latency:

```bash
python3 eval/run_eval.py --upload     # first run: upload the test PDFs, then score
python3 eval/run_eval.py              # later runs
```

It needs only Python 3.10+. Run it before and after changing chunking, search, the prompt or the
model. See [eval/README.md](eval/README.md).

The **Answer quality** workflow runs it on every pull request and push to `main`, and fails the
build when search finds the right passage less often, or ranks it lower, than the scores saved
in `eval/baseline.json` allow.

## Traces, metrics and dashboards

Every service records traces with Micrometer Tracing and sends them over OTLP. Every service also
publishes Prometheus metrics at `/actuator/prometheus`. Start the tools with:

```bash
TRACING_EXPORT_ENABLED=true docker compose --profile observability up -d
```

- **Jaeger** at http://localhost:16686 shows one trace per request. A question is one trace
  through the query and embedding services and the model call. Each queue message also gets its
  own trace, named `groundly.sqs.message` and tagged with the queue. In the embedding service it also
  carries `document.id`, so you can search Jaeger by document.
- **Prometheus** at http://localhost:9090 scrapes all five services every 15 seconds
  (`observability/prometheus/prometheus.yml`).
- **Grafana** at http://localhost:3001 opens with the **Groundly** dashboard
  (`observability/grafana/dashboards/groundly.json`). It shows:
  - requests, latency and errors for each service
  - queue messages, the outbox, chunks embedded and model and search times
  - the question cache, circuit breakers, heap and threads

### Alerts

Prometheus checks the rules in `observability/prometheus/alerts.yml` and sends firing alerts to
**Alertmanager** at http://localhost:9093. To get them in Slack, run `scripts/setup-local.sh --group
alerts`:

| Alert | Fires when |
| --- | --- |
| `ServiceDown` | A service has not answered for 2 minutes |
| `HighServerErrorRate` | Over 5% of a service's requests return a 5xx for 10 minutes |
| `QueueBackingUp` | A queue has had over 100 waiting messages for 15 minutes |
| `DeadLetters` | Any message is in a dead-letter queue |
| `QueueSizeUnknown` | A service cannot read a queue's size for 15 minutes |
| `OutboxStuck` | A service has over 50 events it cannot send to SQS for 10 minutes |
| `EmbeddingJobsFailing` | More than 5 embedding jobs fail in 15 minutes |
| `BackupTooOld` | The last good backup is over 26 hours old |
| `BackupFailed` | The last backup failed |

The processing and embedding services publish each queue's size, and its `-dlq` dead-letter
queue's, as `groundly_sqs_queue_messages` every minute (`SQS_DEAD_LETTER_SUFFIX` changes the
suffix; blank turns it off). In AWS they need `sqs:GetQueueAttributes` on those queues. The backup
service reports each run to the **Pushgateway** at http://localhost:9091.

Out of the box, alerts only show in Alertmanager and Grafana. To get them in Slack or by email,
fill in a receiver in `observability/alertmanager/alertmanager.yml`. CI tests the rules with
`observability/prometheus/alerts-test.yml`.

Health checks, metric scrapes, login checks and the queue pollers' timers are left out of traces,
so a trace only shows real work. Each log line carries `[traceId-spanId]`, so you can go from a
log line to its trace.

| Variable | Default | What it changes |
| --- | --- | --- |
| `TRACING_EXPORT_ENABLED` | `false` | Send spans to the collector. Leave it off when no collector is running |
| `OTLP_TRACING_ENDPOINT` | `http://localhost:4318/v1/traces` (`http://jaeger:4318/v1/traces` in compose) | Where spans are sent |
| `TRACING_SAMPLING_PROBABILITY` | `1.0` | Share of requests that are traced. Lower it, for example to `0.1`, under real load |

In the shared environments, point `OTLP_TRACING_ENDPOINT` at your collector, such as an
OpenTelemetry Collector, Tempo or AWS X-Ray through ADOT, and set it in the service's settings
file in S3.

## Higher Environments

There are four shared environments, each with a branch of the same name in every repo: `dev`,
`sit`, `uat` and `prod`. Run a service with its environment's name:

```text
SPRING_PROFILES_ACTIVE=uat
```

Each environment starts from the service's `cloud` profile and then reads its own settings file
from S3, for example `s3://groundly-config/uat/groundly-query-service.yml`. The placeholder files,
the upload script and the bucket layout are in [config/s3](config/s3/README.md). The `local`
profile, the default, reads nothing from S3.

[infra/terraform](infra/terraform/README.md) builds each environment on AWS and sets all of the
values below for you. To run somewhere else, provide them through environment variables, secrets,
or your deployment platform:

- Real PostgreSQL databases for `groundly-document-processing-service` and `groundly-embedding-service`.
- Real S3 bucket for uploaded PDFs.
- Real SQS queues for `document-uploaded`, `document-ready` and `embedding-created` events, each with a dead-letter queue.
- Real OpenSearch endpoint for metadata and vector indexes.
- Real Ollama or embedding model endpoint reachable by `groundly-embedding-service`.
- Real LLM endpoint reachable by `groundly-query-service`.
- Optionally, a reranker (Text Embeddings Inference) reachable by `groundly-query-service`.
- `groundly-auth-service` with its own PostgreSQL database, a signing key from a secret store and
  `AUTH_ISSUER` set to its public address. Set `SECURITY_JWT_ISSUER_URI` on every other service to
  that same address, and `SECURITY_JWT_JWK_SET_URI` if the services reach it on another one.
- Random secrets for the `embedding-service` and `upload-service` clients, set on both sides.
- AWS credentials through IAM role, task role, instance profile, or the standard AWS SDK credential chain.

LocalStack endpoints such as `AWS_S3_ENDPOINT=http://localstack:4566` and `AWS_SQS_ENDPOINT=http://localstack:4566` are local-only. In production, leave AWS endpoint override variables empty or unset so the AWS SDK uses real AWS service endpoints automatically.

Each service README contains the detailed infrastructure checklist and required environment variables for that service.

## Database changes

Every table is created by hand-written SQL, never by Hibernate. Each service keeps its files in
`src/main/resources/db/migration`, and Flyway runs the new ones when the service starts.
Hibernate only checks that the entities match the tables (`ddl-auto: validate`), and a service
refuses to start if anything sets it to `update`, `create` or `create-drop`.

Each environment's database has a `flyway_schema_history` table listing the files already run
there. So a change moves with the code: merge to `dev`, deploy, and `dev` runs the new file; merge
on to `sit`, `uat` and `prod`, and each runs it the first time that environment starts the new
build. Nothing is copied between databases.

The rules:

1. Name a new file one number above the last: `V8__add_answer_notes.sql`. Numbers are never reused.
2. Never change or delete a file once it is on `main`. Flyway refuses to start when an applied
   file's checksum changes, and CI fails when a pull request touches one.
3. A file runs in one transaction. If it fails, Postgres rolls it back, Flyway records nothing and
   the service doesn't start, so the old build keeps running. Fix it with a new file, not by
   editing the old one. Don't mix statements that can't run in a transaction, like
   `CREATE INDEX CONCURRENTLY`, with other statements in one file.
4. Add before you remove. Add the new column or table and ship code that writes to both; stop
   reading the old one in a later release; drop it in a third. A new `NOT NULL` column needs a
   default, or existing rows break the file.
5. Add test rows for a new table in `src/test/resources/db/testdata/V<n>.sql`. `MigrationUpgradeIT`
   runs every file in order over rows left by the ones before, so a change that breaks existing
   data fails in CI rather than in `prod`.
6. Take a backup before a `prod` deploy that carries a new file (see [Backups](#backups)).

## Backups

The `backup` service dumps the four Postgres databases with `pg_dump` and snapshots OpenSearch,
every day at `BACKUP_AT` (UTC, default `02:15`). Each backup is a folder named by its UTC time in
`./backups` (`BACKUP_HOST_DIR`), with a `SHA256SUMS` file. Backups older than `BACKUP_KEEP_DAYS`
(default 14) are deleted. Set `BACKUP_S3_BUCKET` to copy each one to S3 as well.

```bash
docker compose --profile backup up -d backup          # daily backups
docker compose --profile backup run --rm backup now   # one backup now; prints its name
```

To restore, stop the services, then restore everything or only some databases. The restore checks
the checksums first and asks for `--yes` because it replaces the current data:

```bash
docker compose stop groundly-upload-service groundly-document-processing-service \
  groundly-embedding-service groundly-query-service groundly-auth-service
docker compose --profile backup run --rm backup restore 20270102T021500Z --yes
docker compose --profile backup run --rm backup restore 20270102T021500Z query auth --yes
docker compose start groundly-upload-service groundly-document-processing-service \
  groundly-embedding-service groundly-query-service groundly-auth-service
```

OpenSearch is restored only with a full restore, since it holds every service's chunks. OpenSearch's
own indices (names starting with a dot, and the `top_queries-*` query log) are left out.

`./scripts/backup-restore-drill.sh` proves a backup works: it counts every table and index, takes a
backup, drops a table in each database and every index, restores, and fails unless every count
is back. CI runs it on every push.

## Working on a service

Each service is its own repository, so work on a branch inside the service folder and open a
pull request in that service's repository:

```bash
cd groundly-upload-service
git switch -c feature/my-change
# ... change, then check it
./mvnw verify
git commit -am "Describe the change"
git push -u origin feature/my-change
```

After the service pull request is merged, point the parent at the new commit:

```bash
cd groundly-upload-service && git switch main && git pull && cd ..
git switch -c update-upload-service
git add groundly-upload-service
git commit -m "Update groundly-upload-service"
git push -u origin update-upload-service
```

and open a pull request in this repository.

## CI

Each repository runs its own checks on GitHub Actions for every pull request and every push to
`main`, `dev`, `sit`, `uat` and `prod`:

| Repository | What runs |
| --- | --- |
| Each service | A check that no migration already on `main` was changed, then `./mvnw verify`: formatting check, unit tests, Testcontainers integration tests and the JaCoCo coverage gate (80% of lines, 65% of branches). Then the coverage report is uploaded and the Docker image is built, and on env branches published with a build number (see [Images for each env](#images-for-each-env)) |
| Each service, separate job | OWASP dependency scan. It fails on a known vulnerability scored 7 or higher, and also runs every Monday |
| Each service, optional | Sonar analysis, when the repository has a `SONAR_TOKEN` secret and a `SONAR_HOST_URL` variable |
| This one | UI lint, unit tests, type check and build, the browser extension's tests, the UI image (published on env branches), `docker compose config`, a check that every submodule is checked out, and the backup and restore drill |
| This one, separate workflow | Answer quality: starts the platform, asks the questions in `eval/` and fails when retrieval drops below `eval/baseline.json`. Runs on pull requests and pushes to `main` (see [Answer quality](#answer-quality)) |

Repository settings that the services' CI reads, all optional:

| Name | Kind | Used for |
| --- | --- | --- |
| `NVD_API_KEY` | secret | Faster download of the vulnerability data ([request a key](https://nvd.nist.gov/developers/request-an-api-key)) |
| `SONAR_TOKEN` | secret | Sonar analysis |
| `SONAR_HOST_URL` | variable | Your SonarQube or SonarCloud address |

This repository reads one more secret, `SUBMODULES_TOKEN`: a fine-grained token with read access
to the contents of the private `auth-service` repository. Without it, CI skips that submodule with
a warning and checks the rest.

A finding that was checked and does not apply goes in the service's
`dependency-check-suppressions.xml`, with a note and a review date.

### Images for each env

On every push to `main`, `dev`, `sit`, `uat` or `prod`, CI publishes each image to GitHub's
container registry once its checks pass. No extra secret is needed; the workflow's own token is
used.

| Image | Built by |
| --- | --- |
| `ghcr.io/surajpawar-dev/groundly-upload-service` | upload-service |
| `ghcr.io/surajpawar-dev/groundly-document-processing-service` | document-processing-service |
| `ghcr.io/surajpawar-dev/groundly-embedding-service` | embedding-service |
| `ghcr.io/surajpawar-dev/groundly-query-service` | query-service |
| `ghcr.io/surajpawar-dev/groundly-auth-service` | auth-service |
| `ghcr.io/surajpawar-dev/groundly-ui` | this repository, after the UI checks |
| `ghcr.io/surajpawar-dev/groundly-backup` | this repository, after the restore drill passes |

Each image gets three tags:

- `<branch>-<run number>`, such as `sit-57`. It is never reused, so it names one exact build. Deploy
  this one, and roll back by deploying the previous number. The run's summary page shows it.
- `sha-<commit>`, such as `sha-3e78532`, to find the build of a commit.
- `<branch>`, such as `uat`, which always points at the newest build for that branch.

The images are private at first. To pull them from a server, sign in with a token that can read
packages: `echo "$TOKEN" | docker login ghcr.io -u <user> --password-stdin`. To let other people or
servers pull without signing in, change the package to public on GitHub under **Packages**.

## Naming Convention

Use `groundly-<capability>-service` for backend services added to this platform.

Examples:

- `groundly-auth-service`
- `groundly-query-service`
- `groundly-chat-service`
- `groundly-api-gateway`
- `groundly-observability-service`
