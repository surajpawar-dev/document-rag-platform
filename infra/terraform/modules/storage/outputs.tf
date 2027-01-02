output "documents_bucket" {
  value = aws_s3_bucket.documents.bucket
}

output "documents_bucket_arn" {
  value = aws_s3_bucket.documents.arn
}

output "config_bucket" {
  value = aws_s3_bucket.config.bucket
}

output "config_bucket_arn" {
  value = aws_s3_bucket.config.arn
}

output "queue_urls" {
  description = "Queue URL by short name, like document-ready."
  value       = { for key, queue in aws_sqs_queue.main : key => queue.url }
}

output "queue_arns" {
  value = { for key, queue in aws_sqs_queue.main : key => queue.arn }
}

output "queue_names" {
  value = { for key, queue in aws_sqs_queue.main : key => queue.name }
}

output "dead_letter_queue_arns" {
  value = { for key, queue in aws_sqs_queue.dead_letter : key => queue.arn }
}

output "dead_letter_queue_names" {
  value = { for key, queue in aws_sqs_queue.dead_letter : key => queue.name }
}
