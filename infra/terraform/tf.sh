#!/usr/bin/env bash
# One command per environment, so the right settings and state always go together.
#
#   infra/terraform/tf.sh <env> init               connect to this environment's state
#   infra/terraform/tf.sh <env> plan               show what would change
#   infra/terraform/tf.sh <env> apply              make the changes (asks first)
#   infra/terraform/tf.sh <env> secrets            fill in the secrets still set to REPLACE_ME
#   infra/terraform/tf.sh <env> setup-databases    create the database users and databases once
#   infra/terraform/tf.sh <env> output             show addresses, buckets and queues
#   infra/terraform/tf.sh <env> destroy            remove the environment (asks first)
#
# <env> is dev, sit, uat or prod. Extra arguments go straight to terraform, for example
#   infra/terraform/tf.sh dev plan -target=module.storage
set -euo pipefail

readonly DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
readonly ENVIRONMENTS="dev sit uat prod"

env_name="${1:-}"
action="${2:-}"
if [[ " ${ENVIRONMENTS} " != *" ${env_name} "* || -z "${action}" ]]; then
  sed -n '2,13p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
  exit 1
fi
shift 2

readonly VARS="${DIR}/envs/${env_name}.tfvars"
readonly BACKEND="${DIR}/envs/${env_name}.backend.hcl"
# Each environment keeps its own working folder, so switching never mixes up state.
export TF_DATA_DIR="${DIR}/.terraform-${env_name}"

tf() {
  terraform -chdir="${DIR}" "$@"
}

region() {
  sed -n 's/^region *= *"\(.*\)".*/\1/p' "${VARS}"
}

fill_secrets() {
  local names arn value
  names="$(tf output -json secrets_to_fill | python3 -c 'import json,sys; [print(k) for k in json.load(sys.stdin)]')"
  for name in ${names}; do
    arn="$(tf output -json secret_arns | python3 -c "import json,sys; print(json.load(sys.stdin)['${name}'])")"
    value="$(aws secretsmanager get-secret-value --region "$(region)" --secret-id "${arn}" \
      --query SecretString --output text)"
    if [[ "${value}" != *REPLACE_ME* ]]; then
      echo "${name}: already filled in"
      continue
    fi
    echo
    echo "${name}: $(tf output -json secrets_to_fill | python3 -c "import json,sys; print(json.load(sys.stdin)['${name}'])")"
    case "${name}" in
      jwt-private-key)
        if command -v openssl >/dev/null && read -r -p "  Make a new key now? [Y/n] " answer && [[ ! "${answer}" =~ ^[Nn] ]]; then
          value="$(openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 2>/dev/null)"
        else
          read -r -p "  Path to the PEM file (Enter skips): " path
          [[ -z "${path}" ]] && continue
          value="$(cat "${path}")"
        fi
        ;;
      two-step-key)
        if read -r -p "  Make a new key now? [Y/n] " answer && [[ ! "${answer}" =~ ^[Nn] ]]; then
          value="$(openssl rand -base64 32)"
        else
          read -r -s -p "  Key (hidden, Enter skips): " value
          echo
          [[ -z "${value}" ]] && continue
        fi
        ;;
      registry-credentials | mail)
        read -r -p "  User name (Enter skips): " user
        [[ -z "${user}" ]] && continue
        read -r -s -p "  Password or token (hidden): " secret
        echo
        value="$(USER_NAME="${user}" SECRET="${secret}" python3 -c \
          'import json,os; print(json.dumps({"username": os.environ["USER_NAME"], "password": os.environ["SECRET"]}))')"
        ;;
      slack)
        read -r -s -p "  Signing secret (hidden, Enter skips): " signing
        echo
        [[ -z "${signing}" ]] && continue
        read -r -s -p "  Bot token (hidden): " bot
        echo
        read -r -s -p "  Groundly API key the app answers with (hidden): " key
        echo
        value="$(A="${signing}" B="${bot}" C="${key}" python3 -c \
          'import json,os; print(json.dumps({"signing_secret": os.environ["A"], "bot_token": os.environ["B"], "api_key": os.environ["C"]}))')"
        ;;
      *)
        read -r -s -p "  Value (hidden, Enter skips): " value
        echo
        [[ -z "${value}" ]] && continue
        ;;
    esac
    aws secretsmanager put-secret-value --region "$(region)" --secret-id "${arn}" \
      --secret-string "${value}" >/dev/null
    echo "  Saved."
  done
  echo
  echo "Containers read secrets when they start. Restart a service after changing one:"
  echo "  aws ecs update-service --cluster groundly-${env_name} --service <name> --force-new-deployment"
}

setup_databases() {
  local cluster task subnets group task_arn code
  cluster="$(tf output -raw cluster_name)"
  task="$(tf output -raw database_setup_task_definition)"
  subnets="$(tf output -json private_subnet_ids | python3 -c 'import json,sys; print(",".join(json.load(sys.stdin)))')"
  group="$(tf output -raw services_security_group_id)"
  echo "Starting the database setup task in ${cluster}..."
  task_arn="$(aws ecs run-task --region "$(region)" --cluster "${cluster}" --launch-type FARGATE \
    --task-definition "${task}" \
    --network-configuration "awsvpcConfiguration={subnets=[${subnets}],securityGroups=[${group}],assignPublicIp=DISABLED}" \
    --query 'tasks[0].taskArn' --output text)"
  aws ecs wait tasks-stopped --region "$(region)" --cluster "${cluster}" --tasks "${task_arn}"
  code="$(aws ecs describe-tasks --region "$(region)" --cluster "${cluster}" --tasks "${task_arn}" \
    --query 'tasks[0].containers[0].exitCode' --output text)"
  if [[ "${code}" == "0" ]]; then
    echo "Databases ready."
  else
    echo "The setup task ended with code ${code}. Its log is in /ecs/groundly-${env_name}/database-setup." >&2
    exit 1
  fi
}

case "${action}" in
  init) tf init -backend-config="${BACKEND}" -reconfigure "$@" ;;
  plan) tf plan -var-file="${VARS}" "$@" ;;
  apply) tf apply -var-file="${VARS}" "$@" ;;
  destroy) tf destroy -var-file="${VARS}" "$@" ;;
  output) tf output "$@" ;;
  secrets) fill_secrets ;;
  setup-databases) setup_databases ;;
  *) tf "${action}" "$@" ;;
esac
