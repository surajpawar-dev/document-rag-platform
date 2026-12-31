#!/usr/bin/env bash
# Uploads the settings files of one environment to the settings bucket.
#
#   scripts/push-config.sh <dev|sit|uat|prod> [bucket]
#
# The bucket defaults to $CONFIG_BUCKET, then rag-platform-config. Set AWS_ENDPOINT_URL to use
# LocalStack (for example http://localhost:4566); the bucket is then created when it is missing.
# Files go up as application/x-yaml, the type the services need to read them.
set -euo pipefail

readonly ENVIRONMENTS="dev sit uat prod"
readonly CONTENT_TYPE="application/x-yaml"

env_name="${1:-}"
bucket="${2:-${CONFIG_BUCKET:-rag-platform-config}}"
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
source_dir="${root}/config/s3/${env_name}"

if [[ " ${ENVIRONMENTS} " != *" ${env_name} "* ]]; then
  echo "Usage: $0 <dev|sit|uat|prod> [bucket]" >&2
  exit 1
fi
if [[ ! -d "${source_dir}" ]]; then
  echo "No settings folder at ${source_dir}" >&2
  exit 1
fi

aws_args=()
if [[ -n "${AWS_ENDPOINT_URL:-}" ]]; then
  aws_args+=(--endpoint-url "${AWS_ENDPOINT_URL}")
  if ! aws "${aws_args[@]}" s3api head-bucket --bucket "${bucket}" >/dev/null 2>&1; then
    aws "${aws_args[@]}" s3 mb "s3://${bucket}"
  fi
fi

for file in "${source_dir}"/*.yml; do
  aws "${aws_args[@]}" s3 cp "${file}" "s3://${bucket}/${env_name}/$(basename "${file}")" \
    --content-type "${CONTENT_TYPE}"
done
echo "Uploaded ${env_name} settings to s3://${bucket}/${env_name}/"
