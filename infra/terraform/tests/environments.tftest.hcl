# Plans an environment against a stand-in AWS provider, so a mistake in the code or in one
# envs/<env>.tfvars shows up without an AWS account or any cost:
#   cd infra/terraform && terraform init -backend=false
#   for env in dev sit uat prod; do terraform test -var-file=envs/$env.tfvars; done

mock_provider "aws" {
  mock_data "aws_availability_zones" {
    defaults = {
      names = ["ap-south-1a", "ap-south-1b", "ap-south-1c"]
    }
  }

  mock_data "aws_caller_identity" {
    defaults = {
      account_id = "123456789012"
    }
  }

  mock_data "aws_iam_policy_document" {
    defaults = {
      json = "{\"Version\":\"2012-10-17\",\"Statement\":[]}"
    }
  }

  mock_data "aws_secretsmanager_random_password" {
    defaults = {
      random_password = "Example-Password-123"
    }
  }

  mock_resource "aws_db_instance" {
    defaults = {
      address = "groundly.example.ap-south-1.rds.amazonaws.com"
      port    = 5432
      master_user_secret = [{
        secret_arn    = "arn:aws:secretsmanager:ap-south-1:123456789012:secret:rds-admin"
        kms_key_id    = "alias/aws/secretsmanager"
        secret_status = "active"
      }]
    }
  }

  mock_resource "aws_lb" {
    defaults = {
      arn      = "arn:aws:elasticloadbalancing:ap-south-1:123456789012:loadbalancer/app/example/1"
      dns_name = "groundly-example.ap-south-1.elb.amazonaws.com"
    }
  }

  mock_resource "aws_acm_certificate_validation" {
    defaults = {
      certificate_arn = "arn:aws:acm:ap-south-1:123456789012:certificate/example"
    }
  }

  mock_resource "aws_acm_certificate" {
    defaults = {
      arn = "arn:aws:acm:ap-south-1:123456789012:certificate/example"
      domain_validation_options = [{
        domain_name           = "groundly.example.com"
        resource_record_name  = "_x.groundly.example.com."
        resource_record_type  = "CNAME"
        resource_record_value = "_y.acm-validations.aws."
      }]
    }
  }
  mock_resource "aws_iam_role" {
    defaults = {
      arn = "arn:aws:iam:ap-south-1:123456789012:role/example"
    }
  }

  mock_resource "aws_secretsmanager_secret" {
    defaults = {
      arn = "arn:aws:secretsmanager:ap-south-1:123456789012:secret:example"
    }
  }

  mock_resource "aws_sqs_queue" {
    defaults = {
      arn = "arn:aws:sqs:ap-south-1:123456789012:example"
    }
  }

  mock_resource "aws_s3_bucket" {
    defaults = {
      arn = "arn:aws:s3:::example"
    }
  }

  mock_resource "aws_lb_target_group" {
    defaults = {
      arn = "arn:aws:elasticloadbalancing:ap-south-1:123456789012:targetgroup/example/1"
    }
  }

  mock_resource "aws_efs_file_system" {
    defaults = {
      arn = "arn:aws:elasticfilesystem:ap-south-1:123456789012:file-system/fs-1"
    }
  }

  mock_resource "aws_service_discovery_http_namespace" {
    defaults = {
      arn = "arn:aws:servicediscovery:ap-south-1:123456789012:namespace/ns-1"
    }
  }

  mock_resource "aws_ecs_task_definition" {
    defaults = {
      arn = "arn:aws:ecs:ap-south-1:123456789012:task-definition/example:1"
    }
  }

  mock_resource "aws_ecs_cluster" {
    defaults = {
      arn = "arn:aws:ecs:ap-south-1:123456789012:cluster/example"
    }
  }

  mock_resource "aws_sns_topic" {
    defaults = {
      arn = "arn:aws:sns:ap-south-1:123456789012:example"
    }
  }

  mock_resource "aws_wafv2_web_acl" {
    defaults = {
      arn = "arn:aws:wafv2:ap-south-1:123456789012:regional/webacl/example/1"
    }
  }

  mock_resource "aws_lb_listener" {
    defaults = {
      arn = "arn:aws:elasticloadbalancing:ap-south-1:123456789012:listener/app/example/1/1"
    }
  }

}

run "plan" {
  command = plan

  assert {
    condition     = length(module.services.service_names) >= 6
    error_message = "Every service of the platform should be planned."
  }
}

# Everything turned on: a domain with HTTPS, running containers, mail, Google, Slack and
# transcription, built all the way through against the stand-in provider.
run "everything_on" {
  command = apply

  variables {
    services_enabled = true
    domain_name      = "groundly.example.com"
    route53_zone_id  = "Z0000000000EXAMPLE"
    mail             = { host = "smtp.example.com" }
    google_client_id = "example.apps.googleusercontent.com"
    slack_enabled    = true
    transcription    = { base_url = "https://transcribe.example.com", with_api_key = true }
  }

  assert {
    condition     = output.public_url == "https://groundly.example.com"
    error_message = "With a domain the platform should be served over HTTPS on it."
  }

  assert {
    condition     = contains(keys(output.secrets_to_fill), "slack") && contains(keys(output.secrets_to_fill), "mail")
    error_message = "Turning on Slack and mail should make their secrets."
  }
}
