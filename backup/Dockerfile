# Backs up the four Postgres databases and the OpenSearch index, on a schedule or on demand.
# pg_dump matches the databases' own Postgres version; curl talks to OpenSearch and awscli copies
# each backup to S3 when BACKUP_S3_BUCKET is set.
FROM postgres:16.16-bookworm

RUN apt-get update \
    && apt-get install -y --no-install-recommends awscli ca-certificates curl \
    && rm -rf /var/lib/apt/lists/*

COPY backup.sh restore.sh schedule.sh /usr/local/bin/
RUN chmod +x /usr/local/bin/backup.sh /usr/local/bin/restore.sh /usr/local/bin/schedule.sh

ENTRYPOINT ["schedule.sh"]
