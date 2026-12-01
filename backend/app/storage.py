"""Neon Object Storage adapter. Files never live on the app server's disk."""
from functools import lru_cache

import boto3

from .config import settings


def configured() -> bool:
    return bool(
        settings.object_storage_endpoint
        and settings.object_storage_access_key
        and settings.object_storage_secret_key
        and settings.object_storage_bucket
    )


def _require_configured() -> None:
    if not configured():
        raise RuntimeError("Neon Object Storage is not configured.")


@lru_cache
def client():
    _require_configured()
    return boto3.client(
        "s3",
        endpoint_url=settings.object_storage_endpoint,
        aws_access_key_id=settings.object_storage_access_key,
        aws_secret_access_key=settings.object_storage_secret_key,
        region_name=settings.object_storage_region,
    )


def verify_bucket() -> None:
    _require_configured()
    client().head_bucket(Bucket=settings.object_storage_bucket)


def upload(key: str, body: bytes, content_type: str) -> None:
    client().put_object(
        Bucket=settings.object_storage_bucket,
        Key=key,
        Body=body,
        ContentType=content_type,
    )


def delete(key: str) -> None:
    client().delete_object(Bucket=settings.object_storage_bucket, Key=key)


def public_url(key: str) -> str:
    """Create a short-lived object URL without relying on a public URL format."""
    _require_configured()
    return client().generate_presigned_url(
        "get_object",
        Params={"Bucket": settings.object_storage_bucket, "Key": key},
        ExpiresIn=3600,
    )
