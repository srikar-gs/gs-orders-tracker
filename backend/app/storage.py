"""Cloudflare R2 adapter. Files are served directly from its public bucket URL."""
from functools import lru_cache
from urllib.parse import quote

import boto3

from .config import settings


def configured() -> bool:
    return bool(
        settings.object_storage_endpoint
        and settings.object_storage_access_key
        and settings.object_storage_secret_key
        and settings.object_storage_bucket
        and settings.public_uploads_url
    )


def _require_configured() -> None:
    if not configured():
        raise RuntimeError("Cloudflare R2 is not configured.")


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
        CacheControl="public, max-age=31536000, immutable",
    )


def delete(key: str) -> None:
    client().delete_object(Bucket=settings.object_storage_bucket, Key=key)


def public_url(key: str) -> str:
    """Return a stable, cacheable public R2 URL; never proxy or presign image reads."""
    _require_configured()
    return f"{settings.public_uploads_url}/{quote(key, safe='/')}"
