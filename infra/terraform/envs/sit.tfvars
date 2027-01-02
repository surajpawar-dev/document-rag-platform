# sit: like dev, with a little more room so integration runs and several testers don't wait on
# each other. Still Spot and single-zone data, and still removable.

environment    = "sit"
region         = "ap-south-1"
aws_account_id = ""

vpc_cidr           = "10.20.0.0/16"
az_count           = 2
single_nat_gateway = true

domain_name     = "" # like sit.groundly.example.com
route53_zone_id = ""
waf_enabled     = false

image_tag        = "sit"
services_enabled = false
use_spot         = true

service_sizes = {
  auth       = { cpu = 512, memory = 1024, min = 1, max = 1 }
  upload     = { cpu = 512, memory = 1024, min = 1, max = 2 }
  processing = { cpu = 1024, memory = 2048, min = 1, max = 2 }
  embedding  = { cpu = 1024, memory = 2048, min = 1, max = 2 }
  query      = { cpu = 512, memory = 1024, min = 1, max = 2 }
  ui         = { cpu = 256, memory = 512, min = 1, max = 1 }
}

postgres = {
  instance_class           = "db.t4g.small"
  allocated_storage_gb     = 20
  max_allocated_storage_gb = 100
  multi_az                 = false
  backup_retention_days    = 3
  deletion_protection      = false
  final_snapshot           = false
}

opensearch = {
  instance_type  = "t3.medium.search"
  instance_count = 1
  zone_count     = 1
  volume_size_gb = 20
}

redis = { enabled = false }

model_server_url = ""
ollama_size      = { cpu = 4096, memory = 16384 }

admin_email        = "admin@example.com"
virus_scan_enabled = true

log_retention_days          = 14
allow_destroy               = true
secret_recovery_window_days = 0
alarm_email                 = ""
