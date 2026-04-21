from api.asr.base import Word, regroup_by_speaker


def w(start: float, end: float, word: str, speaker: str | None) -> Word:
    return Word(start=start, end=end, word=word, speaker=speaker)


def test_empty_input_returns_empty():
    assert regroup_by_speaker([]) == []


def test_single_speaker_single_segment():
    ws = [w(0.0, 0.5, "Hello", "SPEAKER_00"), w(0.6, 1.0, "world.", "SPEAKER_00")]
    segs = regroup_by_speaker(ws)
    assert len(segs) == 1
    assert segs[0].speaker == "SPEAKER_00"
    assert segs[0].text == "Hello world."


def test_speaker_change_splits_segment():
    ws = [
        w(0.0, 0.5, "Hi.", "SPEAKER_00"),
        w(0.6, 1.0, "Hi!", "SPEAKER_01"),
        w(1.1, 1.5, "Yes.", "SPEAKER_01"),
    ]
    segs = regroup_by_speaker(ws)
    assert [s.speaker for s in segs] == ["SPEAKER_00", "SPEAKER_01"]
    assert segs[1].text == "Hi! Yes."


def test_none_speaker_is_its_own_group():
    ws = [w(0.0, 0.5, "Hi.", None), w(0.6, 1.0, "Yes.", "SPEAKER_01")]
    segs = regroup_by_speaker(ws)
    assert [s.speaker for s in segs] == [None, "SPEAKER_01"]


def test_standalone_punctuation_tokens_are_glued():
    ws = [
        w(0.0, 0.2, "hello", "SPEAKER_00"),
        w(0.2, 0.25, ",", "SPEAKER_00"),
        w(0.3, 0.5, "world", "SPEAKER_00"),
        w(0.5, 0.55, ".", "SPEAKER_00"),
    ]
    segs = regroup_by_speaker(ws)
    assert len(segs) == 1
    assert segs[0].text == "hello, world."
