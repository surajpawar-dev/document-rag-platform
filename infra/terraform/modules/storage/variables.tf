variable "name" {
  description = "Name prefix, like groundly-dev."
  type        = string
}

variable "environment" {
  description = "dev, sit, uat or prod."
  type        = string
}

variable "config_source_dir" {
  description = "Folder with this environment's settings files (config/s3/<env>)."
  type        = string
}

variable "allowed_origins" {
  description = "Browser origins that may upload straight to the document bucket."
  type        = list(string)
}

variable "allow_destroy" {
  description = "Let terraform destroy delete buckets that still hold files."
  type        = bool
}

variable "documents_versioning" {
  description = "Keep earlier versions of documents, so a deleted file can be brought back."
  type        = bool
}

variable "deleted_document_retention_days" {
  description = "Days an earlier or deleted version of a document is kept."
  type        = number
}

variable "queue_visibility_timeout_seconds" {
  description = "Time a service has to finish a message before another copy gets it."
  type        = number
}

variable "queue_max_receive_count" {
  description = "Tries before a message moves to its dead-letter queue."
  type        = number
}
