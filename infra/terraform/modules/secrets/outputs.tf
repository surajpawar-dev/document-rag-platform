output "arns" {
  description = "Secret ARN by short name, like auth-db-password."
  value = merge(
    { for key, secret in aws_secretsmanager_secret.generated : key => secret.arn },
    { for key, secret in aws_secretsmanager_secret.yours : key => secret.arn },
  )
}

output "yours" {
  description = "Secrets you fill in, by short name, with what each one holds."
  value       = { for key, secret in aws_secretsmanager_secret.yours : key => secret.description }
}

output "opensearch_master_password" {
  description = "Read back from the stored version, so it stays the same on every plan."
  value       = aws_secretsmanager_secret_version.generated["opensearch-master-password"].secret_string
  sensitive   = true
}
