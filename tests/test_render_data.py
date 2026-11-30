"""Chattr in a box: its lists and entries as data, no person, group or index pages (InterfaceUpdates,
ticket 20261130-08). The program drawing the box (Caixa) names its loader (`callback`)."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from chattr.database_manager import DatabaseManager
from chattr.pages import render_pages
from chattr.render import Renderer

CALLBACK = "Caixa.piece"


def _roots(archive: Any) -> list[Path]:
    outputs = archive.root / "Output"
    return [archive.media, outputs / "Voicemail" / "Attachments",
            outputs / "GoogleVoice" / "Attachments", outputs / "Mail" / "Attachments"]  # fmt: skip


def _draw(archive: Any, out: Path, **more: Any) -> tuple[Renderer, list[Path]]:
    with DatabaseManager(archive.database) as db:
        renderer = Renderer(db)
        data = {"callback": CALLBACK, "lists": str(out.parent / f"{out.name}-lists.json")}
        written = render_pages(renderer, out, _roots(archive), pages_list=out.parent / f"{out.name}-pages.json",
                               data=data, **more)  # fmt: skip
    return renderer, written


def _piece(path: Path) -> dict[str, Any]:
    text = path.read_text(encoding="utf-8")
    assert text.startswith(CALLBACK + "(") and text.endswith(");\n")
    found: dict[str, Any] = json.loads(text[len(CALLBACK) + 1 : -3])
    return found


@pytest.fixture(scope="module")
def drawn(
    full_archive: Any, tmp_path_factory: pytest.TempPathFactory
) -> tuple[Renderer, Path, list[Path]]:
    out = tmp_path_factory.mktemp("box") / "Box"
    renderer, written = _draw(full_archive, out)
    return renderer, out, written


def test_no_person_group_or_index_page_but_the_conversations_are(drawn: Any) -> None:
    renderer, out, _ = drawn
    assert not (out / "index.html").exists()
    for spec in renderer.pages:
        page = out / spec.path
        if spec.kind in ("person", "group"):
            assert not page.exists(), spec.path
        else:
            assert page.is_file(), spec.path


def test_a_persons_entries_are_pieces_by_year(drawn: Any) -> None:
    renderer, out, written = drawn
    person = next(p for p in renderer.pages if p.kind == "person")
    pieces = sorted((out / person.folder / ".data").glob("entries-*-*.js"))
    assert pieces and set(pieces) <= set(written)
    first = _piece(pieces[0])
    assert first["key"].startswith("entries-") and first["n"] == 1 and first["of"] >= 1
    row = first["rows"][0]
    assert {"t", "source", "day", "label", "html"} <= set(row)
    assert row["html"].lstrip().startswith('<article class="entry')
    assert "<script" not in "".join(r["html"] for r in first["rows"])


def test_a_second_run_writes_no_piece(full_archive: Any, tmp_path: Path) -> None:
    out = tmp_path / "Box"
    _draw(full_archive, out)
    before = {p: p.stat().st_mtime_ns for p in out.rglob("entries-*.js")}
    _draw(full_archive, out)
    assert before and {p: p.stat().st_mtime_ns for p in out.rglob("entries-*.js")} == before


# --- The lists, the workers, and publish (T02) ----------------------------------------------------


def test_the_lists_name_every_person_group_mail_and_piece(drawn: Any) -> None:
    renderer, out, _ = drawn
    lists = json.loads((out.parent / f"{out.name}-lists.json").read_text(encoding="utf-8"))
    titles = {p["title"] for p in lists["people"]}
    assert titles == {p.title for p in renderer.pages if p.kind == "person"}
    assert {g["title"] for g in lists["groups"]} == {
        p.title for p in renderer.pages if p.kind == "group"
    }
    assert len(lists["mail"]) == sum(1 for p in renderer.pages if p.kind == "mail")
    person = lists["people"][0]
    assert {"title", "path", "items", "first", "last", "sources", "years", "named"} <= set(person)
    for year in person["years"]:
        assert year["pieces"] and all((out / piece).is_file() for piece in year["pieces"])
    assert sum(y["entries"] for y in person["years"]) >= 1


def test_several_workers_write_and_record_the_same_pieces(
    full_archive: Any, tmp_path: Path
) -> None:
    one, two = tmp_path / "One", tmp_path / "Two"
    _draw(full_archive, one)
    renderer, written = _draw(full_archive, two, workers=2, database=full_archive.database,
                              parallel_from=1)  # fmt: skip
    pieces = sorted(p.relative_to(one).as_posix() for p in one.rglob("entries-*.js"))
    assert pieces == sorted(p.relative_to(two).as_posix() for p in two.rglob("entries-*.js"))
    recorded = json.loads((tmp_path / "Two-pages.json").read_text(encoding="utf-8"))
    assert set(pieces) <= set(recorded)


def test_publish_index_in_a_box_writes_the_lists(full_archive: Any, tmp_path: Path) -> None:
    from chattr import commands
    from chattr.config import Settings

    settings = Settings.load(full_archive.database.parent.parent)
    lists = tmp_path / "lists.json"
    commands.publish_index(
        settings, out=tmp_path / "Box", data={"callback": CALLBACK, "lists": str(lists)}
    )
    assert not (tmp_path / "Box" / "index.html").exists()
    assert json.loads(lists.read_text(encoding="utf-8"))["people"]
