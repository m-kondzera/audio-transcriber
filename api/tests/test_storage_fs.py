"""Filesystem storage tests (Phase 1 — local storage replaces R2)."""
from __future__ import annotations

from pathlib import Path

import pytest

from api import settings, storage


@pytest.fixture
def store(tmp_path, monkeypatch) -> Path:
    root = tmp_path / "store"
    root.mkdir()
    monkeypatch.setattr(settings, "STORAGE_DIR", root)
    return root


def test_upload_then_download_roundtrip(store, tmp_path):
    src = tmp_path / "in.wav"
    src.write_bytes(b"RIFF....WAVE")
    storage.upload_file(src, "audio/t1.wav", content_type="audio/wav")

    assert (store / "audio" / "t1.wav").read_bytes() == b"RIFF....WAVE"
    # Atomic replace must not leave temp files behind.
    assert list((store / "audio").glob("*.tmp")) == []

    dst = tmp_path / "out" / "copy.wav"
    got = storage.download_to("audio/t1.wav", dst)
    assert got == dst
    assert dst.read_bytes() == b"RIFF....WAVE"
    # download is a copy — the stored object must survive.
    assert (store / "audio" / "t1.wav").exists()


def test_upload_overwrites_existing(store, tmp_path):
    a = tmp_path / "a.wav"
    a.write_bytes(b"old")
    b = tmp_path / "b.wav"
    b.write_bytes(b"new")
    storage.upload_file(a, "audio/t2.wav")
    storage.upload_file(b, "audio/t2.wav")
    assert (store / "audio" / "t2.wav").read_bytes() == b"new"


def test_download_missing_key_raises(store, tmp_path):
    with pytest.raises(FileNotFoundError):
        storage.download_to("audio/nope.wav", tmp_path / "x.wav")


@pytest.mark.parametrize(
    "key", ["../evil.wav", "audio/../../evil.wav", "/etc/passwd", ""]
)
def test_traversal_key_rejected(store, tmp_path, key):
    src = tmp_path / "in.wav"
    src.write_bytes(b"x")
    with pytest.raises(ValueError):
        storage.upload_file(src, key)
    with pytest.raises(ValueError):
        storage.download_to(key, tmp_path / "out.wav")


def test_key_helpers():
    assert storage.audio_key("abc") == "audio/abc.opus"
    assert storage.source_ext_from_key("source/abc.mp3") == ".mp3"
    assert storage.source_ext_from_key("source/abc") == ".bin"
