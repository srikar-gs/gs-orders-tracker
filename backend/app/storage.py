"""Cloudflare R2 adapter. Files are served directly from its public bucket URL."""
from functools import lru_cache
from urllib.parse import quote

import boto3
from botocore.config import Config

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
        config=Config(connect_timeout=3, read_timeout=15, retries={"total_max_attempts": 2}),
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


def delete_batch(keys: list[str]) -> set[str]:
    response = client().delete_objects(
        Bucket=settings.object_storage_bucket,
        Delete={"Objects": [{"Key": key} for key in keys], "Quiet": True},
    )
    return {item["Key"] for item in response.get("Errors", [])}


def bucket_usage() -> dict:
    """Measure current object bytes with a bounded number of billable LIST calls."""
    pages = client().get_paginator("list_objects_v2").paginate(Bucket=settings.object_storage_bucket)
    size = count = 0
    for index, page in enumerate(pages, 1):
        objects = page.get("Contents", [])
        size += sum(item["Size"] for item in objects)
        count += len(objects)
        if not page.get("IsTruncated"):
            return {"bytes": size, "objects": count, "complete": True}
        if index == 10:
            break
    return {"bytes": size, "objects": count, "complete": False}


def public_url(key: str) -> str:
    """Return a stable, cacheable public R2 URL; never proxy or presign image reads."""
    _require_configured()
    return f"{settings.public_uploads_url}/{quote(key, safe='/')}"
