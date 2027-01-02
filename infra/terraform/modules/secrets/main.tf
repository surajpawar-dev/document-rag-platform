# Every secret the services need, in AWS Secrets Manager under groundly/<env>/.
#
# Two kinds:
#   generated: Terraform makes a random value on the first apply and never changes it after.
#   yours:     Terraform makes the secret with the value REPLACE_ME. You put the real value in
#              once (scripts/fill-secrets.sh or the AWS console); Terraform never overwrites it.
#
# Values end up in the Terraform state too, so keep the state bucket private (bootstrap does).

locals {
  prefix = "groundly/${var.environment}"

  generated = {
    "auth-db-password"                = "Password of the auth database user"
    "document-processing-db-password" = "Password of the document_processing database user"
    "embedding-db-password"           = "Password of the embedding database user"
    "query-db-password"               = "Password of the query database user"
    "opensearch-master-password"      = "Password of the OpenSearch master user"
    "embedding-client-secret"         = "Secret the embedding service signs in with"
    "upload-client-secret"            = "Secret the upload service signs in with"
    "admin-password"                  = "Password of the first admin account"
  }

  # name => { description, placeholder }. JSON placeholders are for secrets with several keys.
  yours = merge(
    {
      "jwt-private-key" = {
        description = "RSA private key (PKCS8 PEM) that signs sign-in tokens: openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048"
        placeholder = "REPLACE_ME"
      }
      "two-step-key" = {
        description = "Key that encrypts two-step secrets: openssl rand -base64 32"
        placeholder = "REPLACE_ME"
      }
      "registry-credentials" = {
        description = "GitHub user and a token with read:packages, to pull images from ghcr.io"
        placeholder = jsonencode({ username = "REPLACE_ME", password = "REPLACE_ME" })
      }
    },
    var.mail_enabled ? {
      "mail" = {
        description = "SMTP user and password for account emails"
        placeholder = jsonencode({ username = "REPLACE_ME", password = "REPLACE_ME" })
      }
    } : {},
    var.google_sign_in_enabled ? {
      "google-client-secret" = {
        description = "OAuth client secret of the Google sign-in client"
        placeholder = "REPLACE_ME"
      }
    } : {},
    var.slack_enabled ? {
      "slack" = {
        description = "Slack app signing secret, bot token and the API key it answers with"
        placeholder = jsonencode({ signing_secret = "REPLACE_ME", bot_token = "REPLACE_ME", api_key = "REPLACE_ME" })
      }
    } : {},
    var.transcription_api_key_enabled ? {
      "transcription-api-key" = {
        description = "API key of the transcription server"
        placeholder = "REPLACE_ME"
      }
    } : {},
  )
}

# ---------- generated ----------

data "aws_secretsmanager_random_password" "generated" {
  for_each                   = local.generated
  password_length            = 32
  require_each_included_type = true
  # Left out so the values are safe in JDBC settings, shell scripts and SQL.
  exclude_characters = "\"'`\\/@:?#[]%$&{}()<>|;, "
}

resource "aws_secretsmanager_secret" "generated" {
  for_each                = local.generated
  name                    = "${local.prefix}/${each.key}"
  description             = each.value
  recovery_window_in_days = var.recovery_window_in_days
}

resource "aws_secretsmanager_secret_version" "generated" {
  for_each      = local.generated
  secret_id     = aws_secretsmanager_secret.generated[each.key].id
  secret_string = data.aws_secretsmanager_random_password.generated[each.key].random_password

  lifecycle {
    ignore_changes = [secret_string]
  }
}

# ---------- yours ----------

resource "aws_secretsmanager_secret" "yours" {
  for_each                = local.yours
  name                    = "${local.prefix}/${each.key}"
  description             = each.value.description
  recovery_window_in_days = var.recovery_window_in_days
}

resource "aws_secretsmanager_secret_version" "yours" {
  for_each      = local.yours
  secret_id     = aws_secretsmanager_secret.yours[each.key].id
  secret_string = each.value.placeholder

  lifecycle {
    ignore_changes = [secret_string]
  }
}
