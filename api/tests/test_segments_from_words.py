from api.asr.base import Word, segments_from_words


def w(start: float, end: float, word: str) -> Word:
    return Word(start=start, end=end, word=word)


def test_empty_returns_empty():
    assert segments_from_words([]) == []


def test_single_sentence_one_segment():
    words = [w(0.0, 0.3, "Hello"), w(0.3, 0.9, "world."), w(1.0, 1.4, "Next")]
    segs = segments_from_words(words)
    assert len(segs) == 2
    assert segs[0].text == "Hello world."
    assert segs[0].start == 0.0
    assert segs[0].end == 0.9
    assert segs[1].text == "Next"


def test_silence_gap_forces_split():
    # 1.0s gap between "first." and "second" — 0.8s threshold => split.
    words = [
        w(0.0, 0.5, "first."),
        w(1.5, 2.0, "second"),
        w(2.0, 2.4, "part."),
    ]
    segs = segments_from_words(words)
    assert len(segs) == 2
    assert segs[0].text == "first."
    assert segs[1].text == "second part."


def test_hard_15s_cap():
    # No punctuation, no silence — split purely on duration.
    words = [w(i * 0.5, i * 0.5 + 0.4, f"w{i}") for i in range(40)]  # 20s of speech
    segs = segments_from_words(words)
    assert len(segs) >= 2
    for s in segs:
        assert s.end - s.start <= 15.0 + 0.5  # small grace


def test_segment_carries_words():
    words = [w(0.0, 0.3, "Hi."), w(0.4, 0.6, "Yes.")]
    segs = segments_from_words(words)
    assert [x.word for x in segs[0].words] == ["Hi."]
    assert [x.word for x in segs[1].words] == ["Yes."]


def test_standalone_punctuation_tokens_are_glued():
    # Parakeet ships punctuation as separate WordInfo tokens. The segment
    # text should read cleanly after joining.
    words = [
        w(0.0, 0.2, "hello"),
        w(0.2, 0.25, ","),
        w(0.3, 0.5, "world"),
        w(0.5, 0.55, "."),
    ]
    segs = segments_from_words(words)
    assert len(segs) == 1
    assert segs[0].text == "hello, world."
