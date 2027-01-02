# uat: the same shape as prod at a smaller size, so what passes here behaves the same in prod.
# Data over two zones, no Spot, firewall on, protected from deletion, pinned image builds.

environment    = "uat"
region         = "ap-south-1"
aws_account_id = ""

vpc_cidr           = "10.30.0.0/16"
az_count           = 2
single_nat_gateway = true

domain_name     = "" # like uat.groundly.example.com
route53_zone_id = ""
waf_enabled     = true

image_tag        = "uat" # pin one build for a test cycle, like uat-57
services_enabled = false
use_spot         = false

service_sizes = {
  auth       = { cpu = 512, memory = 1024, min = 1, max = 2 }
  upload     = { cpu = 512, memory = 1024, min = 1, max = 3 }
  processing = { cpu = 1024, memory = 2048, min = 1, max = 3 }
  embedding  = { cpu = 1024, memory = 2048, min = 1, max = 3 }
  query      = { cpu = 1024, memory = 2048, min = 1, max = 3 }
  ui         = { cpu = 256, memory = 512, min = 1, max = 2 }
}

postgres = {
  instance_class           = "db.t4g.medium"
  allocated_storage_gb     = 50
  max_allocated_storage_gb = 200
  multi_az                 = false
  backup_retention_days    = 7
  deletion_protection      = true
  final_snapshot           = true
}

opensearch = {
  instance_type  = "m7g.large.search"
  instance_count = 2
  zone_count     = 2
  volume_size_gb = 50
}

redis = { enabled = true, node_type = "cache.t4g.small", node_count = 1 }

# A GPU model server gives answers in seconds instead of a minute; see README.
model_server_url = ""
ollama_size      = { cpu = 8192, memory = 32768 }

admin_email        = "admin@example.com"
virus_scan_enabled = true

log_retention_days          = 30
allow_destroy               = false
secret_recovery_window_days = 7
alarm_email                 = ""
