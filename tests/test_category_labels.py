"""A third line under each identity says where it is sorted (a maintainer's request, 2026-12-03):
its category, and "Category/Subcategory" when it is in one."""

from __future__ import annotations

import html
import re
from pathlib import Path

from fixtures import family

from chattr.database_manager import DatabaseManager
from chattr.pages import render_pages
from chattr.render import Renderer

SUBS = {
    "tree": [
        {"id": 1, "category": "business", "parent_id": None, "name": "Vendor", "people": 1},
        {"id": 2, "category": "business", "parent_id": 1, "name": "Local", "people": 1},
        {"id": 3, "category": "family", "parent_id": None, "name": "Cousins", "people": 0},
    ],
    "placed": {family.ANA.name: "1", family.JOAO.name: "2"},
}


def _cat(text: str, name: str) -> str:
    start = text.index(f'<span class="name">{html.escape(name, quote=False)}</span>')
    tile = text[start : text.index("</a>", start)]
    return html.unescape(re.search(r'<span class="cat">([^<]*)</span>', tile).group(1))


def test_each_tile_says_where_the_identity_is_sorted(full_archive, tmp_path: Path) -> None:
    with DatabaseManager(full_archive.database) as db:
        render_pages(
            Renderer(db), tmp_path, subcategories=SUBS,
            categories={family.ANA.name: "business", family.JOAO.name: "business"},
        )
    text = (tmp_path / "index.html").read_text(encoding="utf-8")
    assert _cat(text, family.ANA.name) == "Business/Vendor"
    assert _cat(text, family.JOAO.name) == "Business/Vendor/Local"  # a subcategory of a subcategory


def test_a_category_alone_and_an_identity_not_sorted_yet(full_archive, tmp_path: Path) -> None:
    with DatabaseManager(full_archive.database) as db:
        render_pages(Renderer(db), tmp_path, categories={family.ANA.name: "family"})
    text = (tmp_path / "index.html").read_text(encoding="utf-8")
    assert _cat(text, family.ANA.name) == "Family"
    named = [n for n in re.findall(r'<span class="name">([^<]+)</span>', text) if n != family.ANA.name]
    assert named and _cat(text, html.unescape(named[0])) in {"Unassigned", "Unrecognized"}


def test_the_line_is_the_orange_of_the_counts_and_all_has_its_toggle(full_archive, tmp_path: Path) -> None:
    with DatabaseManager(full_archive.database) as db:
        render_pages(Renderer(db), tmp_path)
    text = (tmp_path / "index.html").read_text(encoding="utf-8")
    orange = re.search(r"\.sidebar a \.n \{[^}]*color:(#[0-9A-Fa-f]{6})", text) or re.search(r"\.cnt \{[^}]*color:(#[0-9A-Fa-f]{6})", text)
    line = re.search(r"\.tile \.cat \{[^}]*color:(#[0-9A-Fa-f]{6})", text)
    assert line and orange and line.group(1).lower() == orange.group(1).lower()
    assert 'id="only-unassigned"' in text and "Unassigned only" in text
