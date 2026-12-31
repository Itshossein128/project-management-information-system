# The binary is built from the same pinned upstream release as API CI.
FROM debian:bookworm-slim
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates curl \
    && rm -rf /var/lib/apt/lists/*
COPY minio /usr/local/bin/minio
ENTRYPOINT ["/usr/local/bin/minio"]
