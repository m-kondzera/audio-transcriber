"""YouTube / generic URL audio extraction via yt-dlp.

Downloads the best audio stream to a caller-supplied directory (typically a
per-request temp dir) and returns the path + title + duration. The normalize
step downstream converts whatever container yt-dlp picked into Riva-ready WAV.
"""
from __future__ import annotations

from pathlib import Path
from typing import Callable

import yt_dlp

from . import settings


def download(
    url: str,
    source_id: str,
    dest_dir: Path,
    on_progress: Callable[[float], None] | None = None,
) -> tuple[Path, str, float | None]:
    """Download best audio for ``url`` into ``dest_dir``.

    Returns ``(path, title, duration_sec_or_None)``.
    """
    dest_dir.mkdir(parents=True, exist_ok=True)
    out_template = str(dest_dir / f"{source_id}.%(ext)s")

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
        "nopart": True,
        "socket_timeout": 30,
        "retries": 10,
        "fragment_retries": 10,
        "http_chunk_size": 10 * 1024 * 1024,
        "progress_hooks": [_hook] if on_progress else [],
        # Default web client gets the "Sign in to confirm you're not a bot"
        # challenge from YouTube on datacenter IPs. Try mobile/TV/iOS/android
        # clients first — they use different internal APIs that are usually
        # less aggressively rate-limited. yt-dlp falls through the list until
        # one succeeds.
        "extractor_args": {
            "youtube": {"player_client": ["mweb", "tv", "ios", "android", "web"]},
        },
    }

    if settings.YTDLP_COOKIES and Path(settings.YTDLP_COOKIES).is_file():
        ydl_opts["cookiefile"] = settings.YTDLP_COOKIES

    with yt_dlp.YoutubeDL(ydl_opts) as ydl:
        info = ydl.extract_info(url, download=True)
        filename = ydl.prepare_filename(info)

    path = Path(filename)
    if not path.exists():
        raise RuntimeError(f"yt-dlp reported success but {path} does not exist")
    title = info.get("title") or path.stem
    duration = info.get("duration")
    return path, title, float(duration) if duration else None
