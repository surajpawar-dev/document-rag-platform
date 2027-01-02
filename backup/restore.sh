#!/bin/sh
# Restores one backup made by backup.sh: restore.sh <backup name> [label ...]
# With labels, such as "query auth", only those databases come back and OpenSearch is left alone.
# It replaces what is there now, so stop the services first and pass --yes to go ahead.
set -eu

: "${BACKUP_DIR:=/backups}"
: "${BACKUP_DATABASES:?Set BACKUP_DATABASES to name=host:port:database:user:password entries}"
: "${OPENSEARCH_URL:=}"
: "${OPENSEARCH_REPOSITORY:=groundly}"

log() { echo "$(date -u +%H:%M:%S) restore: $*" >&2; }

confirmed=no
args=""
for arg in "$@"; do
    if [ "$arg" = "--yes" ]; then confirmed=yes; else args="$args $arg"; fi
done
# shellcheck disable=SC2086
set -- $args
name=${1:?Give the backup name, such as 20270102T021500Z; ls $BACKUP_DIR lists them}
shift
only="$*"
source="$BACKUP_DIR/$name"

[ -d "$source" ] || { log "no backup at $source"; exit 1; }
(cd "$source" && sha256sum -c --quiet SHA256SUMS) || { log "the backup's files don't match their checksums"; exit 1; }
if [ "$confirmed" != yes ]; then
    log "this replaces the current data with $name. Stop the services, then run it again with --yes"
    exit 2
fi

wanted() { [ -z "$only" ] || echo " $only " | grep -q " $1 "; }

for entry in $BACKUP_DATABASES; do
    label=${entry%%=*}
    wanted "$label" || continue
    IFS=: read -r host port database user password <<EOT
${entry#*=}
EOT
    [ -f "$source/$label.dump" ] || { log "no dump for $label in $name"; exit 1; }
    log "restoring $label into $database on $host"
    PGPASSWORD="$password" pg_restore --host "$host" --port "$port" --username "$user" \
        --dbname "$database" --clean --if-exists --no-owner --single-transaction \
        "$source/$label.dump"
done

if [ -z "$only" ] && [ -n "$OPENSEARCH_URL" ] && [ -f "$source/opensearch-snapshot.json" ]; then
    snapshot=$(echo "$name" | tr 'A-Z' 'a-z')
    indices=$(sed -n 's/.*"indices":\[\([^]]*\)\].*/\1/p' "$source/opensearch-snapshot.json" | tr -d '"' | tr ',' ' ')
    for index in $indices; do
        log "replacing index $index"
        curl -fsS -X DELETE "$OPENSEARCH_URL/$index" >/dev/null 2>&1 || true
    done
    curl -fsS -X POST \
        "$OPENSEARCH_URL/_snapshot/$OPENSEARCH_REPOSITORY/$snapshot/_restore?wait_for_completion=true" \
        -H 'Content-Type: application/json' \
        -d '{"indices":"*,-.*,-top_queries-*","include_global_state":false}' >/dev/null
fi

log "done: $name is back"
