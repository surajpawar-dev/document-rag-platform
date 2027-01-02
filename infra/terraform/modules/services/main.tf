# ECS Fargate cluster running every container of the platform, a public load balancer in front
# of the UI, and Service Connect so containers find each other by the same names as in Docker
# Compose (groundly-auth-service:8080 and so on). The UI's nginx proxies the APIs, so only the UI
# is behind the load balancer.

data "aws_caller_identity" "current" {}

locals {
  account_id = data.aws_caller_identity.current.account_id

  # The platform's own containers plus the optional ones this environment runs.
  extras = merge(
    var.ollama.enabled ? {
      ollama = {
        image        = var.ollama.image
        cpu          = var.ollama.cpu
        memory       = var.ollama.memory
        min          = 1
        max          = 1
        port         = 11434
        alias        = "ollama"
        public       = false
        private_pull = false
        environment  = { OLLAMA_HOST = "0.0.0.0:11434", OLLAMA_KEEP_ALIVE = "24h" }
        secrets      = {}
        policy_json  = ""
        health_check = []
        # Pulls both models on start; they stay on the EFS volume for the next start.
        entry_point = ["/bin/sh", "-c"]
        command = [join(" ", [
          "ollama serve & pid=$!;",
          "sleep 5;",
          "ollama pull ${var.ollama.embedding_model} && ollama pull ${var.ollama.llm_model};",
          "wait $pid",
        ])]
        efs = true
      }
    } : {},
    var.clamav.enabled ? {
      clamav = {
        image        = var.clamav.image
        cpu          = var.clamav.cpu
        memory       = var.clamav.memory
        min          = 1
        max          = 1
        port         = 3310
        alias        = "clamav"
        public       = false
        private_pull = false
        environment  = {}
        secrets      = {}
        policy_json  = ""
        health_check = []
        entry_point  = null
        command      = null
        efs          = false
      }
    } : {},
  )

  workloads = merge(
    { for key, svc in var.services : key => merge(svc, {
      private_pull = true
      entry_point  = null
      command      = null
      efs          = false
    }) },
    local.extras,
  )

  log_group = { for key, _ in local.workloads : key => "/ecs/${var.name}/${key}" }
}

# ---------- cluster ----------

resource "aws_ecs_cluster" "this" {
  name = var.name

  setting {
    name  = "containerInsights"
    value = var.container_insights ? "enhanced" : "disabled"
  }

  service_connect_defaults {
    namespace = aws_service_discovery_http_namespace.this.arn
  }
}

resource "aws_ecs_cluster_capacity_providers" "this" {
  cluster_name       = aws_ecs_cluster.this.name
  capacity_providers = ["FARGATE", "FARGATE_SPOT"]

  default_capacity_provider_strategy {
    capacity_provider = var.use_spot ? "FARGATE_SPOT" : "FARGATE"
    weight            = 1
  }
}

resource "aws_service_discovery_http_namespace" "this" {
  name        = var.name
  description = "Service Connect names of ${var.name}"
}

resource "aws_cloudwatch_log_group" "workload" {
  for_each          = local.log_group
  name              = each.value
  retention_in_days = var.log_retention_days
}

# ---------- roles ----------

data "aws_iam_policy_document" "ecs_tasks_trust" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["ecs-tasks.amazonaws.com"]
    }
    condition {
      test     = "ArnLike"
      variable = "aws:SourceArn"
      values   = ["arn:aws:ecs:${var.region}:${local.account_id}:*"]
    }
  }
}

# Used by ECS itself to pull images, write logs and read the secrets into the containers.
resource "aws_iam_role" "execution" {
  name               = "${var.name}-ecs-execution"
  assume_role_policy = data.aws_iam_policy_document.ecs_tasks_trust.json
}

resource "aws_iam_role_policy_attachment" "execution" {
  role       = aws_iam_role.execution.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AmazonECSTaskExecutionRolePolicy"
}

data "aws_iam_policy_document" "execution_secrets" {
  statement {
    sid       = "ReadThisEnvironmentsSecrets"
    actions   = ["secretsmanager:GetSecretValue"]
    resources = var.secret_arns
  }
}

resource "aws_iam_role_policy" "execution_secrets" {
  name   = "read-secrets"
  role   = aws_iam_role.execution.id
  policy = data.aws_iam_policy_document.execution_secrets.json
}

# One role per container, with only what that service calls (see the root module's locals).
resource "aws_iam_role" "task" {
  for_each           = local.workloads
  name               = "${var.name}-${each.key}"
  assume_role_policy = data.aws_iam_policy_document.ecs_tasks_trust.json
}

data "aws_iam_policy_document" "execute_command" {
  statement {
    actions = [
      "ssmmessages:CreateControlChannel",
      "ssmmessages:CreateDataChannel",
      "ssmmessages:OpenControlChannel",
      "ssmmessages:OpenDataChannel",
    ]
    resources = ["*"]
  }
}

# Lets you open a shell in a running container (aws ecs execute-command) where it is turned on.
resource "aws_iam_role_policy" "execute_command" {
  for_each = { for key, w in local.workloads : key => w if var.enable_execute_command }
  name     = "execute-command"
  role     = aws_iam_role.task[each.key].id
  policy   = data.aws_iam_policy_document.execute_command.json
}

resource "aws_iam_role_policy" "task" {
  for_each = { for key, w in local.workloads : key => w if w.policy_json != "" }
  name     = "service-access"
  role     = aws_iam_role.task[each.key].id
  policy   = each.value.policy_json
}

# ---------- model storage (Ollama) ----------

resource "aws_efs_file_system" "models" {
  count            = var.ollama.enabled ? 1 : 0
  creation_token   = "${var.name}-models"
  encrypted        = true
  performance_mode = "generalPurpose"
  throughput_mode  = "elastic"
  tags             = { Name = "${var.name}-models" }
}

resource "aws_security_group" "efs" {
  count       = var.ollama.enabled ? 1 : 0
  name        = "${var.name}-efs"
  description = "Model storage, open to the services only"
  vpc_id      = var.vpc_id
  tags        = { Name = "${var.name}-efs" }
}

resource "aws_vpc_security_group_ingress_rule" "efs" {
  count                        = var.ollama.enabled ? 1 : 0
  security_group_id            = aws_security_group.efs[0].id
  referenced_security_group_id = var.services_security_group_id
  ip_protocol                  = "tcp"
  from_port                    = 2049
  to_port                      = 2049
}

resource "aws_efs_mount_target" "models" {
  count           = var.ollama.enabled ? length(var.private_subnet_ids) : 0
  file_system_id  = aws_efs_file_system.models[0].id
  subnet_id       = var.private_subnet_ids[count.index]
  security_groups = [aws_security_group.efs[0].id]
}

# ---------- tasks and services ----------

resource "aws_ecs_task_definition" "workload" {
  for_each                 = local.workloads
  family                   = "${var.name}-${each.key}"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = each.value.cpu
  memory                   = each.value.memory
  execution_role_arn       = aws_iam_role.execution.arn
  task_role_arn            = aws_iam_role.task[each.key].arn

  runtime_platform {
    operating_system_family = "LINUX"
    cpu_architecture        = "X86_64"
  }

  container_definitions = jsonencode([merge(
    {
      name      = each.key
      image     = each.value.image
      essential = true
      portMappings = [merge(
        { name = "http", containerPort = each.value.port, protocol = "tcp" },
        each.value.port == 3310 ? {} : { appProtocol = "http" },
      )]
      # {public_url} in a value becomes the platform's public address.
      environment = [for k, v in each.value.environment : { name = k, value = replace(v, "{public_url}", var.public_url) }]
      secrets     = [for k, v in each.value.secrets : { name = k, valueFrom = v }]
      logConfiguration = {
        logDriver = "awslogs"
        options = {
          awslogs-group         = local.log_group[each.key]
          awslogs-region        = var.region
          awslogs-stream-prefix = each.key
        }
      }
      stopTimeout = 60
    },
    each.value.private_pull ? { repositoryCredentials = { credentialsParameter = var.registry_credentials_arn } } : {},
    length(each.value.health_check) > 0 ? {
      healthCheck = {
        command     = each.value.health_check
        interval    = 30
        timeout     = 5
        retries     = 3
        startPeriod = 180
      }
    } : {},
    each.value.entry_point != null ? { entryPoint = each.value.entry_point } : {},
    each.value.command != null ? { command = each.value.command } : {},
    each.value.efs ? { mountPoints = [{ sourceVolume = "models", containerPath = "/root/.ollama" }] } : {},
  )])

  dynamic "volume" {
    for_each = each.value.efs ? [1] : []
    content {
      name = "models"
      efs_volume_configuration {
        file_system_id     = aws_efs_file_system.models[0].id
        transit_encryption = "ENABLED"
      }
    }
  }
}

resource "aws_ecs_service" "workload" {
  for_each        = local.workloads
  name            = each.key
  cluster         = aws_ecs_cluster.this.id
  task_definition = aws_ecs_task_definition.workload[each.key].arn
  # Starts at 0. The scaling target below sets the count, so nothing runs until
  # services_enabled is true, which leaves time to fill in the secrets first.
  desired_count                     = 0
  enable_execute_command            = var.enable_execute_command
  propagate_tags                    = "SERVICE"
  health_check_grace_period_seconds = each.value.public ? 180 : null

  capacity_provider_strategy {
    capacity_provider = var.use_spot ? "FARGATE_SPOT" : "FARGATE"
    weight            = 1
  }

  network_configuration {
    subnets          = var.private_subnet_ids
    security_groups  = [var.services_security_group_id]
    assign_public_ip = false
  }

  deployment_circuit_breaker {
    enable   = true
    rollback = true
  }

  deployment_minimum_healthy_percent = each.value.min > 1 ? 50 : 100
  deployment_maximum_percent         = 200

  service_connect_configuration {
    enabled   = true
    namespace = aws_service_discovery_http_namespace.this.arn

    dynamic "service" {
      for_each = each.value.alias != "" ? [1] : []
      content {
        port_name      = "http"
        discovery_name = each.key
        client_alias {
          port     = each.value.port
          dns_name = each.value.alias
        }
      }
    }

    log_configuration {
      log_driver = "awslogs"
      options = {
        awslogs-group         = local.log_group[each.key]
        awslogs-region        = var.region
        awslogs-stream-prefix = "service-connect"
      }
    }
  }

  dynamic "load_balancer" {
    for_each = each.value.public ? [1] : []
    content {
      target_group_arn = var.ui_target_group_arn
      container_name   = each.key
      container_port   = each.value.port
    }
  }

  # The scaling target owns desired_count; an apply must not undo it.
  lifecycle {
    ignore_changes = [desired_count]
  }

  depends_on = [aws_efs_mount_target.models]
}

# ---------- autoscaling ----------

# Every service gets a scaling target, which keeps its count between min and max (a fixed count
# when they are equal). Those with room to grow also follow CPU.
locals {
  counted = { for key, w in local.workloads : key => w if var.services_enabled }
  scaled  = { for key, w in local.counted : key => w if w.max > w.min }
}

resource "aws_appautoscaling_target" "workload" {
  for_each           = local.counted
  service_namespace  = "ecs"
  scalable_dimension = "ecs:service:DesiredCount"
  resource_id        = "service/${aws_ecs_cluster.this.name}/${aws_ecs_service.workload[each.key].name}"
  min_capacity       = each.value.min
  max_capacity       = each.value.max
}

resource "aws_appautoscaling_policy" "cpu" {
  for_each           = local.scaled
  name               = "${each.key}-cpu"
  policy_type        = "TargetTrackingScaling"
  service_namespace  = aws_appautoscaling_target.workload[each.key].service_namespace
  scalable_dimension = aws_appautoscaling_target.workload[each.key].scalable_dimension
  resource_id        = aws_appautoscaling_target.workload[each.key].resource_id

  target_tracking_scaling_policy_configuration {
    target_value       = 60
    scale_in_cooldown  = 300
    scale_out_cooldown = 60
    predefined_metric_specification {
      predefined_metric_type = "ECSServiceAverageCPUUtilization"
    }
  }
}

# ---------- database setup task ----------

# Run once after the first apply (infra/terraform/tf.sh <env> setup-databases). It creates the
# four database users and databases with the generated passwords. Safe to run again: it only
# creates what is missing and resets the passwords to the stored ones.
resource "aws_cloudwatch_log_group" "database_setup" {
  name              = "/ecs/${var.name}/database-setup"
  retention_in_days = var.log_retention_days
}

resource "aws_ecs_task_definition" "database_setup" {
  family                   = "${var.name}-database-setup"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = 256
  memory                   = 512
  execution_role_arn       = aws_iam_role.execution.arn

  container_definitions = jsonencode([{
    name        = "database-setup"
    image       = var.database_setup.image
    essential   = true
    entryPoint  = ["/bin/sh", "-c"]
    command     = [file("${path.module}/database-setup.sh")]
    environment = [for k, v in var.database_setup.environment : { name = k, value = v }]
    secrets     = [for k, v in var.database_setup.secrets : { name = k, valueFrom = v }]
    logConfiguration = {
      logDriver = "awslogs"
      options = {
        awslogs-group         = aws_cloudwatch_log_group.database_setup.name
        awslogs-region        = var.region
        awslogs-stream-prefix = "setup"
      }
    }
  }])
}
