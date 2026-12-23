import hashlib
import hmac
import io
import secrets
import uuid
from pathlib import Path
from typing import Tuple

from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError, VerificationError, InvalidHashError
from fastapi import HTTPException, UploadFile, status
from PIL import Image, UnidentifiedImageError

from app.config import get_settings

_ph = PasswordHasher()
_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"  # unambiguous uppercase base32
ALLOWED_IMAGE_FORMATS = {
    "JPEG": ".jpg",
    "PNG": ".png",
    "WEBP": ".webp",
}


def hash_password(password: str) -> str:
    return _ph.hash(password)


def verify_password(password_hash: str, plain_password: str) -> bool:
    try:
        return _ph.verify(password_hash, plain_password)
    except (VerifyMismatchError, VerificationError, InvalidHashError):
        return False


def generate_session_token() -> str:
    return secrets.token_urlsafe(32)


def generate_csrf_token() -> str:
    return secrets.token_urlsafe(32)


def generate_tracking_code() -> str:
    groups = ["".join(secrets.choice(_ALPHABET) for _ in range(4)) for _ in range(3)]
    return f"FX-{groups[0]}-{groups[1]}-{groups[2]}"


def normalize_tracking_code(code: str) -> str:
    return code.strip().upper()


def generate_event_code(name: str = "") -> str:
    clean = "".join(ch for ch in name.upper() if ch.isalnum())[:3]
    if len(clean) < 3:
        clean = "FIX"
    suffix = "".join(secrets.choice(_ALPHABET) for _ in range(4))
    return f"{clean}-{suffix}"


def hash_secret_value(value: str) -> str:
    settings = get_settings()
    key = settings.SECRET_KEY.encode("utf-8")
    return hmac.new(key, value.encode("utf-8"), hashlib.sha256).hexdigest()


def hash_ip(ip_address: str) -> str:
    return hash_secret_value(f"ip:{ip_address or 'unknown'}")


def constant_time_compare(a: str, b: str) -> bool:
    return hmac.compare_digest(a.encode("utf-8"), b.encode("utf-8"))


async def validate_and_save_photo(upload: UploadFile) -> str:
    settings = get_settings()
    content_type = (upload.content_type or "").lower()
    if content_type not in {"image/jpeg", "image/jpg", "image/png", "image/webp"}:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only JPEG, PNG, and WEBP images are allowed.",
        )

    raw_bytes = await upload.read(settings.max_upload_bytes + 1)
    if len(raw_bytes) > settings.max_upload_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"Device photo must be {settings.MAX_UPLOAD_SIZE_MB} MB or smaller.",
        )
    if len(raw_bytes) == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded image file is empty.",
        )

    try:
        with Image.open(io.BytesIO(raw_bytes)) as img:
            fmt = (img.format or "").upper()
            if fmt not in ALLOWED_IMAGE_FORMATS:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Invalid image format. Allowed: JPEG, PNG, WEBP.",
                )
            # Re-encode to strip metadata / embedded payloads
            ext = ALLOWED_IMAGE_FORMATS[fmt]
            filename = f"{uuid.uuid4().hex}{ext}"
            dest: Path = settings.upload_path / filename
            img.load()
            if fmt == "JPEG" and img.mode in ("RGBA", "P"):
                img = img.convert("RGB")
            img.save(dest, format=fmt)
            return f"/uploads/{filename}"
    except (UnidentifiedImageError, OSError):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file is not a valid image.",
        )


def verify_file_exists_safely(relative_path: str) -> Tuple[bool, Path]:
    settings = get_settings()
    filename = Path(relative_path).name
    target = (settings.upload_path / filename).resolve()
    root = settings.upload_path.resolve()
    if not str(target).startswith(str(root)):
        return False, target
    return target.exists() and target.is_file(), target
