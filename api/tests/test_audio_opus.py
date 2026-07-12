"""Phase 5: playback audio is stored as Ogg/Opus instead of WAV."""
from __future__ import annotations

import math
import struct
import wave

from api import audio, storage


def _make_wav(path, seconds: float = 1.0, rate: int = 16000) -> None:
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(rate)
        n = int(seconds * rate)
        wf.writeframes(
            b"".join(
                struct.pack("<h", int(12000 * math.sin(2 * math.pi * 440 * i / rate)))
                for i in range(n)
            )
        )


def test_audio_key_is_opus():
    assert storage.audio_key("abc") == "audio/abc.opus"


def test_encode_opus_produces_smaller_ogg(tmp_path):
    src = tmp_path / "in.wav"
    _make_wav(src)
    dst = audio.encode_opus(src, tmp_path / "out.opus")
    data = dst.read_bytes()
    assert data[:4] == b"OggS"
    assert 0 < len(data) < src.stat().st_size
    # Duration survives the encode (within opus frame granularity).
    assert abs(audio.probe_duration(dst) - 1.0) < 0.2
