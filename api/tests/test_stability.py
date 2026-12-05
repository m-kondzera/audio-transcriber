"""Regression tests for the hang/abort paths: chunk slicing, ASR call
deadline + transient retry, and translation off the event loop."""
from __future__ import annotations

import asyncio
import io
import time
import wave

import grpc
import pytest

from api import audio, pipeline
from api.asr import ASRAuthError
from api.asr import base as asr_base


def _wav(path, seconds: float, rate: int = 16000) -> None:
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(rate)
        wf.writeframes(b"\x01\x00" * int(seconds * rate))


def test_chunks_cover_whole_file_without_gaps(tmp_path):
    src = tmp_path / "a.wav"
    _wav(src, 25.0)
    chunks = list(audio.chunk_wav_to_bytes(src, max_sec=10))
    assert [off for _, off in chunks] == [0.0, 10.0, 20.0]
    frames = 0
    for data, _ in chunks:
        with wave.open(io.BytesIO(data), "rb") as wf:
            assert wf.getframerate() == 16000
            frames += wf.getnframes()
    assert frames == 25 * 16000


def test_chunks_drop_subsecond_tail(tmp_path):
    src = tmp_path / "a.wav"
    _wav(src, 20.2)
    assert [off for _, off in audio.chunk_wav_to_bytes(src, max_sec=10)] == [0.0, 10.0]


class _RpcError(grpc.RpcError):
    def __init__(self, code):
        self._code = code

    def code(self):
        return self._code


class _Service:
    def __init__(self, outcomes):
        self._outcomes = list(outcomes)
        self.calls = 0
        self.timeouts = []
        self.auth = self
        self.stub = self

    def get_auth_metadata(self):
        return []

    def Recognize(self, request, metadata, timeout):  # noqa: N802 — gRPC stub name
        self.calls += 1
        self.timeouts.append(timeout)
        outcome = self._outcomes.pop(0)
        if isinstance(outcome, Exception):
            raise outcome
        return outcome


def test_recognize_retries_transient_and_sets_deadline(monkeypatch):
    monkeypatch.setattr(asr_base.time, "sleep", lambda s: None)
    svc = _Service([_RpcError(grpc.StatusCode.UNAVAILABLE), "ok"])
    assert asr_base.recognize(svc, b"", None) == "ok"
    assert svc.calls == 2
    assert all(t and t > 0 for t in svc.timeouts)


def test_recognize_gives_up_after_bounded_attempts(monkeypatch):
    monkeypatch.setattr(asr_base.time, "sleep", lambda s: None)
    svc = _Service([_RpcError(grpc.StatusCode.UNAVAILABLE)] * 5)
    with pytest.raises(grpc.RpcError):
        asr_base.recognize(svc, b"", None)
    assert svc.calls == 3


def test_recognize_auth_error_is_not_retried():
    svc = _Service([_RpcError(grpc.StatusCode.PERMISSION_DENIED), "ok"])
    with pytest.raises(ASRAuthError):
        asr_base.recognize(svc, b"", None)
    assert svc.calls == 1


@pytest.mark.asyncio
async def test_blocking_generator_does_not_block_event_loop():
    def blocking():
        for i in range(3):
            time.sleep(0.2)  # stands in for an LLM round trip
            yield {"i": i}

    ticks = 0

    async def ticker():
        nonlocal ticks
        while True:
            await asyncio.sleep(0.02)
            ticks += 1

    task = asyncio.create_task(ticker())
    got = [ev async for ev in pipeline._iter_in_thread(blocking())]
    task.cancel()
    assert [e["i"] for e in got] == [0, 1, 2]
    assert ticks >= 10  # the loop kept running during the 0.6s of blocking work
