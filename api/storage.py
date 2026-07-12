"""Local filesystem storage for the transcription pipeline.

Objects live under ``settings.STORAGE_DIR``:
  - ``source/<id>.<ext>``  original upload (any format ffmpeg can decode)
  - ``audio/<id>.wav``     normalized mono 16 kHz WAV, used for playback

The web app shares the same STORAGE_DIR volume and serves ``audio/`` files
directly; both sides must agree on the key layout above.
"""
from __future__ import annotations

import os
import shutil
from pathlib import Path

from . import settings


def _resolve(key: str) -> Path:
    """Map a storage key to an absolute path, refusing keys that escape
    STORAGE_DIR (keys can originate from client-supplied DB values)."""
    root = settings.STORAGE_DIR.resolve()
    path = (root / key).resolve()
    if path == root or not path.is_relative_to(root):
        raise ValueError(f"storage key escapes STORAGE_DIR: {key!r}")
    return path


def download_to(key: str, dst: Path) -> Path:
    dst.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(_resolve(key), dst)
    return dst


def upload_file(src: Path, key: str, content_type: str = "application/octet-stream") -> None:
    # ``content_type`` is unused on a filesystem; kept for signature compat.
    dst = _resolve(key)
    dst.parent.mkdir(parents=True, exist_ok=True)
    tmp = dst.with_suffix(dst.suffix + ".tmp")
    shutil.copyfile(src, tmp)
    os.replace(tmp, dst)


def audio_key(transcript_id: str) -> str:
    # Playback audio is Ogg/Opus (~20x smaller than the 16k mono WAV).
    # Rows created before the switch still point at their stored .wav key —
    # consumers must use the row's audioPath, never rebuild it from the id.
    return f"audio/{transcript_id}.opus"


def source_ext_from_key(key: str) -> str:
    # ``source/<id>.<ext>`` — pull the trailing extension, falling back to .bin.
    stem = Path(key).name
    suffix = Path(stem).suffix
    return suffix or ".bin"


__all__ = [
    "download_to",
    "upload_file",
    "audio_key",
    "source_ext_from_key",
]
