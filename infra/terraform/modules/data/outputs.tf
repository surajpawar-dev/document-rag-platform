output "postgres_host" {
  value = aws_db_instance.postgres.address
}

output "postgres_port" {
  value = aws_db_instance.postgres.port
}

output "postgres_identifier" {
  value = aws_db_instance.postgres.identifier
}

output "postgres_admin_user" {
  value = aws_db_instance.postgres.username
}

output "postgres_admin_secret_arn" {
  description = "Secret RDS made for the admin user (JSON with username and password)."
  value       = aws_db_instance.postgres.master_user_secret[0].secret_arn
}

output "opensearch_url" {
  value = "https://${aws_opensearch_domain.search.endpoint}:443"
}

output "opensearch_domain_name" {
  value = aws_opensearch_domain.search.domain_name
}

output "redis_host" {
  value = var.redis.enabled ? aws_elasticache_replication_group.redis[0].primary_endpoint_address : ""
}
