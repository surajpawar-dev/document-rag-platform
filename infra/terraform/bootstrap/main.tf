# Run once per AWS account, before any environment. It makes the bucket that holds every
# environment's Terraform state, and the OpenSearch role AWS needs for domains inside a VPC.
#
#   cd infra/terraform/bootstrap
#   terraform init
#   terraform apply -var region=ap-south-1 -var state_bucket=<unique name>
#
# Its own state stays on your machine (terraform.tfstate here). It holds nothing secret.

terraform {
  required_version = ">= 1.10.0"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
  }
}

variable "region" {
  description = "AWS region for the state bucket."
  type        = string
}

variable "state_bucket" {
  description = "Name of the state bucket. Bucket names are global, so add something unique."
  type        = string
}

variable "create_opensearch_service_role" {
  description = "Set false if the account already has the AWSServiceRoleForAmazonOpenSearchService role."
  type        = bool
  default     = true
}

provider "aws" {
  region = var.region
  default_tags {
    tags = {
      Project   = "groundly"
      ManagedBy = "terraform"
    }
  }
}

resource "aws_s3_bucket" "state" {
  bucket = var.state_bucket

  lifecycle {
    prevent_destroy = true
  }
}

resource "aws_s3_bucket_versioning" "state" {
  bucket = aws_s3_bucket.state.id
  versioning_configuration {
    status = "Enabled"
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "state" {
  bucket = aws_s3_bucket.state.id
  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

resource "aws_s3_bucket_public_access_block" "state" {
  bucket                  = aws_s3_bucket.state.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_policy" "state_tls_only" {
  bucket = aws_s3_bucket.state.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Sid       = "DenyPlainHttp"
      Effect    = "Deny"
      Principal = "*"
      Action    = "s3:*"
      Resource  = [aws_s3_bucket.state.arn, "${aws_s3_bucket.state.arn}/*"]
      Condition = { Bool = { "aws:SecureTransport" = "false" } }
    }]
  })
  depends_on = [aws_s3_bucket_public_access_block.state]
}

resource "aws_iam_service_linked_role" "opensearch" {
  count            = var.create_opensearch_service_role ? 1 : 0
  aws_service_name = "opensearchservice.amazonaws.com"
}

output "state_bucket" {
  description = "Put this in every envs/<env>.backend.hcl as bucket."
  value       = aws_s3_bucket.state.bucket
}
