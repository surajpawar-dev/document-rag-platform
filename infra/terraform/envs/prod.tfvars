# prod: everything over three zones, a standby database, dedicated search masters, a cache with a
# replica, scaling on CPU, firewall, deletion protection and 14 days of database backups.

environment    = "prod"
region         = "ap-south-1"
aws_account_id = "" # prod is best in its own AWS account

vpc_cidr           = "10.40.0.0/16"
az_count           = 3
single_nat_gateway = false

domain_name     = "" # like groundly.example.com
route53_zone_id = ""
waf_enabled     = true

image_tag        = "prod" # pin the build that passed uat, like prod-12
services_enabled = false
use_spot         = false

container_insights = true

service_sizes = {
  auth       = { cpu = 512, memory = 1024, min = 2, max = 4 }
  upload     = { cpu = 1024, memory = 2048, min = 2, max = 6 }
  processing = { cpu = 2048, memory = 4096, min = 2, max = 6 }
  embedding  = { cpu = 1024, memory = 2048, min = 2, max = 6 }
  query      = { cpu = 1024, memory = 2048, min = 2, max = 8 }
  ui         = { cpu = 256, memory = 512, min = 2, max = 4 }
}

postgres = {
  instance_class           = "db.m7g.large"
  allocated_storage_gb     = 100
  max_allocated_storage_gb = 500
  multi_az                 = true
  backup_retention_days    = 14
  deletion_protection      = true
  final_snapshot           = true
  performance_insights     = true
  slow_query_ms            = 500
}

opensearch = {
  instance_type          = "r7g.large.search"
  instance_count         = 3
  zone_count             = 3
  volume_size_gb         = 100
  dedicated_master_count = 3
  dedicated_master_type  = "m7g.large.search"
}

redis = { enabled = true, node_type = "cache.t4g.medium", node_count = 2 }

# Strongly suggested for prod: a GPU model server (see README). Empty runs Ollama on CPU.
model_server_url = ""
ollama_size      = { cpu = 16384, memory = 65536 }

admin_email        = "admin@example.com"
virus_scan_enabled = true

log_retention_days          = 90
allow_destroy               = false
secret_recovery_window_days = 30
alarm_email                 = ""
