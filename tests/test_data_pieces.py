"""The index's long lists as data: pieces beside the page, the first screen in it (ticket 20261201-05)."""

from __future__ import annotations

import html
import json
import re
from pathlib import Path

import bigbox
import pytest

from chattr import datapieces, pages


def _rows(text: str) -> list[str]:
    assert text.startswith("Caixa.piece(") and text.endswith(");\n")
    return json.loads(text[len("Caixa.piece(") : -3])["rows"]


# --- The pieces ------------------------------------------------------------------------------------


def test_rows_are_split_into_pieces_no_bigger_than_the_limit() -> None:
    rows = [f"<a>{i}</a>" + "x" * 90 for i in range(100)]
    made = datapieces.pieces("identities", rows, limit=2000)
    assert len(made) > 3 and [n for n, _ in made] == [
        f"identities-{i}.js" for i in range(1, len(made) + 1)
    ]
    assert all(len(text.encode("utf-8")) <= 2000 for _, text in made)
    assert [r for _, text in made for r in _rows(text)] == rows  # all of them, in order
    first = json.loads(made[0][1][len("Caixa.piece(") : -3])
    assert (first["key"], first["n"], first["of"]) == ("identities", 1, len(made))


def test_a_row_bigger_than_the_limit_is_a_piece_of_its_own() -> None:
    made = datapieces.pieces("mail", ["a", "b" * 500, "c"], limit=300)
    assert [_rows(text) for _, text in made] == [["a"], ["b" * 500], ["c"]]


def test_a_piece_cannot_end_its_script_or_break_a_string() -> None:
    (piece,) = datapieces.pieces("mail", ["</script><script>alert(1)</script>", "a b c"])
    text = piece[1]
    assert "</" not in text and " " not in text and " " not in text
    assert _rows(text) == ["</script><script>alert(1)</script>", "a b c"]  # intact when read


def test_pieces_are_written_only_when_changed_and_stale_ones_go(tmp_path: Path) -> None:
    folder = tmp_path / ".data"
    rows = ["x" * 400 for _ in range(10)]
    names = datapieces.write(folder, "identities", rows, limit=1500)
    assert len(names) > 2 and sorted(p.name for p in folder.iterdir()) == sorted(names)
    first = {p.name: p.stat().st_mtime_ns for p in folder.iterdir()}
    assert datapieces.write(folder, "identities", rows, limit=1500) == names
    assert {p.name: p.stat().st_mtime_ns for p in folder.iterdir()} == first  # untouched
    fewer = datapieces.write(folder, "identities", rows[:3], limit=1500)
    assert sorted(p.name for p in folder.iterdir()) == sorted(fewer) and len(fewer) < len(names)
    datapieces.write(folder, "mail", ["m"])
    datapieces.write(folder, "identities", [])  # (no rows, no pieces)
    assert [p.name for p in folder.iterdir()] == ["mail-1.js"]
    datapieces.write(folder, "mail", [])
    assert not folder.exists()  # (nothing left: the folder goes too)


# --- The index ------------------------------------------------------------------------------------


@pytest.fixture(scope="module")
def big(tmp_path_factory: pytest.TempPathFactory):
    pages.INLINE_LIMIT, pages.FIRST_SCREEN = 50, 10
    try:
        made = bigbox.build(tmp_path_factory.mktemp("big"), identities=120, mails=90, groups=60)
    finally:
        pages.INLINE_LIMIT, pages.FIRST_SCREEN = 250, 60
    text = made["index"].read_text(encoding="utf-8")
    return made, text


def _lists(site: Path) -> list[Path]:
    """The pieces of the long lists (not the find index's, which every index has)."""
    folder = site / ".data"
    return (
        [p for p in folder.glob("*.js") if not p.name.startswith("find-")]
        if folder.is_dir()
        else []
    )


def _section(text: str, name: str) -> str:
    return text.split(f'id="{name}"', 1)[1].split("</section>", 1)[0]


def test_a_long_list_keeps_only_its_first_screen_in_the_page(big) -> None:
    made, text = big
    people = _section(text, "people-section")
    assert people.count('<a class="tile"') == 10
    assert (
        'data-total="120"' in people and 'data-pieces="[&#34;.data/identities-1.js&#34;]"' in people
    )
    assert "Showing the first 10 of 120 people." in people
    groups = _section(text, "groups")
    assert groups.count('<a class="tile"') == 10 and 'data-total="60"' in groups
    mail = _section(text, "mail")
    assert mail.count("<li ") == 10 and 'data-total="90"' in mail
    assert "Showing the newest 10 of 90 mail conversations." in mail
    assert sorted(p.name for p in _lists(made["site"])) == [
        "groups-1.js",
        "identities-1.js",
        "mail-1.js",
    ]


def test_the_pieces_hold_the_rest_as_the_same_markup_in_the_same_order(big, tmp_path: Path) -> None:
    made, text = big
    pages.INLINE_LIMIT = 10_000  # the same box, whole in the page
    try:
        whole = bigbox.build(tmp_path, identities=120, mails=90, groups=60)["index"].read_text(
            encoding="utf-8"
        )
    finally:
        pages.INLINE_LIMIT = 250
    assert not _lists(tmp_path / "site")  # a list that fits is not made into data
    tiles = re.findall(r'<a class="tile" href="[^"]+" data-category.*?</a>', whole, re.S)
    assert len(tiles) == 120
    carried = _rows((made["site"] / ".data" / "identities-1.js").read_text(encoding="utf-8"))
    assert len(carried) == 110
    assert [re.sub(r"\s+", " ", r).strip() for r in carried] == [
        re.sub(r"\s+", " ", t).strip() for t in tiles[10:]
    ]
    # and the first ten in the page are the first ten of the whole
    first = re.findall(
        r'<a class="tile" href="[^"]+" data-category.*?</a>', _section(text, "people-section"), re.S
    )
    assert [re.sub(r"\s+", " ", t).strip() for t in first] == [
        re.sub(r"\s+", " ", t).strip() for t in tiles[:10]
    ]
    mails = _rows((made["site"] / ".data" / "mail-1.js").read_text(encoding="utf-8"))
    assert len(mails) == 80 and all(m.startswith("<li data-account=") for m in mails)


def test_the_text_of_a_name_in_a_piece_is_escaped(big) -> None:
    made, _ = big
    for row in _rows((made["site"] / ".data" / "identities-1.js").read_text(encoding="utf-8")):
        assert "<script" not in row.lower() and html.unescape(row)  # (names are text, never markup)


def test_a_box_that_shrinks_loses_its_pieces(tmp_path: Path) -> None:
    pages.INLINE_LIMIT, pages.FIRST_SCREEN = 50, 10
    try:
        site = bigbox.build(tmp_path, identities=120, mails=90, groups=60)["site"]
        assert _lists(site)
        pages.INLINE_LIMIT = 10_000
        bigbox.build(tmp_path, identities=120, mails=90, groups=60)
    finally:
        pages.INLINE_LIMIT, pages.FIRST_SCREEN = 250, 60
    assert not _lists(site)
