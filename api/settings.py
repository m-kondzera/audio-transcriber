from __future__ import annotations

import os
import tempfile
from pathlib import Path
from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parent.parent

# Load web/.env (shared DATABASE_URL), then api/.env (which wins for
# api-specific keys like NVIDIA_API_KEY). The repo-root .env is deliberately
# NOT loaded: it holds docker-compose interpolation values (API_TOKEN,
# POSTGRES_PASSWORD, ...) and reading it would e.g. turn on token
# enforcement in bare local dev.
load_dotenv(ROOT / "web" / ".env", override=False)
load_dotenv(ROOT / "api" / ".env", override=True)


def _bool(name: str, default: bool = False) -> bool:
    raw = os.getenv(name)
    if raw is None:
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


# STORAGE_DIR is the canonical storage root, shared as a volume with the web
# app (source/<id>.<ext> uploads, audio/<id>.wav playback WAVs). The tmpdir
# default keeps bare local dev working; point it at a persistent volume
# (e.g. /data/scribe) in deployment. See api/storage.py.
STORAGE_DIR = Path(
    os.getenv("STORAGE_DIR", str(Path(tempfile.gettempdir()) / "audiotx"))
).resolve()
STORAGE_DIR.mkdir(parents=True, exist_ok=True)

# Shared secret required on every request (except /health) when set. The web
# proxy routes are the only intended caller; empty disables enforcement so
# bare local dev keeps working.
API_TOKEN = os.getenv("API_TOKEN", "").strip()

# Optional Netscape cookies file for yt-dlp. YouTube refuses anonymous
# requests from datacenter IPs ("Sign in to confirm you're not a bot"); a
# signed-in session gets past that. Must be writable: yt-dlp saves rotated
# cookies back to it. Ignored when the file does not exist.
YTDLP_COOKIES = os.getenv("YTDLP_COOKIES", "").strip()

NVIDIA_API_KEY = os.getenv("NVIDIA_API_KEY", "").strip()
RIVA_SERVER = os.getenv("RIVA_SERVER", "grpc.nvcf.nvidia.com:443").strip()

CORS_ORIGINS = [
    o.strip()
    for o in os.getenv(
        "CORS_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000"
    ).split(",")
    if o.strip()
]

DEFAULT_ASR_MODEL = os.getenv("DEFAULT_ASR_MODEL", "parakeet-1.1b-rnnt-multilingual").strip()

# Whisper NIM returns one transcript per offline_recognize call without
# word-level timestamps, so we chunk aggressively: each chunk becomes one
# segment with chunk-aligned timestamps. 60s gives ~1 click-to-seek point per
# minute of audio, which is plenty for a transcript UI.
CHUNK_MAX_SECONDS = int(os.getenv("CHUNK_MAX_SECONDS", "60"))

LLM_BASE_URL = os.getenv("LLM_BASE_URL", "https://integrate.api.nvidia.com/v1").strip()
# Default to a frontier-class NIM model so long_summary can stretch to a real
# multi-section report. Override with any NIM model id (e.g.
# "meta/llama-3.3-70b-instruct", "google/gemma-4-31b-it",
# "qwen/qwen3-next-80b-a3b-instruct") via LLM_MODEL.
LLM_MODEL = os.getenv("LLM_MODEL", "nvidia/nemotron-3.5-super-vl-120b-a12b").strip()
# Cap on output tokens for the JSON insight calls (big_summary/chapters/highlights).
LLM_MAX_TOKENS = int(os.getenv("LLM_MAX_TOKENS", "8192"))
# Long-form summary call gets its own bigger budget — multi-section markdown
# can easily run 2k+ words.
LLM_LONG_MAX_TOKENS = int(os.getenv("LLM_LONG_MAX_TOKENS", "12000"))
INSIGHTS_AUTO = _bool("INSIGHTS_AUTO", True)
# The default model reasons before answering. Left on, a long summary of a
# Russian transcript spent its whole 12k-token budget (two minutes) on
# reasoning and returned no text. Set to an empty string for a model that
# rejects the parameter.
LLM_REASONING_EFFORT = os.getenv("LLM_REASONING_EFFORT", "none").strip()

# Deadlines on the external calls. Without them a stalled connection hangs a
# worker forever (the heartbeat keeps the row "processing", so the sweeper
# never recovers it).
LLM_TIMEOUT_SEC = float(os.getenv("LLM_TIMEOUT_SEC", "300"))
ASR_TIMEOUT_SEC = float(os.getenv("ASR_TIMEOUT_SEC", "180"))
