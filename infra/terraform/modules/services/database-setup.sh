# Creates the four database users and databases on the RDS instance, with the passwords kept in
# Secrets Manager. Run by the database-setup ECS task; safe to run again.
set -eu
export PGSSLMODE=require PGDATABASE=postgres

setup() {
  db="$1" password="$2"
  echo "Setting up ${db}"
  psql -v ON_ERROR_STOP=1 -q <<SQL
DO \$\$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = '${db}') THEN
    CREATE ROLE ${db} LOGIN PASSWORD '${password}';
  ELSE
    ALTER ROLE ${db} WITH LOGIN PASSWORD '${password}';
  END IF;
END
\$\$;
GRANT ${db} TO CURRENT_USER;
SELECT 'CREATE DATABASE ${db} OWNER ${db}'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = '${db}')\gexec
REVOKE ALL ON DATABASE ${db} FROM PUBLIC;
SQL
}

setup auth "${AUTH_DB_PASSWORD}"
setup document_processing "${DOCUMENT_PROCESSING_DB_PASSWORD}"
setup embedding "${EMBEDDING_DB_PASSWORD}"
setup query "${QUERY_DB_PASSWORD}"
echo "Databases ready. Each service creates its own tables with Flyway on its first start."
