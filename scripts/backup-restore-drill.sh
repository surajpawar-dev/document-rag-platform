#!/usr/bin/env bash
# Proves a backup can be restored: counts the rows in every table and the documents in every
# OpenSearch index, takes a backup, damages the data, restores it and checks every count is back.
# Runs against the compose stack: ./scripts/backup-restore-drill.sh
# --seed first adds a table with rows to every database and an index to OpenSearch, for a stack
# that has no data yet, as in CI.
set -euo pipefail

compose=(docker compose --profile backup)
databases=(document-processing-db:document_processing embedding-db:embedding query-db:query auth-db:auth)
services=(groundly-upload-service groundly-document-processing-service groundly-embedding-service
          groundly-query-service groundly-auth-service)

counts() {
    for entry in "${databases[@]}"; do
        local service=${entry%%:*} db=${entry#*:}
        "${compose[@]}" exec -T "$service" psql -U "$db" -d "$db" -At -c "
            SELECT string_agg(format('%s.%s=%s', '$db', t, (xpath('/row/c/text()',
                   query_to_xml(format('SELECT count(*) AS c FROM %I', t), false, true, '')))[1]),
                   ' ' ORDER BY t)
            FROM (SELECT table_name AS t FROM information_schema.tables
                  WHERE table_schema = 'public' AND table_type = 'BASE TABLE') tables;"
    done
    "${compose[@]}" exec -T opensearch curl -fsS 'http://localhost:9200/_cat/indices?h=index,docs.count&s=index' \
        | grep -v -e '^\.' -e '^top_queries-' | awk '{print "opensearch." $1 "=" $2}' || true
}

if [ "${1:-}" = "--seed" ]; then
    for entry in "${databases[@]}"; do
        service=${entry%%:*} db=${entry#*:}
        "${compose[@]}" exec -T "$service" psql -U "$db" -d "$db" -q -c "
            CREATE TABLE IF NOT EXISTS drill_check (id INTEGER PRIMARY KEY, note TEXT NOT NULL);
            INSERT INTO drill_check SELECT n, 'row ' || n FROM generate_series(1, 100) n
            ON CONFLICT DO NOTHING;"
    done
    for n in 1 2 3 4 5; do
        "${compose[@]}" exec -T opensearch curl -fsS -X PUT "http://localhost:9200/drill-check/_doc/$n" \
            -H 'Content-Type: application/json' -d "{\"note\":\"document $n\"}" >/dev/null
    done
    "${compose[@]}" exec -T opensearch curl -fsS -X POST 'http://localhost:9200/drill-check/_refresh' >/dev/null
fi

before=$(counts | tr ' ' '\n' | sort)
echo "Before: $(echo "$before" | wc -l) tables and indices"
echo "$before" | sed 's/^/  /'

echo "Taking a backup"
name=$("${compose[@]}" run --rm -T backup now | tail -1)
echo "Backup: $name"

echo "Stopping the services and damaging the data"
docker compose stop "${services[@]}" >/dev/null 2>&1 || true
for entry in "${databases[@]}"; do
    service=${entry%%:*} db=${entry#*:}
    "${compose[@]}" exec -T "$service" psql -U "$db" -d "$db" -q -c "
        DO \$\$ DECLARE t text; BEGIN
          FOR t IN SELECT table_name FROM information_schema.tables
                   WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
                     AND table_name <> 'flyway_schema_history' LIMIT 1 LOOP
            EXECUTE format('DROP TABLE %I CASCADE', t);
          END LOOP; END \$\$;"
done
for index in $("${compose[@]}" exec -T opensearch curl -fsS 'http://localhost:9200/_cat/indices?h=index' | grep -v -e '^\.' -e '^top_queries-'); do
    "${compose[@]}" exec -T opensearch curl -fsS -X DELETE "http://localhost:9200/$index" >/dev/null
done

echo "Restoring $name"
"${compose[@]}" run --rm -T backup restore "$name" --yes

after=$(counts | tr ' ' '\n' | sort)
docker compose start "${services[@]}" >/dev/null 2>&1 || true

if [ "$before" != "$after" ]; then
    echo "The restore did not bring everything back:"
    diff <(echo "$before") <(echo "$after") || true
    exit 1
fi
echo "Every table and index is back, with the same counts."
