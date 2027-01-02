#!/bin/sh
# Takes one backup: a pg_dump of every database in BACKUP_DATABASES and an OpenSearch snapshot,
# in BACKUP_DIR/<time>, copied to S3 when BACKUP_S3_BUCKET is set. Older backups past
# BACKUP_KEEP_DAYS are removed. Prints the backup's name, such as 20270102T021500Z.
set -eu

: "${BACKUP_DIR:=/backups}"
: "${BACKUP_DATABASES:?Set BACKUP_DATABASES to name=host:port:database:user:password entries}"
: "${BACKUP_KEEP_DAYS:=14}"
: "${OPENSEARCH_URL:=}"
: "${OPENSEARCH_REPOSITORY:=groundly}"
: "${OPENSEARCH_SNAPSHOT_PATH:=/snapshots}"
: "${BACKUP_S3_BUCKET:=}"
: "${BACKUP_S3_PREFIX:=groundly-backups}"
: "${AWS_S3_ENDPOINT:=}"
: "${PUSHGATEWAY_URL:=}"

log() { echo "$(date -u +%H:%M:%S) backup: $*" >&2; }

# Pushes the time of this success or failure, so an alert fires when backups stop. Never fails the
# backup itself, since the metrics stack may not be running.
report() {
    [ -n "$PUSHGATEWAY_URL" ] || return 0
    metric="groundly_backup_last_$1_timestamp_seconds"
    printf '# TYPE %s gauge\n%s %s\n' "$metric" "$metric" "$(date +%s)" \
        | curl -fsS --max-time 10 --data-binary @- "$PUSHGATEWAY_URL/metrics/job/groundly-backup" \
            >/dev/null 2>&1 || log "could not report the $1 to $PUSHGATEWAY_URL"
}
trap 'status=$?; [ "$status" -eq 0 ] || report failure' EXIT

name=$(date -u +%Y%m%dT%H%M%SZ)
target="$BACKUP_DIR/$name"
mkdir -p "$target"

for entry in $BACKUP_DATABASES; do
    label=${entry%%=*}
    IFS=: read -r host port database user password <<EOT
${entry#*=}
EOT
    log "dumping $label ($database on $host)"
    PGPASSWORD="$password" pg_dump --host "$host" --port "$port" --username "$user" \
        --dbname "$database" --format custom --no-owner --file "$target/$label.dump"
done

if [ -n "$OPENSEARCH_URL" ]; then
    log "snapshotting OpenSearch"
    # A new Docker volume belongs to root, and OpenSearch runs as user 1000, so hand it over once.
    if [ -d "$OPENSEARCH_SNAPSHOT_PATH" ] && [ "$(id -u)" = 0 ]; then
        chown "${OPENSEARCH_UID:-1000}:${OPENSEARCH_UID:-1000}" "$OPENSEARCH_SNAPSHOT_PATH"
    fi
    curl -fsS -X PUT "$OPENSEARCH_URL/_snapshot/$OPENSEARCH_REPOSITORY" \
        -H 'Content-Type: application/json' \
        -d "{\"type\":\"fs\",\"settings\":{\"location\":\"$OPENSEARCH_SNAPSHOT_PATH\"}}" >/dev/null
    curl -fsS -X PUT \
        "$OPENSEARCH_URL/_snapshot/$OPENSEARCH_REPOSITORY/$(echo "$name" | tr 'A-Z' 'a-z')?wait_for_completion=true" \
        -H 'Content-Type: application/json' \
        -d '{"indices":"*,-.*,-top_queries-*","include_global_state":false}' >"$target/opensearch-snapshot.json"
    grep -q '"state":"SUCCESS"' "$target/opensearch-snapshot.json" \
        || { log "the OpenSearch snapshot did not succeed"; cat "$target/opensearch-snapshot.json" >&2; exit 1; }
fi

(cd "$target" && sha256sum ./* > SHA256SUMS)

if [ -n "$BACKUP_S3_BUCKET" ]; then
    endpoint=""
    [ -n "$AWS_S3_ENDPOINT" ] && endpoint="--endpoint-url $AWS_S3_ENDPOINT"
    log "copying to s3://$BACKUP_S3_BUCKET/$BACKUP_S3_PREFIX/$name"
    # shellcheck disable=SC2086
    aws $endpoint s3 sync --only-show-errors "$target" "s3://$BACKUP_S3_BUCKET/$BACKUP_S3_PREFIX/$name"
    if [ -n "$OPENSEARCH_URL" ] && [ -d "$OPENSEARCH_SNAPSHOT_PATH" ]; then
        # shellcheck disable=SC2086
        aws $endpoint s3 sync --only-show-errors --delete "$OPENSEARCH_SNAPSHOT_PATH" \
            "s3://$BACKUP_S3_BUCKET/$BACKUP_S3_PREFIX/opensearch-snapshots"
    fi
fi

# Keep BACKUP_KEEP_DAYS days of backups here and in OpenSearch; S3 keeps its own with a lifecycle rule.
find "$BACKUP_DIR" -mindepth 1 -maxdepth 1 -type d -name '20*Z' -mtime +"$BACKUP_KEEP_DAYS" \
    -exec rm -r {} + 2>/dev/null || true
if [ -n "$OPENSEARCH_URL" ]; then
    cutoff=$(date -u -d "-$BACKUP_KEEP_DAYS days" +%Y%m%dt%H%M%Sz)
    for old in $(curl -fsS "$OPENSEARCH_URL/_cat/snapshots/$OPENSEARCH_REPOSITORY?h=id" | tr -d '\r'); do
        if [ "$old" \< "$cutoff" ]; then
            log "removing old snapshot $old"
            curl -fsS -X DELETE "$OPENSEARCH_URL/_snapshot/$OPENSEARCH_REPOSITORY/$old" >/dev/null
        fi
    done
fi

report success
log "done: $name"
echo "$name"
