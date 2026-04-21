from api.asr.base import Word, detokenize


def w(word: str) -> Word:
    # start/end irrelevant for detokenize; use 0.0 defaults.
    return Word(start=0.0, end=0.0, word=word)


def test_empty_returns_empty():
    assert detokenize([]) == ""


def test_standalone_trailing_punctuation_glues():
    words = [w("hello"), w(","), w("world"), w(".")]
    assert detokenize(words) == "hello, world."


def test_double_comma_kept_verbatim():
    # We don't dedupe — that's an ASR-quality concern.
    words = [w("yes"), w(","), w(","), w("no")]
    assert detokenize(words) == "yes,, no"


def test_opening_bracket_glues_to_following_word():
    words = [w("("), w("see"), w("above"), w(")")]
    assert detokenize(words) == "(see above)"


def test_whisper_compat_already_punctuated_tokens():
    # Whisper tokens ship with punctuation embedded. No whitespace before
    # the period, so the regex leaves it alone.
    words = [w("Hello"), w("world.")]
    assert detokenize(words) == "Hello world."


def test_question_and_exclamation():
    words = [w("Really"), w("?"), w("Yes"), w("!")]
    assert detokenize(words) == "Really? Yes!"


def test_semicolon_and_colon():
    words = [w("one"), w(";"), w("two"), w(":"), w("three")]
    assert detokenize(words) == "one; two: three"


def test_detokenize_text_cleans_concatenated_string():
    from api.asr.base import detokenize_text
    assert detokenize_text("") == ""
    assert detokenize_text("hello , world .") == "hello, world."
    assert detokenize_text("( see above )") == "(see above)"
    # Idempotent: applying twice doesn't change the result.
    once = detokenize_text("hello , world .")
    twice = detokenize_text(once)
    assert once == twice
