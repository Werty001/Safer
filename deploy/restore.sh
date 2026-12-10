#!/bin/bash
# Decrypt the newest dump (or BACKUP_KEY) and pg_restore it into DATABASE_URL.
# This overwrites objects in that database. Stop the API first. See DEPLOY.md.
set -euo pipefail

if [ "${RESTORE_CONFIRM:-}" != "yes" ]; then
  echo "Refusing to restore. Read the restore section of DEPLOY.md, then set RESTORE_CONFIRM=yes." >&2
  exit 1
fi

: "${BACKUP_PASSPHRASE:?Set BACKUP_PASSPHRASE}"
: "${DATABASE_URL:?Set DATABASE_URL}"
: "${BACKUP_S3_BUCKET:?Set BACKUP_S3_BUCKET}"
: "${BACKUP_S3_ENDPOINT:?Set BACKUP_S3_ENDPOINT}"
: "${BACKUP_S3_ACCESS_KEY_ID:?Set BACKUP_S3_ACCESS_KEY_ID}"
: "${BACKUP_S3_SECRET_ACCESS_KEY:?Set BACKUP_S3_SECRET_ACCESS_KEY}"

PREFIX="${BACKUP_PREFIX:-backups}"
KEY="${BACKUP_KEY:-}"
if [ -z "$KEY" ]; then
  KEY="$(python3 /usr/local/bin/s3_ops.py latest "${PREFIX}/")"
fi

TMP="$(mktemp)"
trap 'rm -f "$TMP"' EXIT
python3 /usr/local/bin/s3_ops.py download "$KEY" "$TMP"
openssl enc -d -aes-256-cbc -pbkdf2 -pass env:BACKUP_PASSPHRASE -in "$TMP" \
  | gunzip \
  | pg_restore --dbname="$DATABASE_URL" --clean --if-exists --no-owner --no-acl
echo "Restored ${KEY}"
