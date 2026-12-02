"""One-time migration of existing local uploads into Cloudflare R2.

Run from backend after configuring the Object Storage environment variables:
    python scripts/migrate_local_uploads.py
"""
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.db import SessionLocal, apply_lightweight_migrations
from app.images import make_webp_thumbnail
from app.models import OrderAttachment
from app.storage import upload


def main() -> None:
    uploads_dir = Path(__file__).resolve().parents[2] / "uploads"
    migrated = 0
    missing = 0
    apply_lightweight_migrations()
    with SessionLocal() as db:
        for attachment in db.query(OrderAttachment).all():
            source = uploads_dir / attachment.stored_name
            if not source.is_file():
                missing += 1
                print(f"Missing local file: {attachment.stored_name}")
                continue
            contents = source.read_bytes()
            thumbnail_name = attachment.thumbnail_name or f"thumbnails/{Path(attachment.stored_name).stem}.webp"
            upload(attachment.stored_name, contents, attachment.content_type)
            upload(thumbnail_name, make_webp_thumbnail(contents), "image/webp")
            attachment.thumbnail_name = thumbnail_name
            migrated += 1
        db.commit()
    print(f"Migrated {migrated} file(s); {missing} local file(s) were missing.")


if __name__ == "__main__":
    main()
