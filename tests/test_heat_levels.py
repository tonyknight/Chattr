"""The heat maps' shades are spread by how the counts are distributed (a maintainer's request, 2026-12-04):
seven shades, a count's place being half its rank among the counts drawn and half its size on a log scale."""

from __future__ import annotations

import random
from collections import Counter

from chattr.pages import HEAT_LEVELS, heat_levels


def test_there_are_seven_shades() -> None:
    assert HEAT_LEVELS == 7


def test_zero_is_not_shaded_and_nothing_gives_nothing() -> None:
    assert heat_levels({}) == {}
    assert heat_levels({"a": 0, "b": 5}) == {"b": 4}  # (one count: the middle shade)


def test_equal_counts_share_a_shade_and_more_is_never_lighter() -> None:
    shades = heat_levels({i: 1 + i % 9 for i in range(90)})
    by_count: dict[int, set[int]] = {}
    for i, shade in shades.items():
        by_count.setdefault(1 + i % 9, set()).add(shade)
    assert all(len(found) == 1 for found in by_count.values())
    ordered = [min(by_count[n]) for n in sorted(by_count)]
    assert ordered == sorted(ordered) and ordered[0] == 1 and ordered[-1] == 7


def test_a_long_tail_of_quiet_months_does_not_become_one_colour() -> None:
    """The old rule (the busiest month's quarters) gave 298 of 300 such months the same colour."""
    random.seed(3)
    counts = {i: max(1, int(random.paretovariate(1.1))) for i in range(300)}
    shades = heat_levels(counts)
    used = Counter(shades.values())
    assert len(used) >= 6  # six of the seven shades are in use
    quiet = {shades[i] for i, n in counts.items() if n <= 5}
    assert len(quiet) >= 3  # months of 1, 2 and 3 to 5 documents are told apart
    assert shades[max(counts, key=counts.get)] == 7 and min(shades.values()) == 1  # type: ignore[arg-type]


def test_a_month_of_many_stays_apart_from_one_of_few() -> None:
    shades = heat_levels({"few": 6, "many": 371, **{i: 1 for i in range(50)}})
    assert shades["many"] - shades["few"] >= 2


def test_the_spread_follows_the_map_drawn_not_a_fixed_threshold() -> None:
    quiet = {i: 1 + i for i in range(10)}
    alone = heat_levels(quiet)
    with_a_giant = heat_levels({**quiet, "giant": 5000})
    assert with_a_giant[9] < alone[9]  # (a much busier month on the map makes the same month lighter)
    assert with_a_giant["giant"] == 7 and alone[9] == 7
