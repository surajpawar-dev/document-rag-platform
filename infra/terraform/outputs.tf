output "public_url" {
  description = "Address of this environment."
  value       = module.edge.public_url
}

output "load_balancer_dns_name" {
  description = "Point your domain here when its DNS is not in Route 53."
  value       = module.edge.alb_dns_name
}

output "certificate_validation_records" {
  description = "Add these at your DNS provider when the domain is not in Route 53."
  value       = module.edge.certificate_validation_records
}

output "cluster_name" {
  value = module.services.cluster_name
}

output "private_subnet_ids" {
  value = module.network.private_subnet_ids
}

output "services_security_group_id" {
  value = module.network.services_security_group_id
}

output "database_setup_task_definition" {
  description = "Run once with tf.sh <env> setup-databases."
  value       = module.services.database_setup_task_definition
}

output "documents_bucket" {
  value = module.storage.documents_bucket
}

output "config_bucket" {
  value = module.storage.config_bucket
}

output "queue_urls" {
  value = module.storage.queue_urls
}

output "postgres_host" {
  value = module.data.postgres_host
}

output "opensearch_url" {
  value = module.data.opensearch_url
}

output "secrets_to_fill" {
  description = "Secrets that hold REPLACE_ME until you put the real value in (tf.sh <env> secrets)."
  value       = module.secrets.yours
}

output "secret_arns" {
  value = module.secrets.arns
}

output "alarm_topic_arn" {
  description = "Subscribe an email, or AWS Chatbot for Slack, to get alarms."
  value       = module.observability.alarm_topic_arn
}

output "log_groups" {
  value = module.services.log_groups
}
