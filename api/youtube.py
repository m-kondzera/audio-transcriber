"""YouTube / generic URL audio extraction via yt-dlp.

Downloads the best audio stream to ``storage/source/<uuid>.<ext>`` and returns
the path + title + duration. The normalize step downstream converts whatever
container yt-dlp picked into Riva-ready WAV.
"""
from __future__ import annotations

from pathlib import Path
from typing import Callable

import yt_dlp

from . import settings


def download(
    url: str,
    source_id: str,
    on_progress: Callable[[float], None] | None = None,
) -> tuple[Path, str, float | None]:
    """Download best audio for ``url`` into ``storage/source/``.

    Returns ``(path, title, duration_sec_or_None)``. ``on_progress`` is called
    with a float percentage (0..100) during the download when yt-dlp reports
    progress.
    """
    out_template = str(settings.SOURCE_DIR / f"{source_id}.%(ext)s")

    def _hook(d: dict) -> None:
        if not on_progress:
            return
        status = d.get("status")
        if status == "downloading":
            total = d.get("total_bytes") or d.get("total_bytes_estimate")
            downloaded = d.get("downloaded_bytes") or 0
            if total:
                on_progress(min(99.0, downloaded / total * 100.0))
        elif status == "finished":
            on_progress(100.0)

    ydl_opts = {
        "format": "bestaudio/best",
        "outtmpl": out_template,
        "noplaylist": True,
        "quiet": True,
        "no_warnings": True,
        # Windows + real-time antivirus can hold a lock on the .part file
        # long enough that yt-dlp's rename-to-final fails. Download directly
        # to the final filename instead.
        "nopart": True,
        "retries": 10,
        "fragment_retries": 10,
        # YouTube's CDN sometimes returns HTTP 416 "Requested range not
        # satisfiable" for the default single-shot GET (typically when the
        # format's advertised filesize differs from what the CDN actually
        # serves). Forcing yt-dlp to download in 10 MB ranged chunks uses a
        # different request path that sidesteps the bug.
        "http_chunk_size": 10 * 1024 * 1024,
        "progress_hooks": [_hook] if on_progress else [],
    }

    with yt_dlp.YoutubeDL(ydl_opts) as ydl:
        info = ydl.extract_info(url, download=True)
        filename = ydl.prepare_filename(info)

    path = Path(filename)
    if not path.exists():
        raise RuntimeError(f"yt-dlp reported success but {path} does not exist")
    title = info.get("title") or path.stem
    duration = info.get("duration")
    return path, title, float(duration) if duration else None
