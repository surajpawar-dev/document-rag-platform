# PostgreSQL (one RDS instance holding the auth, document_processing, embedding and query
# databases), OpenSearch for search, and an optional Redis for the embedding service's cache.
# Each one only accepts connections from the services security group.

# ---------- PostgreSQL ----------

resource "aws_security_group" "postgres" {
  name        = "${var.name}-postgres"
  description = "PostgreSQL, open to the services only"
  vpc_id      = var.vpc_id
  tags        = { Name = "${var.name}-postgres" }
}

resource "aws_vpc_security_group_ingress_rule" "postgres" {
  security_group_id            = aws_security_group.postgres.id
  referenced_security_group_id = var.services_security_group_id
  ip_protocol                  = "tcp"
  from_port                    = 5432
  to_port                      = 5432
}

resource "aws_db_subnet_group" "postgres" {
  name       = "${var.name}-postgres"
  subnet_ids = var.private_subnet_ids
}

resource "aws_db_parameter_group" "postgres" {
  name   = "${var.name}-postgres16"
  family = "postgres16"

  parameter {
    name  = "rds.force_ssl"
    value = "1"
  }

  parameter {
    name  = "log_min_duration_statement"
    value = tostring(var.postgres.slow_query_ms)
  }
}

resource "aws_db_instance" "postgres" {
  identifier                      = "${var.name}-postgres"
  engine                          = "postgres"
  engine_version                  = var.postgres.engine_version
  instance_class                  = var.postgres.instance_class
  allocated_storage               = var.postgres.allocated_storage_gb
  max_allocated_storage           = var.postgres.max_allocated_storage_gb
  storage_type                    = "gp3"
  storage_encrypted               = true
  db_name                         = "postgres"
  username                        = "groundly_admin"
  manage_master_user_password     = true
  multi_az                        = var.postgres.multi_az
  db_subnet_group_name            = aws_db_subnet_group.postgres.name
  vpc_security_group_ids          = [aws_security_group.postgres.id]
  parameter_group_name            = aws_db_parameter_group.postgres.name
  backup_retention_period         = var.postgres.backup_retention_days
  backup_window                   = "19:00-20:00"
  maintenance_window              = "sun:20:30-sun:21:30"
  auto_minor_version_upgrade      = true
  deletion_protection             = var.postgres.deletion_protection
  skip_final_snapshot             = !var.postgres.final_snapshot
  final_snapshot_identifier       = var.postgres.final_snapshot ? "${var.name}-postgres-final" : null
  performance_insights_enabled    = var.postgres.performance_insights
  enabled_cloudwatch_logs_exports = ["postgresql"]
  copy_tags_to_snapshot           = true
  apply_immediately               = !var.postgres.deletion_protection
}

# ---------- OpenSearch ----------

resource "aws_security_group" "opensearch" {
  name        = "${var.name}-opensearch"
  description = "OpenSearch, open to the services only"
  vpc_id      = var.vpc_id
  tags        = { Name = "${var.name}-opensearch" }
}

resource "aws_vpc_security_group_ingress_rule" "opensearch" {
  security_group_id            = aws_security_group.opensearch.id
  referenced_security_group_id = var.services_security_group_id
  ip_protocol                  = "tcp"
  from_port                    = 443
  to_port                      = 443
}

data "aws_caller_identity" "current" {}

locals {
  opensearch_domain = "${var.name}-search"
  # A domain in one zone gets one subnet; zone awareness spreads nodes over two or three.
  opensearch_subnets = var.opensearch.zone_count > 1 ? slice(var.private_subnet_ids, 0, var.opensearch.zone_count) : [var.private_subnet_ids[0]]
}

resource "aws_opensearch_domain" "search" {
  domain_name    = local.opensearch_domain
  engine_version = var.opensearch.engine_version

  cluster_config {
    instance_type            = var.opensearch.instance_type
    instance_count           = var.opensearch.instance_count
    zone_awareness_enabled   = var.opensearch.zone_count > 1
    dedicated_master_enabled = var.opensearch.dedicated_master_count > 0
    dedicated_master_type    = var.opensearch.dedicated_master_count > 0 ? var.opensearch.dedicated_master_type : null
    dedicated_master_count   = var.opensearch.dedicated_master_count > 0 ? var.opensearch.dedicated_master_count : null

    dynamic "zone_awareness_config" {
      for_each = var.opensearch.zone_count > 1 ? [1] : []
      content {
        availability_zone_count = var.opensearch.zone_count
      }
    }
  }

  ebs_options {
    ebs_enabled = true
    volume_type = "gp3"
    volume_size = var.opensearch.volume_size_gb
  }

  vpc_options {
    subnet_ids         = local.opensearch_subnets
    security_group_ids = [aws_security_group.opensearch.id]
  }

  encrypt_at_rest {
    enabled = true
  }

  node_to_node_encryption {
    enabled = true
  }

  domain_endpoint_options {
    enforce_https       = true
    tls_security_policy = "Policy-Min-TLS-1-2-2019-07"
  }

  # The services sign in with the master user, as they do against OpenSearch locally.
  advanced_security_options {
    enabled                        = true
    internal_user_database_enabled = true
    master_user_options {
      master_user_name     = var.opensearch_master_user
      master_user_password = var.opensearch_master_password
    }
  }

  # Sign-in is checked by the user above; the network limit is the security group.
  access_policies = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { AWS = "*" }
      Action    = "es:ESHttp*"
      Resource  = "arn:aws:es:${var.region}:${data.aws_caller_identity.current.account_id}:domain/${local.opensearch_domain}/*"
    }]
  })
}

# ---------- Redis ----------

resource "aws_security_group" "redis" {
  count       = var.redis.enabled ? 1 : 0
  name        = "${var.name}-redis"
  description = "Redis, open to the services only"
  vpc_id      = var.vpc_id
  tags        = { Name = "${var.name}-redis" }
}

resource "aws_vpc_security_group_ingress_rule" "redis" {
  count                        = var.redis.enabled ? 1 : 0
  security_group_id            = aws_security_group.redis[0].id
  referenced_security_group_id = var.services_security_group_id
  ip_protocol                  = "tcp"
  from_port                    = 6379
  to_port                      = 6379
}

resource "aws_elasticache_subnet_group" "redis" {
  count      = var.redis.enabled ? 1 : 0
  name       = "${var.name}-redis"
  subnet_ids = var.private_subnet_ids
}

# Only cached answers live here, so losing it costs speed, never data. The embedding service
# connects without TLS or a password, so the security group is what keeps it private.
resource "aws_elasticache_replication_group" "redis" {
  count                      = var.redis.enabled ? 1 : 0
  replication_group_id       = "${var.name}-cache"
  description                = "Query cache of the embedding service"
  engine                     = "redis"
  engine_version             = "7.1"
  node_type                  = var.redis.node_type
  num_cache_clusters         = var.redis.node_count
  automatic_failover_enabled = var.redis.node_count > 1
  multi_az_enabled           = var.redis.node_count > 1
  port                       = 6379
  subnet_group_name          = aws_elasticache_subnet_group.redis[0].name
  security_group_ids         = [aws_security_group.redis[0].id]
  at_rest_encryption_enabled = true
  transit_encryption_enabled = false
  apply_immediately          = true
}
