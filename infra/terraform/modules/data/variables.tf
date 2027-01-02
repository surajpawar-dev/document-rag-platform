variable "name" {
  description = "Name prefix, like groundly-dev."
  type        = string
}

variable "region" {
  description = "AWS region."
  type        = string
}

variable "vpc_id" {
  type = string
}

variable "private_subnet_ids" {
  type = list(string)
}

variable "services_security_group_id" {
  description = "Only this group may connect to the databases."
  type        = string
}

variable "postgres" {
  description = "RDS PostgreSQL size and safety settings."
  type = object({
    engine_version           = string
    instance_class           = string
    allocated_storage_gb     = number
    max_allocated_storage_gb = number
    multi_az                 = bool
    backup_retention_days    = number
    deletion_protection      = bool
    final_snapshot           = bool
    performance_insights     = bool
    slow_query_ms            = number
  })
}

variable "opensearch" {
  description = "OpenSearch domain size."
  type = object({
    engine_version         = string
    instance_type          = string
    instance_count         = number
    zone_count             = number
    volume_size_gb         = number
    dedicated_master_count = number
    dedicated_master_type  = string
  })
}

variable "opensearch_master_user" {
  type = string
}

variable "opensearch_master_password" {
  type      = string
  sensitive = true
}

variable "redis" {
  description = "Query cache. Off means the embedding service runs without it."
  type = object({
    enabled    = bool
    node_type  = string
    node_count = number
  })
}
