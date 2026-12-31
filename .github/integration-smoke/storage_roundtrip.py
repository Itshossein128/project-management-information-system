"""Prove the isolated API container can write/read/delete an S3 object."""
import os
from uuid import uuid4

import boto3
from botocore.config import Config


def main():
    if os.environ.get("AWS_S3_ENDPOINT_URL") != "http://minio:9000":
        raise RuntimeError("Storage smoke requires the isolated Compose MinIO service")
    bucket = os.environ["AWS_STORAGE_BUCKET_NAME"]
    if bucket != "ipcas-smoke-files":
        raise RuntimeError("Storage smoke requires its dedicated test bucket")
    client = boto3.client(
        "s3",
        endpoint_url=os.environ["AWS_S3_ENDPOINT_URL"],
        aws_access_key_id=os.environ["AWS_ACCESS_KEY_ID"],
        aws_secret_access_key=os.environ["AWS_SECRET_ACCESS_KEY"],
        region_name="us-east-1",
        config=Config(signature_version="s3v4", connect_timeout=5, read_timeout=10),
    )
    client.create_bucket(Bucket=bucket)
    key = f"smoke/{uuid4().hex}.txt"
    payload = b"isolated integration smoke"
    try:
        client.put_object(Bucket=bucket, Key=key, Body=payload)
        with client.get_object(Bucket=bucket, Key=key)["Body"] as body:
            if body.read() != payload:
                raise RuntimeError("MinIO returned different payload")
    finally:
        client.delete_object(Bucket=bucket, Key=key)
    if client.list_objects_v2(Bucket=bucket, Prefix=key).get("KeyCount") != 0:
        raise RuntimeError("MinIO smoke object was not removed")
    print("PASS MinIO bucket creation and object write/read/delete", flush=True)


if __name__ == "__main__":
    main()
