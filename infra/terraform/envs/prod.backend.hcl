# State of the prod environment. bucket is the one bootstrap/ made.
bucket       = "REPLACE_WITH_STATE_BUCKET"
key          = "groundly/prod/terraform.tfstate"
region       = "ap-south-1"
encrypt      = true
use_lockfile = true
