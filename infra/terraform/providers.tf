provider "aws" {
  region = var.region

  # Stops an apply meant for one account from running against another.
  allowed_account_ids = var.aws_account_id != "" ? [var.aws_account_id] : null

  default_tags {
    tags = merge(
      {
        Project     = "groundly"
        Environment = var.environment
        ManagedBy   = "terraform"
      },
      var.extra_tags,
    )
  }
}
