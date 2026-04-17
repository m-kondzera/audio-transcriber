from __future__ import annotations

import os
from pathlib import Path
from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parent.parent

# Load .env from project root, then api/.env (api overrides root).
load_dotenv(ROOT / ".env", override=False)
load_dotenv(ROOT / "api" / ".env", override=True)


def _bool(name: str, default: bool = False) -> bool:
    raw = os.getenv(name)
    if raw is None:
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


STORAGE_DIR = Path(os.getenv("STORAGE_DIR", str(ROOT / "storage"))).resolve()
SOURCE_DIR = STORAGE_DIR / "source"
AUDIO_DIR = STORAGE_DIR / "audio"
for d in (STORAGE_DIR, SOURCE_DIR, AUDIO_DIR):
    d.mkdir(parents=True, exist_ok=True)

NVIDIA_API_KEY = os.getenv("NVIDIA_API_KEY", "").strip()
RIVA_SERVER = os.getenv("RIVA_SERVER", "grpc.nvcf.nvidia.com:443").strip()
RIVA_FUNCTION_ID = os.getenv(
    "RIVA_FUNCTION_ID", "b702f636-f60c-4a3d-a6f4-f3568c13bd7d"
).strip()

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
CHUNK_OVERLAP_SECONDS = int(os.getenv("CHUNK_OVERLAP_SECONDS", "0"))

LLM_BASE_URL = os.getenv("LLM_BASE_URL", "https://integrate.api.nvidia.com/v1").strip()
LLM_MODEL = os.getenv("LLM_MODEL", "meta/llama-3.3-70b-instruct").strip()
INSIGHTS_AUTO = _bool("INSIGHTS_AUTO", True)
