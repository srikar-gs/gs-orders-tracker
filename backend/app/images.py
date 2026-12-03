"""Image transformations shared by attachment upload and one-time migrations."""
from io import BytesIO

from PIL import Image, ImageOps, UnidentifiedImageError


THUMBNAIL_MAX_PIXELS = 300
MAX_SOURCE_PIXELS = 25_000_000


def make_webp_thumbnail(contents: bytes) -> bytes:
    """Create a square-bounded WebP preview from the first frame of a valid image."""
    try:
        with Image.open(BytesIO(contents)) as source:
            if source.width * source.height > MAX_SOURCE_PIXELS:
                raise ValueError("Images can be up to 25 megapixels. Resize the image and try again.")
            source.seek(0)  # Animated GIFs use their first frame as the table preview.
            source.thumbnail((THUMBNAIL_MAX_PIXELS, THUMBNAIL_MAX_PIXELS))
            preview = ImageOps.exif_transpose(source)
            if preview.mode not in {"RGB", "RGBA"}:
                preview = preview.convert("RGBA" if "transparency" in source.info else "RGB")
            thumbnail = BytesIO()
            preview.save(thumbnail, format="WEBP", quality=82, method=6)
            return thumbnail.getvalue()
    except Image.DecompressionBombError as exc:
        raise ValueError("Images can be up to 25 megapixels. Resize the image and try again.") from exc
    except (UnidentifiedImageError, OSError) as exc:
        raise ValueError("The uploaded file is not a valid image.") from exc
