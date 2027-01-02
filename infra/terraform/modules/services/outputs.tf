output "cluster_name" {
  value = aws_ecs_cluster.this.name
}

output "service_names" {
  value = { for key, service in aws_ecs_service.workload : key => service.name }
}

output "log_groups" {
  value = local.log_group
}

output "database_setup_task_definition" {
  value = aws_ecs_task_definition.database_setup.arn
}
