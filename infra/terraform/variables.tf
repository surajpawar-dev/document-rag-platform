# Every value an environment can change. envs/<env>.tfvars sets them; anything left out uses the
# default here. Secrets never go in these files: they live in Secrets Manager (see README).

# ---------- where ----------

variable "environment" {
  description = "dev, sit, uat or prod."
  type        = string
  validation {
    condition     = contains(["dev", "sit", "uat", "prod"], var.environment)
    error_message = "environment must be dev, sit, uat or prod."
  }
}

variable "region" {
  description = "AWS region, like ap-south-1 (Mumbai)."
  type        = string
}

variable "aws_account_id" {
  description = "Account this environment belongs to. Set it so an apply can't run in the wrong account."
  type        = string
  default     = ""
}

variable "extra_tags" {
  description = "Tags added to every resource, like a cost center."
  type        = map(string)
  default     = {}
}

# ---------- network ----------

variable "vpc_cidr" {
  description = "Address range of the VPC. Give each environment its own, like 10.10.0.0/16 for dev."
  type        = string
}

variable "az_count" {
  description = "Availability zones to spread over: 2, or 3 for prod."
  type        = number
  default     = 2
}

variable "single_nat_gateway" {
  description = "One NAT gateway (cheaper) or one per zone (keeps working when a zone fails)."
  type        = bool
  default     = true
}

# ---------- public address ----------

variable "domain_name" {
  description = "Public name, like dev.groundly.example.com. Empty serves plain HTTP on the load balancer's name."
  type        = string
  default     = ""
}

variable "route53_zone_id" {
  description = "Route 53 zone of domain_name, so the certificate and DNS record are made for you."
  type        = string
  default     = ""
}

variable "waf_enabled" {
  description = "Web firewall with AWS's managed rules and a per-address rate limit."
  type        = bool
  default     = false
}

variable "waf_requests_per_5_minutes" {
  description = "Requests one address may send in 5 minutes before it is blocked for a while."
  type        = number
  default     = 2000
}

# ---------- images ----------

variable "image_registry" {
  description = "Where CI publishes the images."
  type        = string
  default     = "ghcr.io/surajpawar-dev"
}

variable "image_tag" {
  description = "Tag for every image, like dev (the latest dev build) or dev-42 (one build, best for uat and prod)."
  type        = string
}

variable "image_tags" {
  description = "Tag for one service, overriding image_tag, like { query = \"uat-57\" }."
  type        = map(string)
  default     = {}
}

# ---------- containers ----------

variable "services_enabled" {
  description = "false on the very first apply, so nothing starts before the secrets are filled in."
  type        = bool
  default     = true
}

variable "service_sizes" {
  description = "CPU (1024 = 1 vCPU), memory in MB and how many copies of each container run."
  type = map(object({
    cpu    = number
    memory = number
    min    = number
    max    = number
  }))
}

variable "use_spot" {
  description = "Run on Fargate Spot, about 70% cheaper; AWS can stop a task with two minutes' notice."
  type        = bool
  default     = false
}

variable "container_insights" {
  description = "Per-container metrics in CloudWatch (extra cost)."
  type        = bool
  default     = false
}

variable "enable_execute_command" {
  description = "Allow opening a shell in running containers with aws ecs execute-command."
  type        = bool
  default     = false
}

variable "extra_environment" {
  description = "More settings for one service, like { query = { QUESTION_DAILY_LIMIT = \"500\" } }. They win over the defaults."
  type        = map(map(string))
  default     = {}
}

# ---------- databases ----------

variable "postgres" {
  description = "RDS PostgreSQL size and safety settings."
  type = object({
    engine_version           = optional(string, "16")
    instance_class           = string
    allocated_storage_gb     = number
    max_allocated_storage_gb = number
    multi_az                 = bool
    backup_retention_days    = number
    deletion_protection      = bool
    final_snapshot           = bool
    performance_insights     = optional(bool, false)
    slow_query_ms            = optional(number, 1000)
  })
}

variable "opensearch" {
  description = "OpenSearch domain size."
  type = object({
    engine_version         = optional(string, "OpenSearch_2.19")
    instance_type          = string
    instance_count         = number
    zone_count             = number
    volume_size_gb         = number
    dedicated_master_count = optional(number, 0)
    dedicated_master_type  = optional(string, "m7g.large.search")
  })
}

variable "redis" {
  description = "Query cache for repeated searches. Off runs the embedding service without it."
  type = object({
    enabled    = bool
    node_type  = optional(string, "cache.t4g.small")
    node_count = optional(number, 1)
  })
}

# ---------- storage and queues ----------

variable "documents_versioning" {
  description = "Keep earlier versions of documents, so a deleted file can be brought back."
  type        = bool
  default     = true
}

variable "deleted_document_retention_days" {
  description = "Days an earlier or deleted version of a document is kept."
  type        = number
  default     = 30
}

variable "queue_visibility_timeout_seconds" {
  type    = number
  default = 300
}

variable "queue_max_receive_count" {
  type    = number
  default = 5
}

variable "allow_destroy" {
  description = "Let terraform destroy remove buckets that still hold files and secrets at once. Only for dev."
  type        = bool
  default     = false
}

# ---------- models ----------

variable "llm_model" {
  description = "Model that answers questions."
  type        = string
  default     = "llama3.1"
}

variable "embedding_model" {
  description = "Model that turns text into vectors. The index is 768 dimensions, which matches nomic-embed-text."
  type        = string
  default     = "nomic-embed-text"
}

variable "model_server_url" {
  description = "An Ollama-compatible server outside the cluster, like a GPU machine. Empty runs Ollama in the cluster."
  type        = string
  default     = ""
}

variable "ollama_size" {
  description = "CPU and memory of the in-cluster Ollama. Fargate has no GPU, so answers are slow; fine for dev."
  type = object({
    cpu    = number
    memory = number
  })
  default = { cpu = 4096, memory = 16384 }
}

# ---------- features ----------

variable "virus_scan_enabled" {
  description = "Run ClamAV and scan every upload before it is kept."
  type        = bool
  default     = false
}

variable "admin_email" {
  description = "Email of the first admin account, made on the auth service's first start."
  type        = string
}

variable "registration_enabled" {
  description = "Let people create their own accounts on the sign-in page."
  type        = bool
  default     = true
}

variable "mail" {
  description = "SMTP server for reset and confirmation emails. Empty host turns sending off; the login goes in the mail secret."
  type = object({
    host                 = string
    port                 = optional(number, 587)
    from                 = optional(string, "Groundly <no-reply@example.com>")
    email_check_required = optional(bool, false)
  })
  default = { host = "" }
}

variable "google_client_id" {
  description = "Google sign-in client ID. Empty turns Google sign-in off; the secret goes in google-client-secret."
  type        = string
  default     = ""
}

variable "slack_enabled" {
  description = "Turn on the Slack app. Its keys go in the slack secret."
  type        = bool
  default     = false
}

variable "transcription" {
  description = "Server-side transcription of spoken questions. Empty URL leaves it to the browser."
  type = object({
    base_url     = string
    model        = optional(string, "Systran/faster-whisper-small")
    with_api_key = optional(bool, false)
  })
  default = { base_url = "" }
}

variable "tracing_endpoint" {
  description = "OTLP endpoint for traces, like an ADOT collector. Empty turns trace export off."
  type        = string
  default     = ""
}

# ---------- operations ----------

variable "log_retention_days" {
  type    = number
  default = 30
}

variable "alarm_email" {
  description = "Address that gets alarms. AWS emails it a confirmation link first."
  type        = string
  default     = ""
}

variable "secret_recovery_window_days" {
  description = "Days a deleted secret can be restored. 0 deletes at once (dev only)."
  type        = number
  default     = 7
}
