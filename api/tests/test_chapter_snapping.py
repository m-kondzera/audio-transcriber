from api.insights import _snap_to_boundary


def test_snaps_within_tolerance():
    assert _snap_to_boundary(10.2, [0.0, 10.0, 30.0]) == 10.0


def test_drops_outside_tolerance():
    assert _snap_to_boundary(15.0, [0.0, 10.0, 30.0]) is None


def test_picks_closest_when_two_near():
    assert _snap_to_boundary(10.3, [10.0, 10.4, 30.0]) == 10.4


def test_empty_boundaries():
    assert _snap_to_boundary(10.0, []) is None
