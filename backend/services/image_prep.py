"""Getting a picture ready: for OCR (a phone photo of a report) and for the vision model (a report photo or an X-ray).

Pillow only, no model and no network. Phone photos carry their rotation in EXIF, HEIC needs the HEIF opener, and a
12-megapixel photo is far larger than OCR or the model need, so every picture is turned upright, made RGB and cut down to a
sensible size. Contrast is raised only for a flat, washed-out photo, so a clean scan is left exactly as it is.
"""

from __future__ import annotations

import io
from dataclasses import dataclass

import pillow_heif
from PIL import Image, ImageOps, ImageStat

pillow_heif.register_heif_opener()  # lets Pillow open HEIC photos

OCR_MAX_SIDE = 2000  # a report page is readable at this size; larger only slows the OCR
MODEL_MAX_SIDE = 1024  # the vision model resizes to 896 x 896 itself; a little larger keeps its own resize clean
FLAT_CONTRAST = 40  # a grey-level spread (standard deviation) under this is a washed-out or dim photo
JPEG_QUALITY = 88


@dataclass(frozen=True)
class Prepared:
    jpeg: bytes
    width: int
    height: int
    contrast_raised: bool


def upright_rgb(image: Image.Image) -> Image.Image:
    """Turned upright from EXIF, on a white background (transparent PNGs), as RGB."""
    image = ImageOps.exif_transpose(image) or image
    if image.mode in ("RGBA", "LA", "P"):
        rgba = image.convert("RGBA")
        flat = Image.new("RGB", rgba.size, (255, 255, 255))
        flat.paste(rgba, mask=rgba.getchannel("A"))
        return flat
    return image.convert("RGB")


def shrink(image: Image.Image, max_side: int) -> Image.Image:
    """Cut down so the longest side is at most max_side; never enlarged."""
    longest = max(image.size)
    if longest <= max_side:
        return image
    scale = max_side / longest
    return image.resize((max(1, round(image.width * scale)), max(1, round(image.height * scale))), Image.LANCZOS)


def is_flat(image: Image.Image) -> bool:
    return ImageStat.Stat(image.convert("L")).stddev[0] < FLAT_CONTRAST


def prepare_for_ocr(image: Image.Image) -> Image.Image:
    """One frame, upright, RGB, at most OCR_MAX_SIDE, with contrast raised only when the photo is flat."""
    out = shrink(upright_rgb(image), OCR_MAX_SIDE)
    return ImageOps.autocontrast(out, cutoff=1) if is_flat(out) else out


def prepare_for_model(image: Image.Image, *, document: bool) -> Prepared:
    """A JPEG for the vision model. A photographed document gets the contrast step; a radiograph is left as it is."""
    out = shrink(upright_rgb(image), MODEL_MAX_SIDE)
    raised = False
    if document and is_flat(out):
        out, raised = ImageOps.autocontrast(out, cutoff=1), True
    buffer = io.BytesIO()
    out.save(buffer, format="JPEG", quality=JPEG_QUALITY)
    return Prepared(buffer.getvalue(), out.width, out.height, raised)
