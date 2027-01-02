#!/bin/sh
# With no arguments, takes a backup every day at BACKUP_AT (UTC, HH:MM). "now" takes one straight
# away; "restore ..." runs restore.sh.
set -eu
: "${BACKUP_AT:=02:15}"

case "${1:-}" in
    now) exec backup.sh ;;
    restore) shift; exec restore.sh "$@" ;;
esac

echo "backup: daily at $BACKUP_AT UTC"
while true; do
    now=$(date -u +%s)
    next=$(date -u -d "today $BACKUP_AT" +%s)
    [ "$next" -le "$now" ] && next=$(date -u -d "tomorrow $BACKUP_AT" +%s)
    sleep $((next - now))
    backup.sh || echo "backup: this run failed; the next one is tomorrow" >&2
done
