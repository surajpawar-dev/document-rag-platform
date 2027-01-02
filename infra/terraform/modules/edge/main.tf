# Public entry point: the load balancer, its HTTPS certificate and DNS name when a domain is set,
# and a web firewall where it is turned on. The UI service joins the target group.

locals {
  https = var.domain_name != ""
}

resource "aws_lb" "public" {
  name                       = var.name
  load_balancer_type         = "application"
  internal                   = false
  subnets                    = var.public_subnet_ids
  security_groups            = [var.alb_security_group_id]
  drop_invalid_header_fields = true
  # Live document status is a long-lived stream, so idle connections stay open for 5 minutes.
  idle_timeout               = 300
  enable_deletion_protection = var.alb_deletion_protection
}

resource "aws_lb_target_group" "ui" {
  name                 = "${var.name}-ui"
  port                 = 80
  protocol             = "HTTP"
  target_type          = "ip"
  vpc_id               = var.vpc_id
  deregistration_delay = 30

  health_check {
    path                = "/"
    matcher             = "200"
    interval            = 15
    healthy_threshold   = 2
    unhealthy_threshold = 3
  }
}

# ---------- certificate and DNS (only with a domain) ----------

resource "aws_acm_certificate" "public" {
  count             = local.https ? 1 : 0
  domain_name       = var.domain_name
  validation_method = "DNS"

  lifecycle {
    create_before_destroy = true
  }
}

# One name, so one validation record. Built from the domain itself so the count is known at plan.
resource "aws_route53_record" "certificate_validation" {
  count           = local.https && var.route53_zone_id != "" ? 1 : 0
  zone_id         = var.route53_zone_id
  name            = tolist(aws_acm_certificate.public[0].domain_validation_options)[0].resource_record_name
  type            = tolist(aws_acm_certificate.public[0].domain_validation_options)[0].resource_record_type
  records         = [tolist(aws_acm_certificate.public[0].domain_validation_options)[0].resource_record_value]
  ttl             = 300
  allow_overwrite = true
}

# With a Route 53 zone, Terraform waits until the certificate is issued. Without one, add the
# validation record shown in the ACM console at your DNS provider, then apply again.
resource "aws_acm_certificate_validation" "public" {
  count                   = local.https && var.route53_zone_id != "" ? 1 : 0
  certificate_arn         = aws_acm_certificate.public[0].arn
  validation_record_fqdns = aws_route53_record.certificate_validation[*].fqdn
}

resource "aws_route53_record" "public" {
  count   = local.https && var.route53_zone_id != "" ? 1 : 0
  zone_id = var.route53_zone_id
  name    = var.domain_name
  type    = "A"
  alias {
    name                   = aws_lb.public.dns_name
    zone_id                = aws_lb.public.zone_id
    evaluate_target_health = true
  }
}

# ---------- listeners ----------

resource "aws_lb_listener" "http" {
  load_balancer_arn = aws_lb.public.arn
  port              = 80
  protocol          = "HTTP"

  default_action {
    type             = local.https ? "redirect" : "forward"
    target_group_arn = local.https ? null : aws_lb_target_group.ui.arn

    dynamic "redirect" {
      for_each = local.https ? [1] : []
      content {
        port        = "443"
        protocol    = "HTTPS"
        status_code = "HTTP_301"
      }
    }
  }
}

resource "aws_lb_listener" "https" {
  count             = local.https ? 1 : 0
  load_balancer_arn = aws_lb.public.arn
  port              = 443
  protocol          = "HTTPS"
  ssl_policy        = "ELBSecurityPolicy-TLS13-1-2-2021-06"
  certificate_arn = (var.route53_zone_id != ""
    ? aws_acm_certificate_validation.public[0].certificate_arn
  : aws_acm_certificate.public[0].arn)

  default_action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.ui.arn
  }
}

# ---------- web firewall ----------

resource "aws_wafv2_web_acl" "public" {
  count = var.waf.enabled ? 1 : 0
  name  = var.name
  scope = "REGIONAL"

  default_action {
    allow {}
  }

  # Common attacks, known bad inputs and bad IP addresses, as AWS keeps them up to date.
  dynamic "rule" {
    for_each = {
      AWSManagedRulesCommonRuleSet          = 10
      AWSManagedRulesKnownBadInputsRuleSet  = 20
      AWSManagedRulesAmazonIpReputationList = 30
    }
    content {
      name     = rule.key
      priority = rule.value
      override_action {
        none {}
      }
      statement {
        managed_rule_group_statement {
          vendor_name = "AWS"
          name        = rule.key

          # Uploads are larger than the common rule set's 8 KB body limit, so that one check only
          # counts instead of blocking. The services check upload size themselves.
          dynamic "rule_action_override" {
            for_each = rule.key == "AWSManagedRulesCommonRuleSet" ? ["SizeRestrictions_BODY"] : []
            content {
              name = rule_action_override.value
              action_to_use {
                count {}
              }
            }
          }
        }
      }
      visibility_config {
        cloudwatch_metrics_enabled = true
        metric_name                = rule.key
        sampled_requests_enabled   = true
      }
    }
  }

  # Requests from one address over 5 minutes before it is blocked for a while.
  rule {
    name     = "RateLimitPerAddress"
    priority = 40
    action {
      block {}
    }
    statement {
      rate_based_statement {
        limit              = var.waf.requests_per_5_minutes
        aggregate_key_type = "IP"
      }
    }
    visibility_config {
      cloudwatch_metrics_enabled = true
      metric_name                = "RateLimitPerAddress"
      sampled_requests_enabled   = true
    }
  }

  visibility_config {
    cloudwatch_metrics_enabled = true
    metric_name                = var.name
    sampled_requests_enabled   = true
  }
}

resource "aws_wafv2_web_acl_association" "public" {
  count        = var.waf.enabled ? 1 : 0
  resource_arn = aws_lb.public.arn
  web_acl_arn  = aws_wafv2_web_acl.public[0].arn
}
