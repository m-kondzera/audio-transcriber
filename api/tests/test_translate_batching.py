from __future__ import annotations

from api.translate import MAX_BATCH_CHARS, make_batches
from api.translators.base import TranslateItem


def test_empty_input_returns_no_batches():
    assert make_batches([]) == []


def test_batches_respect_max_chars():
    items = [TranslateItem(id=i, text="x" * 1000) for i in range(10)]
    batches = make_batches(items, max_chars=3500)
    assert all(sum(len(it.text) for it in b) <= 3500 for b in batches)


def test_no_item_is_split_across_batches():
    items = [TranslateItem(id=i, text="x" * 1000) for i in range(10)]
    batches = make_batches(items, max_chars=3500)
    flat = [it.id for b in batches for it in b]
    assert flat == list(range(10))


def test_oversize_item_gets_its_own_batch():
    items = [TranslateItem(id=0, text="y" * (MAX_BATCH_CHARS + 1000))]
    batches = make_batches(items)
    assert len(batches) == 1
    assert batches[0][0].id == 0


def test_sum_of_batches_equals_input():
    items = [TranslateItem(id=i, text="abcdef") for i in range(50)]
    batches = make_batches(items, max_chars=30)
    assert sum(len(b) for b in batches) == 50
