"""Cloudflare R2 (S3-compatible) helpers for the transcription pipeline.

Objects live at:
  - ``source/<id>.<ext>``  original upload (any format ffmpeg can decode)
  - ``audio/<id>.wav``     normalized mono 16 kHz WAV, used for playback

The pipeline runs entirely off the local filesystem: we download source to a
temp file, normalize + transcribe from disk, then upload the WAV back to R2.
"""
from __future__ import annotations

import os
from pathlib import Path

import boto3
from botocore.client import Config

from . import settings

_client = None


def client():
    global _client
    if _client is None:
        account_id = os.getenv("R2_ACCOUNT_ID", "").strip()
        access_key = os.getenv("R2_ACCESS_KEY_ID", "").strip()
        secret_key = os.getenv("R2_SECRET_ACCESS_KEY", "").strip()
        if not (account_id and access_key and secret_key):
            raise RuntimeError(
                "R2 is not configured: set R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY"
            )
        _client = boto3.client(
            "s3",
            endpoint_url=f"https://{account_id}.r2.cloudflarestorage.com",
            aws_access_key_id=access_key,
            aws_secret_access_key=secret_key,
            region_name="auto",
            config=Config(signature_version="s3v4"),
        )
    return _client


def bucket() -> str:
    name = os.getenv("R2_BUCKET", "").strip()
    if not name:
        raise RuntimeError("R2_BUCKET is not set")
    return name


def download_to(key: str, dst: Path) -> Path:
    dst.parent.mkdir(parents=True, exist_ok=True)
    client().download_file(bucket(), key, str(dst))
    return dst


def upload_file(src: Path, key: str, content_type: str = "application/octet-stream") -> None:
    client().upload_file(
        str(src),
        bucket(),
        key,
        ExtraArgs={"ContentType": content_type},
    )


def audio_key(transcript_id: str) -> str:
    return f"audio/{transcript_id}.wav"


def source_ext_from_key(key: str) -> str:
    # ``source/<id>.<ext>`` — pull the trailing extension, falling back to .bin.
    stem = Path(key).name
    suffix = Path(stem).suffix
    return suffix or ".bin"


__all__ = [
    "client",
    "bucket",
    "download_to",
    "upload_file",
    "audio_key",
    "source_ext_from_key",
]
