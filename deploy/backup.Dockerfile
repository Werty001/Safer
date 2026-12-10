FROM postgres:16-bookworm
USER root
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 python3-boto3 ca-certificates openssl \
 && rm -rf /var/lib/apt/lists/*
COPY backup.sh restore.sh s3_ops.py /usr/local/bin/
RUN chmod 755 /usr/local/bin/backup.sh /usr/local/bin/restore.sh /usr/local/bin/s3_ops.py
ENTRYPOINT ["/usr/local/bin/backup.sh"]
