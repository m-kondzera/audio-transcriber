# Parakeet NVCF probe results (2026-04-17)

Probe script: api/probe_parakeet.py
Function-id: 71203149-d3b7-4460-8231-1be2543a1fca

## Script deviation from the plan

The script in the plan's Task A0 Step 1 reads `r.language_code` at the
`SpeechRecognitionResult` level. For Parakeet that attribute does not exist on
the result proto — Parakeet puts `language_code` on each `WordInfo` instead.
The script in this repo was adjusted to collect `language_code` from both
spots defensively so it works against whichever Riva model is behind the
function-id (Whisper exposes it on the result, Parakeet on the word).

Observed result-level proto fields: `alternatives`, `channel_tag`, `audio_processed`.
Observed word-level proto fields: `start_time`, `end_time`, `word`, `confidence`, `speaker_tag`, `language_code`.

## Single-speaker probe

Clip: `storage/samples/sample_en.wav` (14.8 s, mono, 48 kHz, English lecture excerpt).
Command: `python -m api.probe_parakeet storage/samples/sample_en.wav`

```json
{
  "result_count": 2,
  "language_codes": [
    "en-US"
  ],
  "words": [
    {
      "word": "Anti",
      "start_ms": 1520,
      "end_ms": 1680,
      "speaker_tag": 0,
      "language_code": "en-US"
    },
    {
      "word": "berta",
      "start_ms": 2080,
      "end_ms": 2320,
      "speaker_tag": 0,
      "language_code": "en-US"
    },
    {
      "word": "and",
      "start_ms": 2560,
      "end_ms": 2560,
      "speaker_tag": 0,
      "language_code": "en-US"
    },
    {
      "word": "ablupur",
      "start_ms": 2560,
      "end_ms": 3360,
      "speaker_tag": 0,
      "language_code": "en-US"
    },
    {
      "word": ",",
      "start_ms": 3360,
      "end_ms": 3360,
      "speaker_tag": 0,
      "language_code": "en-US"
    },
    {
      "word": "both",
      "start_ms": 3760,
      "end_ms": 3840,
      "speaker_tag": 0,
      "language_code": "en-US"
    },
    {
      "word": "transformer",
      "start_ms": 4240,
      "end_ms": 4720,
      "speaker_tag": 0,
      "language_code": "en-US"
    },
    {
      "word": "based",
      "start_ms": 4880,
      "end_ms": 5120,
      "speaker_tag": 0,
      "language_code": "en-US"
    },
    {
      "word": "language",
      "start_ms": 5200,
      "end_ms": 5440,
      "speaker_tag": 0,
      "language_code": "en-US"
    },
    {
      "word": "models",
      "start_ms": 5520,
      "end_ms": 5680,
      "speaker_tag": 0,
      "language_code": "en-US"
    },
    {
      "word": ",",
      "start_ms": 5680,
      "end_ms": 5680,
      "speaker_tag": 0,
      "language_code": "en-US"
    },
    {
      "word": "are",
      "start_ms": 6080,
      "end_ms": 6080,
      "speaker_tag": 0,
      "language_code": "en-US"
    },
    {
      "word": "examples",
      "start_ms": 6240,
      "end_ms": 6560,
      "speaker_tag": 0,
      "language_code": "en-US"
    },
    {
      "word": "of",
      "start_ms": 6720,
      "end_ms": 6720,
      "speaker_tag": 0,
      "language_code": "en-US"
    },
    {
      "word": "the",
      "start_ms": 6720,
      "end_ms": 6720,
      "speaker_tag": 0,
      "language_code": "en-US"
    },
    {
      "word": "emerging",
      "start_ms": 6960,
      "end_ms": 7200,
      "speaker_tag": 0,
      "language_code": "en-US"
    },
    {
      "word": "work",
      "start_ms": 7280,
      "end_ms": 7280,
      "speaker_tag": 0,
      "language_code": "en-US"
    },
    {
      "word": ".",
      "start_ms": 7280,
      "end_ms": 7280,
      "speaker_tag": 0,
      "language_code": "en-US"
    },
    {
      "word": "Using",
      "start_ms": 8080,
      "end_ms": 8320,
      "speaker_tag": 0,
      "language_code": "en-US"
    },
    {
      "word": "graph",
      "start_ms": 8400,
      "end_ms": 8560,
      "speaker_tag": 0,
      "language_code": "en-US"
    },
    {
      "word": "neural",
      "start_ms": 8800,
      "end_ms": 9120,
      "speaker_tag": 0,
      "language_code": "en-US"
    },
    {
      "word": "networks",
      "start_ms": 9280,
      "end_ms": 9760,
      "speaker_tag": 0,
      "language_code": "en-US"
    },
    {
      "word": "to",
      "start_ms": 9920,
      "end_ms": 9920,
      "speaker_tag": 0,
      "language_code": "en-US"
    },
    {
      "word": "design",
      "start_ms": 10080,
      "end_ms": 10240,
      "speaker_tag": 0,
      "language_code": "en-US"
    },
    {
      "word": "protein",
      "start_ms": 10400,
      "end_ms": 10480,
      "speaker_tag": 0,
      "language_code": "en-US"
    },
    {
      "word": "sequences",
      "start_ms": 10800,
      "end_ms": 11200,
      "speaker_tag": 0,
      "language_code": "en-US"
    },
    {
      "word": "for",
      "start_ms": 11360,
      "end_ms": 11360,
      "speaker_tag": 0,
      "language_code": "en-US"
    },
    {
      "word": "particular",
      "start_ms": 11520,
      "end_ms": 11840,
      "speaker_tag": 0,
      "language_code": "en-US"
    },
    {
      "word": "target",
      "start_ms": 12080,
      "end_ms": 12320,
      "speaker_tag": 0,
      "language_code": "en-US"
    },
    {
      "word": "antigens",
      "start_ms": 12480,
      "end_ms": 13120,
      "speaker_tag": 0,
      "language_code": "en-US"
    },
    {
      "word": ".",
      "start_ms": 13120,
      "end_ms": 13120,
      "speaker_tag": 0,
      "language_code": "en-US"
    }
  ],
  "distinct_speaker_tags": [
    0
  ]
}
```

Sanity checks passed: 31 words, start times monotonic non-decreasing
(1520 ms → 13120 ms), word timestamps are real (not all-zero), language
detected as `en-US`. Parakeet returns word timings — Phase A is unblocked.

## Two-speaker probe (if run)

**Skipped.** No clip under `storage/audio/` qualifies as obviously 2-speaker —
all long recordings in the local DB are single-speaker YouTube-style
monologues (Russian podcasts / market commentary by one speaker, per the
existing Transcript rows). Both `storage/samples/sample_en.wav` and
`storage/samples/sample_long.wav` are continuous English lecture excerpts
from the same speaker.

Running the probe against a single-speaker clip can only confirm that the
`speaker_tag` field is *present* (it is — the word proto exposes
`speaker_tag` and it comes back as `0`). It cannot confirm whether the
`SpeakerDiarizationConfig` is *honored* by Parakeet-on-NVCF, since a mono
clip is expected to produce `distinct_speaker_tags = [0]` either way.

Diarization check is therefore **inconclusive** for now. Per the Task A0
guardrail, Task A4 will default `supports_diarization = True` for Parakeet
and we will validate end-to-end in Task A11 once a real conversation clip is
available.

## Decisions

- supports_diarization: **inconclusive — default to `True` in Task A4**, validate end-to-end in Task A11 with a known 2-speaker clip. The proto field exists on `WordInfo`; we just couldn't verify honoring.
- available_languages: **only `en-US` observed in this probe.** The probe data isn't sufficient on its own to enumerate Parakeet's full language set — we only had English audio. Recommendation for Task A4: either
  - use the `"multi"` sentinel (same pattern Whisper uses in `api/riva_asr.py::_build_config`), letting Riva auto-detect and report per-word `language_code`; or
  - seed `available_languages` from NVIDIA's published Parakeet language list (the NVCF Parakeet multilingual function-id `71203149-d3b7-4460-8231-1be2543a1fca` targets Parakeet-TDT-0.6B-v3 multilingual, documented by NVIDIA as supporting 25+ European languages).

  Confirmed from this probe: `["en-US"]`. Raw `language_codes` array from the probe JSON: `["en-US"]`.
