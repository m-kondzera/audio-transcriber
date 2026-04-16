"""One-shot: hit Parakeet with a tiny WAV and dump everything interesting.

Run from repo root:
    python -m api.probe_parakeet storage/samples/probe.wav

Prints:
- detected language_code
- per-word start/end/speaker_tag
- whether SpeakerDiarizationConfig was honored (inspect speaker_tag values)

We use the output to populate `parakeet.available_languages` and confirm
diarization support before writing the real backend.
"""
from __future__ import annotations

import json
import sys
import wave
from pathlib import Path

import riva.client
from riva.client import ASRService, AudioEncoding, Auth, RecognitionConfig
from riva.client.proto.riva_asr_pb2 import SpeakerDiarizationConfig

from api import settings

PARAKEET_FUNCTION_ID = "71203149-d3b7-4460-8231-1be2543a1fca"


def main(wav_path: str) -> None:
    path = Path(wav_path)
    with wave.open(str(path), "rb") as wf:
        sample_rate = wf.getframerate()
        channels = wf.getnchannels()
    audio_bytes = path.read_bytes()

    auth = Auth(
        uri=settings.RIVA_SERVER,
        use_ssl=True,
        metadata_args=[
            ["function-id", PARAKEET_FUNCTION_ID],
            ["authorization", f"Bearer {settings.NVIDIA_API_KEY}"],
        ],
    )
    service = ASRService(auth)

    config = RecognitionConfig(
        encoding=AudioEncoding.LINEAR_PCM,
        sample_rate_hertz=sample_rate,
        audio_channel_count=channels,
        language_code="multi",
        max_alternatives=1,
        enable_automatic_punctuation=True,
        enable_word_time_offsets=True,
        verbatim_transcripts=False,
    )
    # Ask for diarization — if the model ignores it, speaker_tag will stay 0.
    diar = SpeakerDiarizationConfig(enable_speaker_diarization=True, max_speaker_count=8)
    config.diarization_config.CopyFrom(diar)

    resp = service.offline_recognize(audio_bytes, config)

    # Parakeet's SpeechRecognitionResult proto has no `language_code` field at
    # the result level (unlike Whisper). The language code lives on each Word
    # instead. We collect language_codes from both spots defensively so this
    # probe works regardless of which Riva model is behind the function-id.
    summary: dict = {
        "result_count": len(resp.results),
        "language_codes": [],
        "words": [],
    }
    lang_codes: set[str] = set()
    for r in resp.results:
        result_lang = getattr(r, "language_code", "") or ""
        if result_lang:
            lang_codes.add(result_lang)
        if not r.alternatives:
            continue
        alt = r.alternatives[0]
        for w in alt.words:
            word_lang = getattr(w, "language_code", "") or ""
            if word_lang:
                lang_codes.add(word_lang)
            summary["words"].append(
                {
                    "word": w.word,
                    "start_ms": int(w.start_time),
                    "end_ms": int(w.end_time),
                    "speaker_tag": getattr(w, "speaker_tag", None),
                    "language_code": word_lang or None,
                }
            )
    summary["language_codes"] = sorted(lang_codes)
    summary["distinct_speaker_tags"] = sorted(
        {w["speaker_tag"] for w in summary["words"] if w["speaker_tag"] is not None}
    )
    print(json.dumps(summary, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    if len(sys.argv) != 2:
        print("usage: python -m api.probe_parakeet <wav-path>", file=sys.stderr)
        sys.exit(2)
    main(sys.argv[1])
