variable "name" {
  description = "Name prefix, like groundly-dev."
  type        = string
}

variable "vpc_id" {
  type = string
}

variable "public_subnet_ids" {
  type = list(string)
}

variable "alb_security_group_id" {
  type = string
}

variable "domain_name" {
  description = "Public name, like dev.groundly.example.com. Empty serves plain HTTP on the load balancer's own name."
  type        = string
}

variable "route53_zone_id" {
  description = "Route 53 hosted zone of the domain. Empty if your DNS is elsewhere."
  type        = string
}

variable "alb_deletion_protection" {
  description = "Stop the load balancer from being deleted by mistake."
  type        = bool
}

variable "waf" {
  description = "Web firewall in front of the load balancer."
  type = object({
    enabled                = bool
    requests_per_5_minutes = number
  })
}
