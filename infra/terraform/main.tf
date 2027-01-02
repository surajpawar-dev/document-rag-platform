# One environment of the platform. The same code builds dev, sit, uat and prod; only
# envs/<env>.tfvars differs. Run it through tf.sh (see README.md).

locals {
  name = "groundly-${var.environment}"

  # Service Connect names, the same host names the UI's nginx and Docker Compose use.
  auth_url       = "http://groundly-auth-service:8080"
  processing_url = "http://groundly-document-processing-service:8080"
  embedding_url  = "http://groundly-embedding-service:8080"
  run_ollama     = var.model_server_url == ""
  model_url      = local.run_ollama ? "http://ollama:11434" : var.model_server_url

  secret = module.secrets.arns
  queue  = module.storage.queue_urls

  image = {
    for key, repo in {
      auth       = "groundly-auth-service"
      upload     = "groundly-upload-service"
      processing = "groundly-document-processing-service"
      embedding  = "groundly-embedding-service"
      query      = "groundly-query-service"
      ui         = "groundly-ui"
    } : key => "${var.image_registry}/${repo}:${lookup(var.image_tags, key, var.image_tag)}"
  }

  # The same readiness check Docker Compose runs.
  java_health_check = [
    "CMD-SHELL",
    "bash -c 'exec 3<>/dev/tcp/127.0.0.1/8080 && printf \"GET /actuator/health/readiness HTTP/1.0\\r\\nHost: localhost\\r\\n\\r\\n\" >&3 && grep -q UP <&3' || exit 1",
  ]

  # Settings every Java service gets. {public_url} is filled in by the services module.
  common = {
    SPRING_PROFILES_ACTIVE   = var.environment
    CONFIG_BUCKET            = module.storage.config_bucket
    AWS_REGION               = var.region
    SERVER_PORT              = "8080"
    SECURITY_JWT_ENABLED     = "true"
    SECURITY_JWT_ISSUER_URI  = "{public_url}/auth-api"
    SECURITY_JWT_JWK_SET_URI = "${local.auth_url}/.well-known/jwks.json"
    SECURITY_JWT_AUDIENCE    = "groundly"
    CORS_ALLOWED_ORIGINS     = "{public_url}"
    TRACING_EXPORT_ENABLED   = var.tracing_endpoint != "" ? "true" : "false"
    OTLP_TRACING_ENDPOINT    = var.tracing_endpoint
  }

  postgres_jdbc = "jdbc:postgresql://${module.data.postgres_host}:${module.data.postgres_port}"

  environment = {
    auth = merge(local.common, {
      POSTGRES_HOST             = module.data.postgres_host
      POSTGRES_PORT             = tostring(module.data.postgres_port)
      POSTGRES_DB               = "auth"
      POSTGRES_USER             = "auth"
      AUTH_ISSUER               = "{public_url}/auth-api"
      AUTH_AUDIENCE             = "groundly"
      AUTH_LOGIN_REQUIRED       = "true"
      AUTH_JWT_GENERATE_KEY     = "false"
      AUTH_ADMIN_EMAIL          = var.admin_email
      AUTH_REGISTRATION_ENABLED = tostring(var.registration_enabled)
      AUTH_UI_BASE_URL          = "{public_url}"
      GOOGLE_CLIENT_ID          = var.google_client_id
      GOOGLE_REDIRECT_URI       = "{public_url}/auth-api/oauth2/google/callback"
      MAIL_HOST                 = var.mail.host
      MAIL_PORT                 = tostring(var.mail.port)
      AUTH_MAIL_FROM            = var.mail.from
      AUTH_EMAIL_CHECK_REQUIRED = tostring(var.mail.email_check_required)
    })

    upload = merge(local.common, {
      AWS_S3_BUCKET                 = module.storage.documents_bucket
      AWS_S3_ENABLED                = "true"
      DOCUMENT_UPLOADED_QUEUE_URL   = local.queue["document-uploaded"]
      DOCUMENT_PROCESSING_PUBLISHER = "sqs"
      DOCUMENT_PROCESSING_BASE_URL  = local.processing_url
      DOCUMENT_PROCESSING_LANGUAGE  = "en"
      OPENSEARCH_ENABLED            = "true"
      OPENSEARCH_URIS               = module.data.opensearch_url
      OPENSEARCH_USERNAME           = local.opensearch_user
      AUTH_TOKEN_URI                = "${local.auth_url}/oauth2/token"
      VIRUS_SCAN_ENABLED            = tostring(var.virus_scan_enabled)
      CLAMAV_HOST                   = "clamav"
    })

    processing = merge(local.common, {
      DATABASE_URL                = "${local.postgres_jdbc}/document_processing?sslmode=require&options=-c%20TimeZone=UTC"
      DATABASE_USERNAME           = "document_processing"
      AWS_S3_BUCKET               = module.storage.documents_bucket
      DOCUMENT_UPLOADED_QUEUE_URL = local.queue["document-uploaded"]
      DOCUMENT_READY_QUEUE_URL    = local.queue["document-ready"]
      EMBEDDING_CREATED_QUEUE_URL = local.queue["embedding-created"]
      DOCUMENT_DELETED_QUEUE_URL  = local.queue["document-deleted"]
      DOCUMENT_EVENT_PUBLISHER    = "sqs"
      SQS_LISTENER_ENABLED        = "true"
    })

    embedding = merge(local.common, {
      POSTGRES_HOST               = module.data.postgres_host
      POSTGRES_PORT               = tostring(module.data.postgres_port)
      POSTGRES_DB                 = "embedding"
      POSTGRES_USER               = "embedding"
      AUTH_TOKEN_URI              = "${local.auth_url}/oauth2/token"
      DOCUMENT_SERVICE_BASE_URL   = local.processing_url
      OLLAMA_BASE_URL             = local.model_url
      OLLAMA_EMBEDDING_MODEL      = var.embedding_model
      EMBEDDING_PROVIDER          = "ollama"
      EMBEDDING_DIMENSION         = "768"
      VECTOR_STORE_MODE           = "opensearch"
      OPENSEARCH_ENDPOINT         = module.data.opensearch_url
      OPENSEARCH_USERNAME         = local.opensearch_user
      OPENSEARCH_INDEX_REPLICAS   = var.opensearch.instance_count > 1 ? "1" : "0"
      JOB_STORE_MODE              = "jpa"
      CHUNK_CLIENT_MODE           = "document-service"
      EVENT_PUBLISHER_MODE        = "sqs"
      SQS_LISTENER_ENABLED        = "true"
      DOCUMENT_READY_QUEUE_URL    = local.queue["document-ready"]
      DOCUMENT_DELETED_QUEUE_URL  = local.queue["document-deleted"]
      EMBEDDING_CREATED_QUEUE_URL = local.queue["embedding-created"]
      QUERY_CACHE_ENABLED         = tostring(var.redis.enabled)
      REDIS_HOST                  = module.data.redis_host
      REDIS_PORT                  = "6379"
    })

    query = merge(local.common, {
      DATABASE_URL               = "${local.postgres_jdbc}/query?sslmode=require"
      DATABASE_USERNAME          = "query"
      EMBEDDING_SERVICE_BASE_URL = local.embedding_url
      LLM_PROVIDER               = "ollama"
      LLM_BASE_URL               = local.model_url
      LLM_MODEL                  = var.llm_model
      TRANSCRIPTION_ENABLED      = tostring(var.transcription.base_url != "")
      TRANSCRIPTION_BASE_URL     = var.transcription.base_url
      TRANSCRIPTION_MODEL        = var.transcription.model
      SLACK_ENABLED              = tostring(var.slack_enabled)
      SLACK_AUTH_BASE_URL        = local.auth_url
      SLACK_APP_URL              = "{public_url}"
    })

    ui = {}
  }

  opensearch_user = "groundly"
  mail_enabled    = var.mail.host != ""
  google_enabled  = var.google_client_id != ""

  secrets = {
    auth = merge(
      {
        POSTGRES_PASSWORD            = local.secret["auth-db-password"]
        AUTH_JWT_PRIVATE_KEY         = local.secret["jwt-private-key"]
        AUTH_TWO_STEP_KEY            = local.secret["two-step-key"]
        AUTH_ADMIN_PASSWORD          = local.secret["admin-password"]
        AUTH_EMBEDDING_CLIENT_SECRET = local.secret["embedding-client-secret"]
        AUTH_UPLOAD_CLIENT_SECRET    = local.secret["upload-client-secret"]
      },
      local.google_enabled ? { GOOGLE_CLIENT_SECRET = local.secret["google-client-secret"] } : {},
      local.mail_enabled ? {
        MAIL_USERNAME = "${local.secret["mail"]}:username::"
        MAIL_PASSWORD = "${local.secret["mail"]}:password::"
      } : {},
    )
    upload = {
      AUTH_CLIENT_SECRET  = local.secret["upload-client-secret"]
      OPENSEARCH_PASSWORD = local.secret["opensearch-master-password"]
    }
    processing = {
      DATABASE_PASSWORD = local.secret["document-processing-db-password"]
    }
    embedding = {
      POSTGRES_PASSWORD   = local.secret["embedding-db-password"]
      AUTH_CLIENT_SECRET  = local.secret["embedding-client-secret"]
      OPENSEARCH_PASSWORD = local.secret["opensearch-master-password"]
    }
    query = merge(
      { DATABASE_PASSWORD = local.secret["query-db-password"] },
      var.slack_enabled ? {
        SLACK_SIGNING_SECRET   = "${local.secret["slack"]}:signing_secret::"
        SLACK_BOT_TOKEN        = "${local.secret["slack"]}:bot_token::"
        SLACK_GROUNDLY_API_KEY = "${local.secret["slack"]}:api_key::"
      } : {},
      var.transcription.with_api_key ? { TRANSCRIPTION_API_KEY = local.secret["transcription-api-key"] } : {},
    )
    ui = {}
  }

  # ---------- what each service may do in AWS ----------

  config_read = {
    Sid      = "ReadOwnSettings"
    Effect   = "Allow"
    Action   = ["s3:GetObject"]
    Resource = "${module.storage.config_bucket_arn}/${var.environment}/*"
  }

  queue_arn = module.storage.queue_arns
  dlq_arn   = module.storage.dead_letter_queue_arns

  sqs_receive = ["sqs:ReceiveMessage", "sqs:DeleteMessage", "sqs:ChangeMessageVisibility", "sqs:GetQueueAttributes", "sqs:GetQueueUrl"]
  sqs_send    = ["sqs:SendMessage", "sqs:GetQueueAttributes", "sqs:GetQueueUrl"]

  policies = {
    auth  = [local.config_read]
    query = [local.config_read]
    upload = [
      local.config_read,
      {
        Sid      = "Documents"
        Effect   = "Allow"
        Action   = ["s3:PutObject", "s3:GetObject", "s3:DeleteObject", "s3:AbortMultipartUpload", "s3:ListMultipartUploadParts"]
        Resource = "${module.storage.documents_bucket_arn}/*"
      },
      {
        Sid      = "ListDocuments"
        Effect   = "Allow"
        Action   = ["s3:ListBucket", "s3:ListBucketMultipartUploads"]
        Resource = module.storage.documents_bucket_arn
      },
      { Sid = "SendUploaded", Effect = "Allow", Action = local.sqs_send, Resource = local.queue_arn["document-uploaded"] },
    ]
    processing = [
      local.config_read,
      {
        Sid      = "Documents"
        Effect   = "Allow"
        Action   = ["s3:GetObject", "s3:DeleteObject"]
        Resource = "${module.storage.documents_bucket_arn}/*"
      },
      {
        Sid      = "ListDocuments"
        Effect   = "Allow"
        Action   = ["s3:ListBucket"]
        Resource = module.storage.documents_bucket_arn
      },
      {
        Sid      = "Receive"
        Effect   = "Allow"
        Action   = local.sqs_receive
        Resource = [local.queue_arn["document-uploaded"], local.queue_arn["embedding-created"]]
      },
      {
        Sid      = "Send"
        Effect   = "Allow"
        Action   = local.sqs_send
        Resource = [local.queue_arn["document-ready"], local.queue_arn["document-deleted"]]
      },
      {
        Sid      = "WatchDeadLetters"
        Effect   = "Allow"
        Action   = ["sqs:GetQueueAttributes", "sqs:GetQueueUrl"]
        Resource = [local.dlq_arn["document-uploaded"], local.dlq_arn["embedding-created"]]
      },
    ]
    embedding = [
      local.config_read,
      {
        Sid      = "Receive"
        Effect   = "Allow"
        Action   = local.sqs_receive
        Resource = [local.queue_arn["document-ready"], local.queue_arn["document-deleted"]]
      },
      { Sid = "SendCreated", Effect = "Allow", Action = local.sqs_send, Resource = local.queue_arn["embedding-created"] },
      {
        Sid      = "WatchDeadLetters"
        Effect   = "Allow"
        Action   = ["sqs:GetQueueAttributes", "sqs:GetQueueUrl"]
        Resource = [local.dlq_arn["document-ready"], local.dlq_arn["document-deleted"]]
      },
    ]
  }

  service_shape = {
    auth       = { port = 8080, alias = "groundly-auth-service", public = false }
    upload     = { port = 8080, alias = "groundly-upload-service", public = false }
    processing = { port = 8080, alias = "groundly-document-processing-service", public = false }
    embedding  = { port = 8080, alias = "groundly-embedding-service", public = false }
    query      = { port = 8080, alias = "groundly-query-service", public = false }
    ui         = { port = 80, alias = "", public = true }
  }
}

module "network" {
  source             = "./modules/network"
  name               = local.name
  region             = var.region
  vpc_cidr           = var.vpc_cidr
  az_count           = var.az_count
  single_nat_gateway = var.single_nat_gateway
}

module "edge" {
  source                  = "./modules/edge"
  name                    = local.name
  vpc_id                  = module.network.vpc_id
  public_subnet_ids       = module.network.public_subnet_ids
  alb_security_group_id   = module.network.alb_security_group_id
  domain_name             = var.domain_name
  route53_zone_id         = var.route53_zone_id
  alb_deletion_protection = var.postgres.deletion_protection
  waf = {
    enabled                = var.waf_enabled
    requests_per_5_minutes = var.waf_requests_per_5_minutes
  }
}

module "storage" {
  source                           = "./modules/storage"
  name                             = local.name
  environment                      = var.environment
  config_source_dir                = "${path.root}/../../config/s3/${var.environment}"
  allowed_origins                  = [module.edge.public_url]
  allow_destroy                    = var.allow_destroy
  documents_versioning             = var.documents_versioning
  deleted_document_retention_days  = var.deleted_document_retention_days
  queue_visibility_timeout_seconds = var.queue_visibility_timeout_seconds
  queue_max_receive_count          = var.queue_max_receive_count
}

module "secrets" {
  source                        = "./modules/secrets"
  environment                   = var.environment
  recovery_window_in_days       = var.secret_recovery_window_days
  mail_enabled                  = local.mail_enabled
  google_sign_in_enabled        = local.google_enabled
  slack_enabled                 = var.slack_enabled
  transcription_api_key_enabled = var.transcription.with_api_key
}

module "data" {
  source                     = "./modules/data"
  name                       = local.name
  region                     = var.region
  vpc_id                     = module.network.vpc_id
  private_subnet_ids         = module.network.private_subnet_ids
  services_security_group_id = module.network.services_security_group_id
  postgres                   = var.postgres
  opensearch                 = var.opensearch
  opensearch_master_user     = local.opensearch_user
  opensearch_master_password = module.secrets.opensearch_master_password
  redis                      = var.redis
}

module "services" {
  source                     = "./modules/services"
  name                       = local.name
  region                     = var.region
  vpc_id                     = module.network.vpc_id
  private_subnet_ids         = module.network.private_subnet_ids
  services_security_group_id = module.network.services_security_group_id
  public_url                 = module.edge.public_url
  ui_target_group_arn        = module.edge.ui_target_group_arn
  services_enabled           = var.services_enabled
  registry_credentials_arn   = local.secret["registry-credentials"]
  secret_arns                = concat(values(module.secrets.arns), [module.data.postgres_admin_secret_arn])
  use_spot                   = var.use_spot
  container_insights         = var.container_insights
  enable_execute_command     = var.enable_execute_command
  log_retention_days         = var.log_retention_days

  services = {
    for key, shape in local.service_shape : key => {
      image        = local.image[key]
      cpu          = var.service_sizes[key].cpu
      memory       = var.service_sizes[key].memory
      min          = var.service_sizes[key].min
      max          = var.service_sizes[key].max
      port         = shape.port
      alias        = shape.alias
      public       = shape.public
      environment  = merge(local.environment[key], lookup(var.extra_environment, key, {}))
      secrets      = local.secrets[key]
      policy_json  = contains(keys(local.policies), key) ? jsonencode({ Version = "2012-10-17", Statement = local.policies[key] }) : ""
      health_check = key == "ui" ? [] : local.java_health_check
    }
  }

  ollama = {
    enabled         = local.run_ollama
    image           = "ollama/ollama:0.40.26"
    cpu             = var.ollama_size.cpu
    memory          = var.ollama_size.memory
    llm_model       = var.llm_model
    embedding_model = var.embedding_model
  }

  clamav = {
    enabled = var.virus_scan_enabled
    image   = "clamav/clamav:1.5.5"
    cpu     = 1024
    memory  = 4096
  }

  database_setup = {
    image = "postgres:16.16"
    environment = {
      PGHOST = module.data.postgres_host
      PGPORT = tostring(module.data.postgres_port)
      PGUSER = module.data.postgres_admin_user
    }
    secrets = {
      PGPASSWORD                      = "${module.data.postgres_admin_secret_arn}:password::"
      AUTH_DB_PASSWORD                = local.secret["auth-db-password"]
      DOCUMENT_PROCESSING_DB_PASSWORD = local.secret["document-processing-db-password"]
      EMBEDDING_DB_PASSWORD           = local.secret["embedding-db-password"]
      QUERY_DB_PASSWORD               = local.secret["query-db-password"]
    }
  }
}

module "observability" {
  source                     = "./modules/observability"
  name                       = local.name
  alarm_email                = var.alarm_email
  alb_arn_suffix             = module.edge.alb_arn_suffix
  ui_target_group_arn_suffix = module.edge.ui_target_group_arn_suffix
  cluster_name               = module.services.cluster_name
  service_names              = module.services.service_names
  queue_names                = module.storage.queue_names
  dead_letter_queue_names    = module.storage.dead_letter_queue_names
  postgres_identifier        = module.data.postgres_identifier
  opensearch_domain_name     = module.data.opensearch_domain_name
  server_error_threshold     = 20
  slow_response_seconds      = 10
  queue_backlog_threshold    = 100
}
