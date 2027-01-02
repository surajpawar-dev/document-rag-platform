terraform {
  # 1.10 or newer for state locking in S3 without a DynamoDB table.
  required_version = ">= 1.10.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
  }

  # Filled in per environment by envs/<env>.backend.hcl (see tf.sh).
  backend "s3" {}
}
