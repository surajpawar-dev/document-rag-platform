#!/usr/bin/env bash
# Asks for every value you still have to fill in for local work and saves the answers in .env,
# the one file Docker Compose reads. Answers you already gave are kept, so it is safe to run again.
#
#   scripts/setup-local.sh              go through everything that is still pending
#   scripts/setup-local.sh --check      only list what is pending, change nothing
#   scripts/setup-local.sh --group mail go through one group again (see --help for the names)
#
# .env is gitignored and written with owner-only permissions. Nothing here is ever committed.
# Cloud environments (sit, uat, prod) keep their values in AWS Secrets Manager instead; see
# infra/terraform/README.md.
set -euo pipefail

readonly ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
readonly ENV_FILE="${ENV_FILE:-${ROOT}/.env}"
readonly EXAMPLE_FILE="${ROOT}/.env.example"
readonly ALERT_CONFIG_REL="observability/alertmanager/alertmanager.local.yml"
readonly SETUP_GROUPS="accounts two-step mail google slack alerts grafana transcription"

# Values that ship in .env.example for convenience and must be replaced before real use.
readonly DEFAULT_ADMIN_PASSWORD="admin12345"
readonly DEFAULT_EMBEDDING_SECRET="local-embedding-secret"
readonly DEFAULT_UPLOAD_SECRET="local-upload-secret"

mode="ask"
only_group=""
pending_count=0

usage() {
  sed -n '2,11p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
  echo
  echo "Groups: ${SETUP_GROUPS}"
}

# ---------- reading and writing .env ----------

current_value() {
  local key="$1" line
  line="$(grep -E "^${key}=" "${ENV_FILE}" 2>/dev/null | tail -n 1 || true)"
  line="${line#*=}"
  if [[ "${line}" == \'*\' ]]; then
    line="${line:1:${#line}-2}"
  fi
  printf '%s' "${line}"
}

quote_value() {
  local value="$1"
  if [[ "${value}" =~ ^[A-Za-z0-9_./:@,+=-]*$ ]]; then
    printf '%s' "${value}"
  else
    printf "'%s'" "${value}"
  fi
}

set_value() {
  local key="$1" value="$2" quoted tmp
  if [[ "${value}" == *"'"* || "${value}" == *$'\n'* ]]; then
    echo "  A value with a single quote or a line break can't be saved for ${key}. Skipped." >&2
    return 1
  fi
  quoted="$(quote_value "${value}")"
  tmp="$(mktemp "${ENV_FILE}.XXXXXX")"
  if grep -qE "^${key}=" "${ENV_FILE}"; then
    NEW="${quoted}" awk -v key="${key}" '
      BEGIN { line = key "=" ENVIRON["NEW"] }
      $0 ~ "^" key "=" { if (!done) { print line; done = 1 }; next }
      { print }' "${ENV_FILE}" >"${tmp}"
  else
    cat "${ENV_FILE}" >"${tmp}"
    printf '%s=%s\n' "${key}" "${quoted}" >>"${tmp}"
  fi
  chmod 600 "${tmp}"
  mv "${tmp}" "${ENV_FILE}"
}

ensure_env_file() {
  if [[ ! -f "${ENV_FILE}" ]]; then
    cp "${EXAMPLE_FILE}" "${ENV_FILE}"
    echo "Created .env from .env.example."
  fi
  chmod 600 "${ENV_FILE}"
  if git -C "${ROOT}" rev-parse --is-inside-work-tree >/dev/null 2>&1 \
    && ! git -C "${ROOT}" check-ignore -q "${ENV_FILE}"; then
    echo "Stopping: ${ENV_FILE} is not gitignored, so real values could be committed." >&2
    exit 1
  fi
}

# ---------- asking ----------

random_key() {
  if command -v openssl >/dev/null 2>&1; then
    openssl rand -base64 "$1"
  else
    head -c "$1" /dev/urandom | base64
  fi
}

random_password() {
  random_key 24 | tr -d '/+=' | cut -c1-24
}

ask_yes_no() {
  local question="$1" default="$2" answer
  read -r -p "${question} [$([[ "${default}" == y ]] && echo Y/n || echo y/N)] " answer || answer=""
  answer="${answer:-${default}}"
  [[ "${answer}" =~ ^[Yy] ]]
}

# ask KEY "what it is" "where to get it" [secret] [pattern]
ask_value() {
  local key="$1" about="$2" where="$3" secret="${4:-}" pattern="${5:-}" shown value
  local current
  current="$(current_value "${key}")"
  echo
  echo "  ${key}: ${about}"
  [[ -n "${where}" ]] && echo "  Where: ${where}"
  if [[ -n "${current}" ]]; then
    shown="${current}"
    [[ "${secret}" == secret ]] && shown="(saved, hidden)"
    echo "  Now: ${shown}"
  fi
  while true; do
    if [[ "${secret}" == secret ]]; then
      read -r -s -p "  Value (Enter keeps the current one): " value || value=""
      echo
    else
      read -r -p "  Value (Enter keeps the current one): " value || value=""
    fi
    [[ -z "${value}" ]] && return 0
    if [[ -n "${pattern}" && ! "${value}" =~ ${pattern} ]]; then
      echo "  That doesn't look right for ${key}. Try again, or press Enter to skip."
      continue
    fi
    set_value "${key}" "${value}" && echo "  Saved."
    return 0
  done
}

# ---------- the groups ----------

# Each group has a pending check and an ask step. pending_* prints one line per missing value.

pending_accounts() {
  [[ "$(current_value AUTH_ADMIN_PASSWORD)" == "${DEFAULT_ADMIN_PASSWORD}" || -z "$(current_value AUTH_ADMIN_PASSWORD)" ]] \
    && echo "accounts | AUTH_ADMIN_PASSWORD | first admin password is still the sample one"
  [[ "$(current_value AUTH_EMBEDDING_CLIENT_SECRET)" == "${DEFAULT_EMBEDDING_SECRET}" ]] \
    && echo "accounts | AUTH_EMBEDDING_CLIENT_SECRET | still the sample service secret"
  [[ "$(current_value AUTH_UPLOAD_CLIENT_SECRET)" == "${DEFAULT_UPLOAD_SECRET}" ]] \
    && echo "accounts | AUTH_UPLOAD_CLIENT_SECRET | still the sample service secret"
  return 0
}

ask_accounts() {
  echo
  echo "== Admin account and service secrets"
  echo "  The admin account is made on the auth service's first start. Its password only changes"
  echo "  there after that, so set it before the first start or change it in Settings later."
  if ask_yes_no "  Make a new random admin password?" y; then
    local password
    password="$(random_password)"
    set_value AUTH_ADMIN_PASSWORD "${password}"
    echo "  Saved. Admin password: ${password}"
  else
    ask_value AUTH_ADMIN_PASSWORD "password of the first admin account" "" secret '^.{8,}$'
  fi
  if ask_yes_no "  Make new random secrets for the embedding and upload services?" y; then
    set_value AUTH_EMBEDDING_CLIENT_SECRET "$(random_password)"
    set_value AUTH_UPLOAD_CLIENT_SECRET "$(random_password)"
    echo "  Saved both. The services pick them up on the next docker compose up."
  fi
}

pending_two_step() {
  [[ -z "$(current_value AUTH_TWO_STEP_KEY)" ]] \
    && echo "two-step | AUTH_TWO_STEP_KEY | empty, so a key meant for one machine is used"
  return 0
}

ask_two_step() {
  echo
  echo "== Two-step sign-in key"
  echo "  Encrypts the two-step secrets of every account. Changing it later turns two-step off for"
  echo "  everyone who set it up, so make it once and keep it."
  if [[ -n "$(current_value AUTH_TWO_STEP_KEY)" ]]; then
    echo "  Already set. Left as it is."
    return 0
  fi
  if ask_yes_no "  Make a new key now?" y; then
    set_value AUTH_TWO_STEP_KEY "$(random_key 32)"
    echo "  Saved."
  fi
}

pending_mail() {
  [[ -z "$(current_value MAIL_HOST)" ]] \
    && echo "mail | MAIL_HOST, MAIL_USERNAME, MAIL_PASSWORD | optional: emails print to the log until set"
  return 0
}

ask_mail() {
  echo
  echo "== Email sending (password reset, email confirmation)"
  echo "  Optional for local work: without it, each email and its link print in the auth service log."
  echo "  Any SMTP server works: Gmail with an app password (smtp.gmail.com, port 587), Amazon SES,"
  echo "  Brevo, Mailgun, or a local catcher such as Mailpit (host.docker.internal, port 1025)."
  ask_yes_no "  Set up email sending now?" n || return 0
  ask_value MAIL_HOST "SMTP server name" "your mail provider's SMTP settings page" "" '^[A-Za-z0-9.-]+$'
  ask_value MAIL_PORT "SMTP port, usually 587" "" "" '^[0-9]{2,5}$'
  ask_value MAIL_USERNAME "SMTP user name" "your mail provider"
  ask_value MAIL_PASSWORD "SMTP password or app password" \
    "Gmail: myaccount.google.com > Security > App passwords; SES: SMTP credentials page" secret
  ask_value AUTH_MAIL_FROM "sender shown on the emails, like Groundly <no-reply@yourdomain.com>" \
    "an address your mail provider lets you send from"
  if [[ -n "$(current_value MAIL_HOST)" ]] \
    && ask_yes_no "  Make people confirm their email before they can sign in?" n; then
    set_value AUTH_EMAIL_CHECK_REQUIRED true
  fi
}

pending_google() {
  [[ -z "$(current_value GOOGLE_CLIENT_ID)" || -z "$(current_value GOOGLE_CLIENT_SECRET)" ]] \
    && echo "google | GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET | optional: Google sign-in is off"
  return 0
}

ask_google() {
  echo
  echo "== Sign in with Google"
  echo "  Optional. In Google Cloud Console > APIs & Services > Credentials, create an OAuth client of"
  echo "  type Web application, and add this under Authorized redirect URIs:"
  echo "    $(current_value GOOGLE_REDIRECT_URI)"
  ask_yes_no "  Set up Google sign-in now?" n || return 0
  ask_value GOOGLE_CLIENT_ID "OAuth client ID" "the client's page in Google Cloud Console" "" \
    '\.apps\.googleusercontent\.com$'
  ask_value GOOGLE_CLIENT_SECRET "OAuth client secret" "the same page" secret
}

pending_slack() {
  if [[ "$(current_value SLACK_ENABLED)" == "true" ]]; then
    local key
    for key in SLACK_SIGNING_SECRET SLACK_BOT_TOKEN SLACK_GROUNDLY_API_KEY; do
      [[ -z "$(current_value "${key}")" ]] && echo "slack | ${key} | needed because SLACK_ENABLED=true"
    done
  else
    echo "slack | SLACK_SIGNING_SECRET, SLACK_BOT_TOKEN, SLACK_GROUNDLY_API_KEY | optional: Slack app is off"
  fi
  return 0
}

ask_slack() {
  echo
  echo "== Slack app"
  echo "  Optional. Create the app at api.slack.com/apps as described under \"Slack app\" in the README."
  echo "  Slack must reach your machine, so locally you also need a tunnel such as ngrok."
  ask_yes_no "  Set up the Slack app now?" n || return 0
  ask_value SLACK_SIGNING_SECRET "signs Slack's requests" "your app > Basic Information > Signing Secret" secret
  ask_value SLACK_BOT_TOKEN "token the app posts with" "your app > OAuth & Permissions > Bot User OAuth Token" \
    secret '^xoxb-'
  ask_value SLACK_GROUNDLY_API_KEY "API key of the account the app answers as" \
    "sign in to the UI as that account > Settings > API keys" secret
  ask_value SLACK_APP_URL "public address Slack reaches, like your ngrok address" "" "" '^https://'
  set_value SLACK_ENABLED true
  echo "  Slack app turned on."
}

pending_alerts() {
  [[ ! -f "${ROOT}/${ALERT_CONFIG_REL}" ]] \
    && echo "alerts | Slack webhook | optional: alerts only show at localhost:9093"
  return 0
}

ask_alerts() {
  echo
  echo "== Alerts to Slack"
  echo "  Optional. Alerts from the observability profile go to a Slack channel through an incoming"
  echo "  webhook: api.slack.com/apps > your app > Incoming Webhooks > Add New Webhook."
  ask_yes_no "  Send alerts to Slack?" n || return 0
  local url channel
  read -r -s -p "  Webhook address (hidden): " url || url=""
  echo
  if [[ ! "${url}" =~ ^https://hooks\.slack\.com/ ]]; then
    echo "  That isn't a Slack webhook address. Skipped."
    return 0
  fi
  read -r -p "  Channel, like #groundly-alerts: " channel || channel=""
  channel="${channel:-#groundly-alerts}"
  umask 077
  cat >"${ROOT}/${ALERT_CONFIG_REL}" <<EOF
# Written by scripts/setup-local.sh. Gitignored: it holds your webhook address.
route:
  receiver: slack
  group_by: [alertname, instance, queue]
  group_wait: 30s
  group_interval: 5m
  repeat_interval: 4h

receivers:
  - name: slack
    slack_configs:
      - api_url: ${url}
        channel: "${channel}"
        send_resolved: true
EOF
  set_value ALERTMANAGER_CONFIG "./${ALERT_CONFIG_REL}"
  echo "  Saved. Restart with: docker compose --profile observability up -d alertmanager"
}

pending_grafana() {
  local password
  password="$(current_value GRAFANA_ADMIN_PASSWORD)"
  [[ -z "${password}" || "${password}" == admin ]] \
    && echo "grafana | GRAFANA_ADMIN_PASSWORD | optional: still admin/admin"
  return 0
}

ask_grafana() {
  echo
  echo "== Grafana password"
  ask_yes_no "  Make a random Grafana admin password?" y || return 0
  local password
  password="$(random_password)"
  set_value GRAFANA_ADMIN_PASSWORD "${password}"
  echo "  Saved. Grafana admin password: ${password}"
}

pending_transcription() {
  [[ "$(current_value TRANSCRIPTION_ENABLED)" != "true" ]] \
    && echo "transcription | TRANSCRIPTION_BASE_URL | optional: spoken questions use the browser"
  return 0
}

ask_transcription() {
  echo
  echo "== Server-side transcription of spoken questions"
  echo "  Optional. The browser's own speech recognition is used until this is on. Needs any"
  echo "  OpenAI-compatible transcription server, such as faster-whisper-server on your machine."
  ask_yes_no "  Turn it on now?" n || return 0
  ask_value TRANSCRIPTION_BASE_URL "address of the transcription server" \
    "for a server on your machine: http://host.docker.internal:8000" "" '^https?://'
  set_value TRANSCRIPTION_ENABLED true
  echo "  Turned on."
}

trim() {
  local text="$1"
  text="${text#"${text%%[![:space:]]*}"}"
  printf '%s' "${text%"${text##*[![:space:]]}"}"
}

group_fn() {
  printf '%s' "${1//-/_}"
}

# ---------- main ----------

while [[ $# -gt 0 ]]; do
  case "$1" in
    --check) mode="check" ;;
    --group)
      only_group="${2:-}"
      shift
      if [[ " ${SETUP_GROUPS} " != *" ${only_group} "* ]]; then
        echo "Unknown group '${only_group}'. Groups: ${SETUP_GROUPS}" >&2
        exit 1
      fi
      ;;
    -h | --help) usage; exit 0 ;;
    *) usage >&2; exit 1 ;;
  esac
  shift
done

ensure_env_file

list_pending() {
  local group lines
  for group in ${SETUP_GROUPS}; do
    lines="$("pending_$(group_fn "${group}")")"
    [[ -z "${lines}" ]] && continue
    while IFS='|' read -r name keys note; do
      printf '  %-14s %-62s %s\n' "$(trim "${name}")" "$(trim "${keys}")" "$(trim "${note}")"
      pending_count=$((pending_count + 1))
    done <<<"${lines}"
  done
}

if [[ "${mode}" == check ]]; then
  echo "Still pending in .env:"
  list_pending
  [[ "${pending_count}" -eq 0 ]] && echo "  Nothing. Everything is filled in."
  echo
  echo "AWS keys are not needed locally: the services use LocalStack."
  exit 0
fi

echo "Local setup for Groundly. Answers go to .env. Press Enter to skip anything optional."
if [[ -n "${only_group}" ]]; then
  "ask_$(group_fn "${only_group}")"
else
  for group in ${SETUP_GROUPS}; do
    if [[ -n "$("pending_$(group_fn "${group}")")" ]]; then
      "ask_$(group_fn "${group}")"
    fi
  done
fi

echo
echo "Still pending (all optional unless marked needed):"
list_pending
[[ "${pending_count}" -eq 0 ]] && echo "  Nothing. Everything is filled in."
echo
echo "Start or restart with: docker compose up -d"
