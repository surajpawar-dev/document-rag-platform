output "public_url" {
  description = "Address people open. HTTPS with a domain, otherwise the load balancer's HTTP name."
  value       = local.https ? "https://${var.domain_name}" : "http://${aws_lb.public.dns_name}"
}

output "ui_target_group_arn" {
  description = "Handed out only once a listener uses it, which ECS needs before it attaches a service."
  value       = aws_lb_target_group.ui.arn
  depends_on  = [aws_lb_listener.http, aws_lb_listener.https]
}

output "alb_dns_name" {
  value = aws_lb.public.dns_name
}

output "alb_arn_suffix" {
  value = aws_lb.public.arn_suffix
}

output "ui_target_group_arn_suffix" {
  value = aws_lb_target_group.ui.arn_suffix
}

output "certificate_validation_records" {
  description = "Add these at your DNS provider when the domain is not in Route 53."
  value = local.https && var.route53_zone_id == "" ? [
    for option in aws_acm_certificate.public[0].domain_validation_options : {
      name  = option.resource_record_name
      type  = option.resource_record_type
      value = option.resource_record_value
    }
  ] : []
}
