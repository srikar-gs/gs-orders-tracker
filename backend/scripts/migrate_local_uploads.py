"""One-time migration of existing local uploads into Neon Object Storage.

Run from backend after configuring the Object Storage environment variables:
    python scripts/migrate_local_uploads.py
"""
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.db import SessionLocal
from app.models import OrderAttachment
from app.storage import upload


def main() -> None:
    uploads_dir = Path(__file__).resolve().parents[2] / "uploads"
    migrated = 0
    missing = 0
    with SessionLocal() as db:
        for attachment in db.query(OrderAttachment).all():
            source = uploads_dir / attachment.stored_name
            if not source.is_file():
                missing += 1
                print(f"Missing local file: {attachment.stored_name}")
                continue
            upload(attachment.stored_name, source.read_bytes(), attachment.content_type)
            migrated += 1
    print(f"Migrated {migrated} file(s); {missing} local file(s) were missing.")


if __name__ == "__main__":
    main()
