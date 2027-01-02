variable "name" {
  description = "Name prefix, like groundly-dev."
  type        = string
}

variable "region" {
  type = string
}

variable "vpc_id" {
  type = string
}

variable "private_subnet_ids" {
  type = list(string)
}

variable "services_security_group_id" {
  type = string
}

variable "public_url" {
  description = "Replaces {public_url} in environment values."
  type        = string
}

variable "ui_target_group_arn" {
  description = "Load balancer target group the public container joins."
  type        = string
}

variable "services" {
  description = "The platform's containers. alias is the Service Connect name others call; empty for the UI."
  type = map(object({
    image        = string
    cpu          = number
    memory       = number
    min          = number
    max          = number
    port         = number
    alias        = string
    public       = bool
    environment  = map(string)
    secrets      = map(string)
    policy_json  = string
    health_check = list(string)
  }))
}

variable "services_enabled" {
  description = "false keeps every count at 0, so the first apply can finish before the secrets are filled in."
  type        = bool
}

variable "registry_credentials_arn" {
  description = "Secret with the ghcr.io user and token the platform's images are pulled with."
  type        = string
}

variable "secret_arns" {
  description = "Every secret the containers read."
  type        = list(string)
}

variable "use_spot" {
  description = "Run on Fargate Spot, about 70% cheaper; a task can be stopped with two minutes' notice."
  type        = bool
}

variable "container_insights" {
  description = "Per-container CPU, memory and network metrics in CloudWatch (extra cost)."
  type        = bool
}

variable "enable_execute_command" {
  description = "Allow aws ecs execute-command into running containers."
  type        = bool
}

variable "log_retention_days" {
  type = number
}

variable "ollama" {
  description = "Run Ollama inside the cluster for the models. Off when you point the services at another model server."
  type = object({
    enabled         = bool
    image           = string
    cpu             = number
    memory          = number
    llm_model       = string
    embedding_model = string
  })
}

variable "clamav" {
  description = "Run the ClamAV virus scanner for uploads."
  type = object({
    enabled = bool
    image   = string
    cpu     = number
    memory  = number
  })
}

variable "database_setup" {
  description = "Image, settings and secrets of the one-off task that creates the databases."
  type = object({
    image       = string
    environment = map(string)
    secrets     = map(string)
  })
}
