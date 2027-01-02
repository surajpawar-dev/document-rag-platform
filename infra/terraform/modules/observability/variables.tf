variable "name" {
  type = string
}

variable "alarm_email" {
  description = "Address that gets every alarm. Empty sends them nowhere until you subscribe one."
  type        = string
}

variable "alb_arn_suffix" {
  type = string
}

variable "ui_target_group_arn_suffix" {
  type = string
}

variable "cluster_name" {
  type = string
}

variable "service_names" {
  description = "ECS service name by short name."
  type        = map(string)
}

variable "queue_names" {
  type = map(string)
}

variable "dead_letter_queue_names" {
  type = map(string)
}

variable "postgres_identifier" {
  type = string
}

variable "opensearch_domain_name" {
  type = string
}

variable "server_error_threshold" {
  description = "5xx answers in 5 minutes before the alarm fires."
  type        = number
}

variable "slow_response_seconds" {
  description = "p95 response time that counts as slow. Answers stream, so keep it generous."
  type        = number
}

variable "queue_backlog_threshold" {
  type = number
}
