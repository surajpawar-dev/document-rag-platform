# Settings per environment

Each service has a `local` profile for your machine and four shared environments: `dev`, `sit`,
`uat` and `prod`. Every shared environment starts from the service's `cloud` profile (settings
read from environment variables, with no local defaults), then reads one file from S3 whose values
win over it.

```
s3://<CONFIG_BUCKET>/
  dev/
    groundly-upload-service.yml
    groundly-document-processing-service.yml
    groundly-embedding-service.yml
    groundly-query-service.yml
    groundly-auth-service.yml
  sit/   (same five files)
  uat/   (same five files)
  prod/  (same five files)
```

The files in this folder are that layout. For now all four environments hold the same
placeholders: every value reads the same environment variable as the `cloud` profile, so a file
changes nothing until someone puts a real value in it. Keep passwords, keys and client secrets in a
secret store and pass them in as environment variables, not in these files.

## Run an environment

| Variable | Example | Meaning |
|---|---|---|
| `SPRING_PROFILES_ACTIVE` | `uat` | The environment. `local` (the default) reads nothing from S3 |
| `CONFIG_BUCKET` | `groundly-config` | Bucket that holds the files. This is the default |
| `AWS_REGION` | `ap-south-1` | Region of the bucket |
| `SPRING_CLOUD_AWS_S3_ENDPOINT` | `http://localhost:4566` | Only for LocalStack |
| `CONFIG_BUCKET_PATH_STYLE` | `true` | Only for LocalStack, which needs path-style requests |

The import is optional: when the file or the bucket is missing, the service logs a warning and
starts with the `cloud` profile alone. The service's IAM role needs `s3:GetObject` on
`arn:aws:s3:::<CONFIG_BUCKET>/<env>/*`.

## Upload the files

```bash
# Real AWS, with your usual AWS credentials
scripts/push-config.sh uat groundly-config

# LocalStack: the bucket is created if missing
AWS_ENDPOINT_URL=http://localhost:4566 AWS_ACCESS_KEY_ID=test AWS_SECRET_ACCESS_KEY=test \
  scripts/push-config.sh dev
```

The script uploads with the `application/x-yaml` content type. The services decide how to read a
file by its content type, so a file uploaded some other way must carry that type too, or it is
skipped with a warning.

## Try it locally

```bash
AWS_ENDPOINT_URL=http://localhost:4566 AWS_ACCESS_KEY_ID=test AWS_SECRET_ACCESS_KEY=test \
  scripts/push-config.sh dev groundly-config-check

SPRING_PROFILES_ACTIVE=dev CONFIG_BUCKET=groundly-config-check CONFIG_BUCKET_PATH_STYLE=true \
SPRING_CLOUD_AWS_S3_ENDPOINT=http://localhost:4566 AWS_ACCESS_KEY_ID=test AWS_SECRET_ACCESS_KEY=test \
  java -jar target/<service>.jar
```

The log shows `Loading properties from AWS S3 object: groundly-config-check/dev/<service>.yml`.
