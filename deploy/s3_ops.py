#!/usr/bin/env python3
"""Upload, download, and prune encrypted dumps on any S3-compatible store."""

import os
import sys
from datetime import datetime, timedelta, timezone

import boto3


def client():
    return boto3.client(
        "s3",
        endpoint_url=os.environ["BACKUP_S3_ENDPOINT"],
        region_name=os.environ.get("BACKUP_S3_REGION") or "auto",
        aws_access_key_id=os.environ["BACKUP_S3_ACCESS_KEY_ID"],
        aws_secret_access_key=os.environ["BACKUP_S3_SECRET_ACCESS_KEY"],
    )


def bucket():
    return os.environ["BACKUP_S3_BUCKET"]


def upload(path, key):
    client().upload_file(path, bucket(), key)
    print(f"uploaded {key}")


def download(key, path):
    client().download_file(bucket(), key, path)
    print(f"downloaded {key}")


def list_keys(prefix):
    s3 = client()
    found = []
    token = None
    while True:
        kwargs = {"Bucket": bucket(), "Prefix": prefix}
        if token:
            kwargs["ContinuationToken"] = token
        page = s3.list_objects_v2(**kwargs)
        found.extend(page.get("Contents", []))
        if not page.get("IsTruncated"):
            return found
        token = page.get("NextContinuationToken")


def latest(prefix):
    found = list_keys(prefix)
    if not found:
        sys.exit("no backups found")
    found.sort(key=lambda obj: obj["LastModified"])
    print(found[-1]["Key"])


def prune(prefix, days):
    cutoff = datetime.now(timezone.utc) - timedelta(days=int(days))
    s3 = client()
    removed = 0
    for obj in list_keys(prefix):
        modified = obj["LastModified"]
        if modified.tzinfo is None:
            modified = modified.replace(tzinfo=timezone.utc)
        if modified < cutoff:
            s3.delete_object(Bucket=bucket(), Key=obj["Key"])
            removed += 1
            print(f"deleted {obj['Key']}")
    print(f"pruned {removed}")


def main():
    cmd = sys.argv[1]
    if cmd == "upload":
        upload(sys.argv[2], sys.argv[3])
    elif cmd == "download":
        download(sys.argv[2], sys.argv[3])
    elif cmd == "latest":
        latest(sys.argv[2])
    elif cmd == "prune":
        prune(sys.argv[2], sys.argv[3])
    else:
        sys.exit(f"unknown command {cmd}")


if __name__ == "__main__":
    main()
