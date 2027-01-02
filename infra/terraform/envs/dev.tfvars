# dev: the cheapest setup that still runs every part. One zone for the data, Spot containers,
# small instances, everything removable. Roughly the price of a couple of small servers.

environment    = "dev"
region         = "ap-south-1"
aws_account_id = "" # your AWS account ID, so an apply can't land in the wrong account

vpc_cidr           = "10.10.0.0/16"
az_count           = 2
single_nat_gateway = true

domain_name     = "" # like dev.groundly.example.com; empty serves HTTP on the load balancer's name
route53_zone_id = ""
waf_enabled     = false

image_tag        = "dev" # the latest dev build
services_enabled = false # set true once the secrets are filled in (see README)
use_spot         = true

service_sizes = {
  auth       = { cpu = 512, memory = 1024, min = 1, max = 1 }
  upload     = { cpu = 512, memory = 1024, min = 1, max = 1 }
  processing = { cpu = 1024, memory = 2048, min = 1, max = 1 }
  embedding  = { cpu = 512, memory = 1024, min = 1, max = 1 }
  query      = { cpu = 512, memory = 1024, min = 1, max = 1 }
  ui         = { cpu = 256, memory = 512, min = 1, max = 1 }
}

postgres = {
  instance_class           = "db.t4g.micro"
  allocated_storage_gb     = 20
  max_allocated_storage_gb = 50
  multi_az                 = false
  backup_retention_days    = 1
  deletion_protection      = false
  final_snapshot           = false
}

opensearch = {
  instance_type  = "t3.small.search"
  instance_count = 1
  zone_count     = 1
  volume_size_gb = 10
}

redis = { enabled = false }

model_server_url = "" # empty runs Ollama in the cluster on CPU: slow answers, fine for trying things
ollama_size      = { cpu = 4096, memory = 16384 }

admin_email        = "admin@example.com"
virus_scan_enabled = false

log_retention_days          = 7
allow_destroy               = true
secret_recovery_window_days = 0
alarm_email                 = ""
