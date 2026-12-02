"""Image transformations shared by attachment upload and one-time migrations."""
from io import BytesIO

from PIL import Image, ImageOps, UnidentifiedImageError


THUMBNAIL_MAX_PIXELS = 300


def make_webp_thumbnail(contents: bytes) -> bytes:
    """Create a square-bounded WebP preview from the first frame of a valid image."""
    try:
        with Image.open(BytesIO(contents)) as source:
            source.seek(0)  # Animated GIFs use their first frame as the table preview.
            preview = ImageOps.exif_transpose(source.copy())
            preview.thumbnail((THUMBNAIL_MAX_PIXELS, THUMBNAIL_MAX_PIXELS))
            if preview.mode not in {"RGB", "RGBA"}:
                preview = preview.convert("RGBA" if "transparency" in source.info else "RGB")
            thumbnail = BytesIO()
            preview.save(thumbnail, format="WEBP", quality=82, method=6)
            return thumbnail.getvalue()
    except (UnidentifiedImageError, OSError, ValueError) as exc:
        raise ValueError("The uploaded file is not a valid image.") from exc
