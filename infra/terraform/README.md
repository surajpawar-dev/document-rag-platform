# Groundly on AWS

One Terraform setup builds a whole environment: network, load balancer, storage, queues,
databases, search, secrets, containers and alarms. The code is the same for `dev`, `sit`, `uat`
and `prod`; only the values in `envs/<env>.tfvars` change. Each environment keeps its own state
file, so a change to `dev` can never touch `prod`.

```text
infra/terraform/
  bootstrap/            state bucket, made once per AWS account
  envs/<env>.tfvars     the values you edit for each environment
  envs/<env>.backend.hcl where that environment's state lives
  modules/              network, edge, storage, secrets, data, services, observability
  tests/                a dry run of every environment with no AWS account
  tf.sh                 one command per environment
```

## What gets built

| Part | What it is |
| --- | --- |
| Network | A VPC over 2 or 3 zones. Public subnets hold only the load balancer and NAT; every container, database and search node sits in private subnets. S3 traffic goes through a free gateway endpoint instead of NAT. |
| Edge | An Application Load Balancer, an ACM certificate and HTTPS when you give a domain, and a WAF with AWS managed rules plus a per-IP rate limit. |
| Storage | The documents bucket (encrypted, private, versioned where set, CORS for your address), the settings bucket with `config/s3/<env>/*.yml` uploaded to it, and the four queues, each with a dead-letter queue. |
| Secrets | Every password and key in Secrets Manager under `groundly/<env>/`. Passwords are generated; the values only you can give start as `REPLACE_ME`. |
| Data | PostgreSQL on RDS with one database per service, OpenSearch in the VPC, and Redis where it is turned on. |
| Services | An ECS Fargate cluster running the six services, the model server and the virus scanner. Services find each other by name through Service Connect, so the UI's nginx works unchanged. Each service has its own IAM role with only the S3 and SQS access it needs. |
| Alarms | CloudWatch alarms for server errors, slow answers, unhealthy UI, CPU and memory, stuck queues, dead letters, database and search health, sent to an SNS topic and, if set, your email. |

## Which AWS parts suit each environment

| | dev | sit | uat | prod |
| --- | --- | --- | --- | --- |
| Zones and NAT | 2 zones, 1 NAT | 2 zones, 1 NAT | 2 zones, 1 NAT | 3 zones, NAT per zone |
| Containers | Fargate Spot | Fargate Spot | Fargate | Fargate, 2 or more of each, scaling on CPU |
| PostgreSQL | db.t4g.micro, 1 day of backups | db.t4g.small | db.t4g.medium, deletion protection | db.m7g.large Multi-AZ, 14 days of backups, Performance Insights |
| OpenSearch | 1 t3.small | 1 t3.medium | 2 m7g.large over 2 zones | 3 r7g.large over 3 zones, 3 dedicated masters |
| Redis | off | off | 1 t4g.small | t4g.medium with a replica |
| Firewall | off | off | on | on |
| Virus scan | off | on | on | on |
| Logs kept | 7 days | 14 days | 30 days | 90 days |
| Tear down | allowed | allowed | blocked | blocked |

Why these choices:

- **ECS Fargate, not EKS.** Six services do not need a Kubernetes control plane to pay for and
  upgrade. Fargate gives per-service scaling, rolling deploys with automatic rollback, and no
  servers to patch.
- **Spot in dev and sit.** Spot tasks cost far less and can be stopped by AWS at short notice,
  which is fine where nobody depends on them. uat and prod run on regular capacity.
- **One RDS instance with four databases.** The services keep separate databases and users, so
  they stay independent, while one instance keeps cost and upkeep low. Split a service onto its
  own instance later only if its load calls for it.
- **Multi-AZ only in prod.** A standby doubles the database cost; uat proves the release, prod
  needs to survive a zone going down.
- **Managed OpenSearch.** Vector search and keyword search on the same engine the services already
  use locally. Dedicated masters in prod keep the cluster steady while data nodes are busy.
- **Redis from uat.** The cache and rate limits work without it, so dev and sit skip it.
- **NAT per zone in prod.** One NAT is a single point of failure; dev, sit and uat accept that to
  save cost.
- **WAF from uat.** It blocks common attacks and floods before they reach the services.
- **A GPU model server for prod.** Ollama runs on Fargate CPU in every environment so it works
  out of the box, but answers are slow at prod load. Run the model on a GPU instance (EC2 g5 or
  g6 with Ollama or vLLM) or a hosted endpoint, and set `model_server_url` to it. The in-cluster
  model server is then not created.
- **prod in its own AWS account.** Set `aws_account_id` so Terraform refuses to run against any
  other account by mistake.

## Before the first run

You need Terraform 1.10 or newer, the AWS CLI signed in to the target account, `python3` and
`openssl`.

1. Make the state bucket, once per account. Bucket names are global, so pick your own:

   ```bash
   cd infra/terraform/bootstrap
   terraform init
   terraform apply -var state_bucket=<your-state-bucket> -var region=ap-south-1
   ```

   Set `-var create_opensearch_service_role=false` if OpenSearch was ever used in this account.

2. Put that bucket name in `envs/<env>.backend.hcl` in place of `REPLACE_WITH_STATE_BUCKET`.
3. Go through `envs/<env>.tfvars`: region, account id, domain, admin email, alarm email and
   sizes. Anything left as it is has a sensible default.
4. Give the image pull token. The images in GHCR are private, so the services need a GitHub
   token with the `read:packages` scope. You enter it in step 3 of the next section.

## Building an environment

```bash
cd infra/terraform
./tf.sh dev init
./tf.sh dev apply             # builds everything; services_enabled = false, so nothing runs yet
./tf.sh dev secrets           # asks for each value still set to REPLACE_ME
./tf.sh dev setup-databases   # creates the four database users and databases
```

Then set `services_enabled = true` in `envs/dev.tfvars` and run `./tf.sh dev apply` again. The
services start, Flyway creates their tables, and `./tf.sh dev output` shows the address.

The secrets you fill in:

| Secret | What to give |
| --- | --- |
| `jwt-private-key` | The sign-in signing key. The script can make one. |
| `two-step-key` | The key that protects two-step sign-in codes. The script can make one. |
| `registry-credentials` | Your GitHub user name and the `read:packages` token. |
| `mail` | SMTP user name and password, when `mail.host` is set. |
| `google-client-secret` | When `google_client_id` is set. |
| `slack` | Signing secret, bot token and API key, when `slack_enabled` is true. |
| `transcription-api-key` | When transcription has an API key. |

Containers read secrets when they start. After changing one, restart the service:
`aws ecs update-service --cluster groundly-<env> --service <name> --force-new-deployment`.

### A domain outside Route 53

With `route53_zone_id` set, the certificate is checked and the address is pointed at the load
balancer for you. If your DNS is elsewhere:

1. `./tf.sh prod apply -target=module.edge.aws_acm_certificate.public`
2. Add the records from `./tf.sh prod output certificate_validation_records` at your DNS provider.
3. Point your domain at `load_balancer_dns_name` with a CNAME, then run `./tf.sh prod apply`.

## Moving a release from dev to prod

Every build publishes images tagged with the environment and build number, such as `dev-42`.
Set `image_tag` in the next environment's tfvars to the tag that passed, and apply. Use
`image_tags` to pin one service on its own. Database changes ride along: each service runs its
Flyway migrations when it starts, so the same scripts run in the same order in every environment
(see [Database changes](../../README.md#database-changes)).

## Checking a change without AWS

The tests plan every environment against a stand-in AWS provider, so a typo in a tfvars file or
a broken reference shows up with no account and no cost:

```bash
cd infra/terraform
terraform init -backend=false
for env in dev sit uat prod; do terraform test -var-file=envs/$env.tfvars; done
```

## Good to know

- The state file holds secret values. The bucket is private, encrypted and versioned; keep
  access to it as tight as access to prod.
- The generated passwords are made once. Change one in Secrets Manager and Terraform leaves it
  alone.
- With `allow_destroy = false`, `./tf.sh <env> destroy` stops at the buckets that still hold
  files, and in uat and prod the database's deletion protection stops it too. Turn both off on
  purpose first. dev and sit allow it, so a test environment can be removed in one command.
- Scaling limits come from `service_sizes`; change `min` and `max` there rather than in the
  console, or the next apply puts them back.
