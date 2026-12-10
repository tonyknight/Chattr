"""The find index: names, other names, titles and tags, in pieces by first letter (ticket 20261201-09)."""

from __future__ import annotations

import json
import re
from pathlib import Path

from fixtures import family

from chattr import datapieces, find
from chattr.database_manager import DatabaseManager
from chattr.pages import render_pages
from chattr.render import Renderer

EXTRA = [
    {
        "n": "Checking Statement",
        "k": "document",
        "h": "Documents/PDF/2024/Banco/a.pdf",
        "s": "2024 · Banco",
        "a": ["Travel"],
    },
    {"n": "Travel", "k": "tag", "h": "Documents/PDF/PDF.html", "s": "1 document", "a": []},
    {"n": "ignored", "k": "unknown", "h": "x", "s": "", "a": []},  # (not a kind of row)
]


def _read(path: Path) -> list:
    text = path.read_text(encoding="utf-8")
    return json.loads(text[len("Caixa.piece(") : -3])["rows"]


def _drawn(archive, out: Path, **options) -> dict:
    with DatabaseManager(archive.database) as db:
        render_pages(
            Renderer(db),
            out,
            overview={
                "find": EXTRA,
                "identity_aliases": {family.ANA.name: ["Aninha Çosta"]},
                **options,
            },
        )
    manifest = {r["l"]: r["p"] for r in _read(out / ".data" / "find-1.js")}
    return {
        letter: [row for piece in pieces for row in _read(out / piece)]
        for letter, pieces in manifest.items()
    }


def test_letters_are_a_to_z_a_digit_or_anything_else() -> None:
    assert [find.letter(w) for w in ("Ana", "çosta", "Édith", "2024", "(x)", "")] == [
        "a",
        "c",
        "e",
        "0",
        "_",
        "_",
    ]


def test_a_row_is_found_under_the_first_letter_of_every_word_of_its_names(
    full_archive, tmp_path: Path
) -> None:
    by_letter = _drawn(full_archive, tmp_path)
    names = lambda letter: {r["n"] for r in by_letter.get(letter, [])}  # noqa: E731
    first, last = family.ANA.name.split()[0], family.ANA.name.split()[-1]
    assert family.ANA.name in names(find.letter(first)) and family.ANA.name in names(
        find.letter(last)
    )
    assert family.ANA.name in names("a")  # (and under its other name's letter: Aninha)
    assert family.ANA.name in names("c")  # (Çosta: accents aside)
    assert {"Checking Statement", "Travel"} <= names("c") | names("t")
    document = next(r for r in by_letter["t"] if r["n"] == "Travel" and r["k"] == "tag")
    assert document["h"] == "Documents/PDF/PDF.html"
    assert "ignored" not in {r["n"] for rows in by_letter.values() for r in rows}


def test_each_row_says_what_it_is_and_where_it_goes(full_archive, tmp_path: Path) -> None:
    by_letter = _drawn(full_archive, tmp_path)
    rows = {(r["k"], r["n"]): r for rs in by_letter.values() for r in rs}
    ana = rows[("identity", family.ANA.name)]
    assert (
        ana["h"].startswith("People/")
        and ana["h"].endswith(".html")
        and ana["s"].startswith("Person")
    )
    assert "Aninha Çosta" in ana["a"]
    assert rows[("document", "Checking Statement")]["s"] == "2024 · Banco"
    assert {k for k, _ in rows} <= set(find.KINDS)


def test_the_page_loads_a_piece_by_letter_from_a_small_manifest(
    full_archive, tmp_path: Path
) -> None:
    _drawn(full_archive, tmp_path)
    folder = tmp_path / ".data"
    manifest = _read(folder / "find-1.js")
    assert all(re.fullmatch(r"[a-z0_]", row["l"]) for row in manifest)
    assert all(
        p.startswith(".data/find-") and (tmp_path / p).is_file()
        for row in manifest
        for p in row["p"]
    )


def test_pieces_of_letters_nothing_is_found_under_any_more_are_taken_away(
    full_archive, tmp_path: Path
) -> None:
    _drawn(full_archive, tmp_path)
    assert (tmp_path / ".data" / "find-t-1.js").is_file()
    with DatabaseManager(full_archive.database) as db:
        render_pages(
            Renderer(db),
            tmp_path,
            overview={"find": [r for r in EXTRA if r["n"] == "Checking Statement" and not r["a"]]},
        )
    manifest = {r["l"] for r in _read(tmp_path / ".data" / "find-1.js")}
    on_disk = {p.name for p in (tmp_path / ".data").glob("find-?-*.js")}
    assert on_disk == {
        f"find-{letter}-1.js" for letter in manifest
    }  # no piece is left that the manifest does not name


def test_a_name_nobody_gave_is_not_found_by_name() -> None:
    cards = [{"title": "+1 555 0100", "named": False, "href": "People/x.html"}]
    assert find.rows(cards, [], {}, {}) == []


def test_the_find_box_is_in_the_sidebar_hidden_until_its_script_runs_and_only_when_asked_for(
    full_archive, tmp_path: Path
) -> None:
    _drawn(full_archive, tmp_path)
    text = (tmp_path / "index.html").read_text(encoding="utf-8")
    sidebar = text.split('<nav class="sidebar"', 1)[1].split("</nav>", 1)[0]
    assert re.search(r'<form class="find" role="search" data-home="index.html" hidden>', sidebar)
    assert sidebar.index('class="find"') < sidebar.index('data-view="dashboard"')  # at the top
    assert text.count("/* The box's find box:") == 1 and "<script>/* The box's find box:" in text
    other = tmp_path / "other"
    with DatabaseManager(full_archive.database) as db:
        render_pages(Renderer(db), other)
    plain = (other / "index.html").read_text(encoding="utf-8")
    assert 'class="find"' not in plain and "The box's find box" not in plain
    assert not (other / ".data").exists()  # (Chattr alone writes no find index)


def test_a_programs_posts_and_albums_are_rows() -> None:
    """Social, ticket 20261210-13: Caixa's social posts and albums are found too."""
    found = find.rows([], [], {}, {}, [
        {"n": "Fourth of July at the lake", "k": "post", "h": "Social/Facebook/Posts/Posts.html#post-1", "s": "Facebook · 2016", "a": []},
        {"n": "Mobile uploads", "k": "album", "h": "Social/Facebook/Photos/Photos.html#album-1", "s": "Facebook album", "a": []},
        {"n": "Something else", "k": "spaceship", "h": "x.html", "s": "", "a": []},
    ])  # fmt: skip
    assert [(r["k"], r["n"]) for r in found] == [("post", "Fourth of July at the lake"), ("album", "Mobile uploads")]
    script = (Path(find.__file__).parent / "templates" / "find.js").read_text(encoding="utf-8")
    assert '["post", "Posts"]' in script and '["album", "Albums"]' in script
