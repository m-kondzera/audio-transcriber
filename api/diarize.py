"""Diarization helpers.

Pre-A6 this module wrapped pyannote.audio. Starting with the Parakeet
upgrade, diarization is Riva-native: the Parakeet backend sets
SpeakerDiarizationConfig on the recognition request and returns per-word
speaker_tag values, which are already mapped to SPEAKER_NN strings in
api/asr/parakeet.py. This module now just re-exports the regrouping helper
for callers that wired against it before the rename.
"""
from __future__ import annotations

from .asr import regroup_by_speaker

__all__ = ["regroup_by_speaker"]
