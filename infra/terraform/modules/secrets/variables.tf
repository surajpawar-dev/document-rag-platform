variable "environment" {
  description = "dev, sit, uat or prod."
  type        = string
}

variable "recovery_window_in_days" {
  description = "Days a deleted secret can still be restored. 0 deletes it at once."
  type        = number
}

variable "mail_enabled" {
  description = "Make the mail secret."
  type        = bool
}

variable "google_sign_in_enabled" {
  description = "Make the Google client secret."
  type        = bool
}

variable "slack_enabled" {
  description = "Make the Slack secret."
  type        = bool
}

variable "transcription_api_key_enabled" {
  description = "Make the transcription API key secret."
  type        = bool
}
