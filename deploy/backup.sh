#!/bin/bash
# Nightly encrypted Postgres dump, uploaded to S3-compatible storage.
# Reads configuration from the environment. Prints no secrets.
set -euo pipefail

: "${BACKUP_PASSPHRASE:?Set BACKUP_PASSPHRASE}"
: "${BACKUP_S3_BUCKET:?Set BACKUP_S3_BUCKET}"
: "${BACKUP_S3_ENDPOINT:?Set BACKUP_S3_ENDPOINT}"
: "${BACKUP_S3_ACCESS_KEY_ID:?Set BACKUP_S3_ACCESS_KEY_ID}"
: "${BACKUP_S3_SECRET_ACCESS_KEY:?Set BACKUP_S3_SECRET_ACCESS_KEY}"

PREFIX="${BACKUP_PREFIX:-backups}"
RETENTION="${BACKUP_RETENTION_DAYS:-30}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
KEY="${PREFIX}/safer-${STAMP}.dump.gz.enc"
TMP="$(mktemp)"
trap 'rm -f "$TMP"' EXIT

if [ -n "${DATABASE_URL:-}" ]; then
  pg_dump --dbname="$DATABASE_URL" --format=custom --no-owner --no-acl \
    | gzip -c \
    | openssl enc -aes-256-cbc -pbkdf2 -salt -pass env:BACKUP_PASSPHRASE -out "$TMP"
else
  : "${PGHOST:?Set DATABASE_URL or PGHOST}"
  pg_dump --format=custom --no-owner --no-acl \
    | gzip -c \
    | openssl enc -aes-256-cbc -pbkdf2 -salt -pass env:BACKUP_PASSPHRASE -out "$TMP"
fi

python3 /usr/local/bin/s3_ops.py upload "$TMP" "$KEY"
python3 /usr/local/bin/s3_ops.py prune "${PREFIX}/" "$RETENTION"
echo "Backup complete: ${KEY}"
