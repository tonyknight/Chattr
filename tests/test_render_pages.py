"""Person and group pages (one each, every year): escaped content, anchors, badges, calendars,
entries, links, data island."""

from __future__ import annotations

import html
import json
import re
from pathlib import Path
from urllib.parse import unquote

import pytest
from fixtures import family

from chattr.database_manager import DatabaseManager
from chattr.pages import render_pages
from chattr.records import AttachmentRecord, ConversationRecord, MessageRecord, ReactionRecord
from chattr.render import Renderer, compact, expand


@pytest.fixture(scope="module")
def site(full_archive, tmp_path_factory: pytest.TempPathFactory):
    out = tmp_path_factory.mktemp("site")
    outputs = full_archive.root / "Output"
    roots = [
        full_archive.media,
        outputs / "Voicemail" / "Attachments",
        outputs / "GoogleVoice" / "Attachments",
        outputs / "Mail" / "Attachments",
    ]
    with DatabaseManager(full_archive.database) as db:
        renderer = Renderer(db)
        written = render_pages(renderer, out, roots)
    return renderer, out, written


def _spec(site, kind: str, title: str):
    renderer, _, _ = site
    return next(p for p in renderer.pages if (p.kind, p.title) == (kind, title))


def _page(site, kind: str, title: str, year: int | None = None) -> tuple[Path, str]:
    """The page, or (with a year) its head, that year's calendar and that year's messages."""
    _, out, _ = site
    path = out / _spec(site, kind, title).path
    text = path.read_text(encoding="utf-8")
    if year is None:
        return path, text
    head = text[: text.index('<section class="calendars"')]
    calendar = text[text.index(f'<details class="calendar" id="cal-{year}"') :]
    calendar = calendar[: calendar.index("</details>")]
    block = text[text.index(f'<section class="year-block" id="y-{year}"') :]
    block = block[: block.index("</section>")]
    return path, head + calendar + block


def test_every_person_and_group_page_is_written_at_its_planned_path(site) -> None:
    renderer, out, written = site
    planned = {out / p.path for p in renderer.pages if p.kind in ("person", "group")}
    assert planned <= set(written) and all(p.is_file() for p in planned)
    assert (out / "People" / family.ANA.name / f"{family.ANA.name}.html").is_file()
    assert not (out / "People" / family.ANA.name / "index.html").exists()  # one page, not a set


def test_pages_are_self_contained(site) -> None:
    _, text = _page(site, "person", family.ANA.name)
    assert "<link " not in text and "<script src" not in text and "@import" not in text
    assert "<style>" in text and "prefers-color-scheme: dark" in text
    # the lightbox, the person page's filters and the data island; nothing is loaded from elsewhere
    assert text.lower().count("</script>") == 3
    # the one request a page can make is the served search, to Caixa's own address
    assert re.findall(r"fetch\(([^,]+),", text) == ['"/api/caixa/rpc"']


def _scripts(text: str) -> list[str]:
    return re.findall(r"<script>(.*?)</script>", text, re.S)


def _template(name: str) -> str:
    import chattr

    text = (Path(chattr.__file__).resolve().parent / "templates" / name).read_text(encoding="utf-8")
    return text[:-1] if text.endswith("\n") else text


def test_a_person_page_runs_only_the_lightbox_and_its_own_filters_exactly_as_templated(
    site,
) -> None:
    """Caixa lets a page run only scripts whose hash it knows, which it works out from the template
    (without its last newline, as Jinja includes it): the page must carry each unchanged."""
    _, text = _page(site, "person", family.ANA.name)
    lightbox, person = _scripts(text)
    assert ".attachment a > img" in lightbox and "lightbox" in lightbox
    assert lightbox == _template("lightbox.js")
    assert person == _template("person.js")


def test_every_picture_is_still_a_link_to_its_file(site) -> None:
    _, text = _page(site, "person", family.ANA.name)
    pictures = re.findall(r'<a href="([^"]+)"><img src="([^"]+)"', text)
    assert pictures and all(link == source for link, source in pictures)


def test_a_long_page_lays_out_only_what_is_on_screen(site) -> None:
    _, text = _page(site, "person", family.ANA.name)
    assert re.search(r"\.day \{[^}]*content-visibility:\s*auto", text)
    assert 'loading="lazy"' in text and 'preload="none"' in text


def test_every_message_has_one_stable_anchor(site) -> None:
    spec = _spec(site, "person", family.ANA.name)
    _, text = _page(site, "person", family.ANA.name)
    for message_id in spec.message_ids:
        assert text.count(f'id="m-{html.escape(message_id)}"') == 1


def test_platform_badges_name_the_service(site) -> None:
    _, text = _page(site, "person", family.ANA.name, 2023)
    assert 'class="badge s-imessage">iMessage<' in text
    _, voice = _page(site, "person", family.ANA.name, 2018)
    assert 'class="badge s-google-voice">Google Voice<' in voice


def test_dates_have_separators_and_the_calendar_links_to_them(site) -> None:
    _, text = _page(site, "person", family.ANA.name, 2024)
    assert 'id="date-2024-03-01"' in text and 'id="date-2024-03-02"' in text
    assert re.search(r'<a href="#date-2024-03-01"[^>]*title="6 messages"', text)
    assert 'href="#date-2024-03-05"' not in text  # a day with no messages is not a link
    assert text.count('class="month"') == 12
    _, whole = _page(site, "person", family.ANA.name)
    assert len(re.findall(r'class="calendar[ "]', whole)) == 6  # one for each of her six years


def test_the_times_show_their_offset_precision_and_zone(site) -> None:
    _, voice = _page(site, "person", family.ANA.name, 2018)
    assert "17:40:12" in voice and "−05:00" in voice  # Google Voice states its offset
    _, imessage = _page(site, "person", family.ANA.name, 2023)
    assert ">UTC<" in imessage
    _, android = _page(site, "person", family.RUI.name, 2024)
    assert ">10:01</time>" in android and ">10:01:00</time>" not in android  # minute stays minute
    assert "zone unknown" in android


def test_calls_and_voicemail_have_their_own_entries(site) -> None:
    _, voice = _page(site, "person", family.ANA.name, 2018)
    assert "Received call" in voice and "5:12" in voice and "Placed call" in voice
    assert "Hi Mãe, it&#39;s Ana. I&#39;m running late" in voice  # the transcript, escaped
    assert "<audio controls" in voice
    _, unknown = _page(site, "person", family.UNKNOWN_HANDLE, 2018)
    assert "Missed call" in unknown
    _, vm = _page(site, "person", family.ANA.name, 2022)
    assert "Voicemail" in vm and "Hi Mum, call me back." in vm and "0:14" in vm


def test_attachment_links_point_at_files_that_exist(site) -> None:
    path, text = _page(site, "person", family.ANA.name, 2024)
    sources = re.findall(r'<img [^>]*src="([^"]+)"', text)
    assert len(sources) == 1
    assert (path.parent / unquote(sources[0])).is_file()
    path, text = _page(site, "person", family.ANA.name, 2022)
    audio = re.findall(r'<audio[^>]*>\s*<source src="([^"]+)"', text)
    assert audio and (path.parent / unquote(audio[0])).is_file()


def test_standing_reactions_show_and_removed_ones_do_not(site) -> None:
    _, text = _page(site, "person", family.ANA.name, 2016)
    assert "Liked · " in text.split('id="chattr-data"')[0]
    _, photos = _page(site, "person", family.ANA.name, 2023)
    assert "Loved" not in photos.split('id="chattr-data"')[0]  # added, then removed


def test_a_shared_link_is_a_link_and_not_part_of_the_text(site) -> None:
    _, text = _page(site, "person", family.JOAO.name, 2019)
    assert 'href="https://example.org/tasca-do-ze"' in text
    assert "Tasca do Zé — cozinha tradicional" in text and 'rel="noopener noreferrer"' in text
    assert "[Shared Link" not in text


def test_the_year_bar_goes_to_each_year_on_the_page(site) -> None:
    _, text = _page(site, "person", family.ANA.name)
    links = re.findall(r'<a class="year" href="#y-(\d{4})">(\d{4})</a>', text)
    assert [y for y, _ in links] == ["2016", "2018", "2022", "2023", "2024", "2025"]
    for year, _ in links:
        assert f'<section class="year-block" id="y-{year}"' in text
    assert 'href="#end">Latest</a>' in text and 'id="end"' in text


def test_the_calendar_is_at_the_top_not_between_the_messages(site) -> None:
    """One calendar block under the year bar, a fold for each year (the newest open); none among
    the messages."""
    _, text = _page(site, "person", family.ANA.name)
    top, main = text[: text.index("<main>")], text[text.index("<main>") :]
    assert 'class="calendar' not in main and 'class="month"' not in main
    folds = re.findall(r'<details class="calendar" id="cal-(\d{4})"( open)?>', top)
    assert [y for y, _ in folds] == ["2025", "2024", "2023", "2022", "2018", "2016"]  # newest first
    assert [bool(o) for _, o in folds] == [True, False, False, False, False, False]
    assert top.index('<nav class="years"') < top.index('<section class="calendars"')
    assert re.search(r'<summary>2024 <span class="count">[^<]+</span></summary>', top)


def test_system_notices_and_owner_messages_are_styled_apart(site) -> None:
    _, text = _page(site, "person", family.ANA.name, 2024)
    assert 'class="entry system' in text and "end-to-end encrypted" in text
    assert 'class="entry sent' in text and 'class="entry received' in text


def test_the_data_island_matches_the_planned_document(site) -> None:
    renderer, out, _ = site
    spec = _spec(site, "person", family.ANA.name)
    text = (out / spec.path).read_text(encoding="utf-8")
    island = re.search(
        r'<script type="application/json" id="chattr-data">(.*?)</script>', text, re.S
    )
    assert island is not None
    stored = json.loads(island.group(1))
    assert stored == json.loads(json.dumps(compact(renderer.document(spec))))
    assert expand(stored) == json.loads(json.dumps(renderer.document(spec)))
    assert '"translation":null' not in island.group(1)  # empty fields are left out


# --- Hostile content ------------------------------------------------------------------------

HOSTILE = '<script>alert(1)</script> & "quoted" <img src=x onerror=alert(1)> </script>'


@pytest.fixture
def hostile(tmp_path: Path):
    with DatabaseManager(tmp_path / "t.sqlite") as db:
        db.upsert(
            ConversationRecord("WhatsApp", "evil", name="Evil <b>Name</b>"),
            [
                MessageRecord(
                    timestamp=family.at(2024, 5, 1, 9, 0),
                    sender="<i>Mallory</i>",
                    sender_name="<i>Mallory</i>",
                    body=HOSTILE + "\nsecond line with a separator",
                    service_specific={
                        "shared_link": "javascript:alert(1)",
                        "link_text": "<b>click</b>",
                    },
                    attachments=(
                        AttachmentRecord(
                            "a" * 64, '"><script>x</script>.png', "image/png", 3, "../../etc/x"
                        ),
                    ),
                    reactions=(ReactionRecord("Liked", "<u>Eve</u>"),),
                ),
                MessageRecord(
                    timestamp=family.at(2024, 5, 1, 9, 1),
                    sender="<i>Mallory</i>",
                    sender_name="<i>Mallory</i>",
                    body="plain",
                    service_specific={"shared_link": "https://ok.example/x?a=1&b=2"},
                ),
            ],
        )
        db.commit()
        renderer = Renderer(db)
        written = render_pages(renderer, tmp_path / "out", [tmp_path / "files"])
    return renderer, tmp_path / "out", written


def test_html_and_script_in_content_render_as_text(hostile) -> None:
    renderer, out, written = hostile
    text = written[0].read_text(encoding="utf-8")
    assert "&lt;script&gt;alert(1)&lt;/script&gt;" in text
    assert "<script>alert" not in text and "onerror=alert(1)>" not in text
    assert "&lt;i&gt;Mallory&lt;/i&gt;" in text and "<i>Mallory</i>" not in text
    # the lightbox, the filters and the island are the only scripts: nothing from the content runs
    assert text.lower().count("</script>") == 3
    assert "<br>" in text and "second line" in text
    assert "<title>&lt;i&gt;Mallory&lt;/i&gt;</title>" in text


def test_the_data_island_cannot_break_out(hostile) -> None:
    _, _, written = hostile
    text = written[0].read_text(encoding="utf-8")
    island = re.search(r'id="chattr-data">(.*?)</script>', text, re.S)
    assert island is not None
    assert "</script" not in island.group(1).lower() and " " not in island.group(1)
    data = json.loads(island.group(1))
    assert data["messages"][0]["body"].startswith(HOSTILE)  # intact after parsing


def test_only_http_links_become_links(hostile) -> None:
    _, _, written = hostile
    text = written[0].read_text(encoding="utf-8")
    assert "javascript:" not in text.split('id="chattr-data"')[0]
    assert 'href="https://ok.example/x?a=1&amp;b=2"' in text


def test_an_attachment_path_cannot_escape_the_roots(hostile) -> None:
    _, _, written = hostile
    text = written[0].read_text(encoding="utf-8")
    assert "etc/x" not in text.split('id="chattr-data"')[0]
    assert "&lt;script&gt;x&lt;/script&gt;.png" in text  # shown by name, as text


# --- Colour and the way back to the top ----------------------------------------------------------


def _css_vars(page: str, dark: bool = False) -> dict[str, str]:
    block = re.findall(r":root \{([^}]*)\}", page)[1 if dark else 0]
    return dict(re.findall(r"--([\w-]+):\s*(#[0-9a-fA-F]{6})", block))


def _rgb(colour: str) -> tuple[int, int, int]:
    return int(colour[1:3], 16), int(colour[3:5], 16), int(colour[5:7], 16)


def _luminance(colour: str) -> float:
    channels = [c / 255 for c in _rgb(colour)]
    lin = [c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4 for c in channels]
    return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2]


def _is_orange(colour: str) -> bool:
    red, green, blue = _rgb(colour)
    return red > green > blue


def test_the_heat_map_is_four_steps_of_orange_darker_for_busier_days(site) -> None:
    _, page = _page(site, "person", family.ANA.name, 2024)
    light = _css_vars(page)
    steps = [light[f"l{n}"] for n in (1, 2, 3, 4)]
    assert all(_is_orange(step) for step in steps)
    assert [_luminance(s) for s in steps] == sorted((_luminance(s) for s in steps), reverse=True)
    assert "#FA9237".lower() in [s.lower() for s in steps]  # qromaOrange is one of the steps


def test_in_the_dark_the_busiest_days_stand_out_most(site) -> None:
    _, page = _page(site, "person", family.ANA.name, 2024)
    dark = _css_vars(page, dark=True)
    steps = [dark[f"l{n}"] for n in (1, 2, 3, 4)]
    assert all(_is_orange(step) for step in steps)
    assert [_luminance(s) for s in steps] == sorted(_luminance(s) for s in steps)


def test_nothing_on_the_page_is_green_any_more(site) -> None:
    _, page = _page(site, "person", family.ANA.name, 2024)
    for mode in (False, True):
        for name, colour in _css_vars(page, dark=mode).items():
            red, green, blue = _rgb(colour)
            assert not (green > red and green > blue), f"--{name} {colour} is green"


def test_dates_are_orange_and_readable(site) -> None:
    _, page = _page(site, "person", family.ANA.name, 2024)
    assert re.search(r"\.date-separator a \{[^}]*color:\s*var\(--date\)", page)
    for mode in (False, True):
        colours = _css_vars(page, dark=mode)
        assert _is_orange(colours["date"])
        lighter, darker = sorted(
            (_luminance(colours["date"]), _luminance(colours["bg"])), reverse=True
        )
        assert (lighter + 0.05) / (darker + 0.05) >= 4.5  # readable text, not just decoration


def test_clicking_a_date_goes_back_to_the_top(site) -> None:
    _, page = _page(site, "person", family.ANA.name, 2024)
    assert '<body id="top">' in page
    headings = re.findall(r'<h3 class="date-separator" id="date-[\d-]+">(.*?)</h3>', page)
    assert headings
    for heading in headings:
        assert re.fullmatch(r'<a href="#top" title="Back to the top">[^<]+</a>', heading)


# --- A page for each person, and pages that go away ----------------------------------------------


def test_a_persons_page_sums_up_all_that_came_from_them(site) -> None:
    renderer, out, written = site
    _, page = _page(site, "person", family.ANA.name)
    assert f"<h1>{family.ANA.name}</h1>" in page
    for service in ("iMessage", "WhatsApp", "Google Voice", "Voicemail"):
        assert f">{service}</span>" in page  # every source she is in, with its count
    total = len(_spec(site, "person", family.ANA.name).message_ids)
    assert f"{total} items, from 2016-" in page
    assert out / "People" / family.ANA.name / f"{family.ANA.name}.html" in written


def test_a_persons_page_links_their_groups_and_their_mail(site) -> None:
    _, page = _page(site, "person", family.JOAO.name)
    group = family.GROUP_NAME.replace(" ", "%20")
    assert f'href="../../Groups/{group}/{group}.html"' in page
    assert "<summary>Mail (" in page and 'href="../../Mail/' in page


def test_a_groups_page_links_its_members(site) -> None:
    _, page = _page(site, "group", family.GROUP_NAME)
    assert "People in this group" in page
    ana = family.ANA.name.replace(" ", "%20")
    assert f'href="../../People/{ana}/{ana}.html"' in page


def test_a_page_links_back_to_everyone(site) -> None:
    _, page = _page(site, "person", family.ANA.name)
    assert '<a class="home-button" href="../../index.html#all">&larr; All people</a>' in page
    assert page.index("home-button") < page.index("<h1>")  # near the top


def test_the_top_index_links_each_persons_page(site) -> None:
    _, out, _ = site
    text = (out / "index.html").read_text(encoding="utf-8")
    ana = family.ANA.name.replace(" ", "%20")
    assert f'<a class="tile" href="People/{ana}/{ana}.html"' in text
    assert "2016–2025" in text  # the years her page spans


def test_pages_that_are_no_longer_wanted_are_removed(tmp_path: Path) -> None:
    from datetime import datetime, timezone

    database = tmp_path / "chattr.sqlite"
    out = tmp_path / "out"
    with DatabaseManager(database) as db:
        db.upsert(
            ConversationRecord("WhatsApp", "c1", name="+15550101", participants=("+15550101",)),
            [
                MessageRecord(
                    timestamp=datetime(2024, 3, 1, tzinfo=timezone.utc),
                    sender="+15550101",
                    body="olá",
                )
            ],
            db.start_import("WhatsApp", "test"),
        )
        db.commit()
        render_pages(Renderer(db), out)
        old = out / "People" / "+15550101"
        assert (old / "+15550101.html").is_file()
        (old / "notes.txt").write_text("mine")  # something a person put there
        db.connection.execute("UPDATE handles SET person = ?", (family.ANA.name,))
        db.commit()
        render_pages(Renderer(db), out)
    assert (out / "People" / family.ANA.name / f"{family.ANA.name}.html").is_file()
    assert sorted(p.name for p in old.iterdir()) == ["notes.txt"]  # only Chattr's pages went


# --- The index: categories, tiles, dashboard -------------------------------------------------------


def _tiles(text: str) -> dict[str, str]:
    """{name on the tile: its data-category}."""
    found = re.findall(
        r'<a class="tile" href="People/[^"]+" data-category="([^"]*)"[^>]*>\s*'
        r'<span class="face[^"]*"[^>]*>[^<]*</span><span class="name">([^<]+)</span>',
        text,
    )
    return {html.unescape(name): category for category, name in found}


def test_people_are_tiles_sorted_into_categories(full_archive, tmp_path: Path) -> None:
    with DatabaseManager(full_archive.database) as db:
        render_pages(
            Renderer(db), tmp_path, categories={family.ANA.name: "family"}, title="Our box"
        )
    text = (tmp_path / "index.html").read_text(encoding="utf-8")
    tiles = _tiles(text)
    assert tiles[family.ANA.name] == "family"
    assert tiles[family.JOAO.name] == ""  # named, not sorted yet: unassigned
    assert tiles[family.UNKNOWN_HANDLE] == "unrecognized"  # a number nobody named
    assert f'data-name="{family.ANA.name}"' in text
    assert f'data-name="{family.UNKNOWN_HANDLE}"' not in text  # only named people can be sorted
    # someone nobody named carries their numbers, to be named or removed from the index
    handles = re.findall(r'data-handles="([^"]*)"', text)
    assert handles and any(
        {"identifier": family.UNKNOWN_HANDLE}.items() <= h.items()
        for found in handles
        for h in json.loads(html.unescape(found))
    )
    for view in ("all", "family", "friends", "business", "acquaintance", "unrecognized",
                 "unassigned", "groups", "mail"):  # fmt: skip
        assert f'data-view="{view}"' in text
    assert "<title>Our box</title>" in text
    assert 'id="count"' in text and 'id="picked"' in text  # the footer


def test_a_tile_shows_initials_counts_and_a_tip_with_each_source(site) -> None:
    _, out, _ = site
    text = (out / "index.html").read_text(encoding="utf-8")
    start = text.index(f'<span class="name">{family.ANA.name}</span>')
    tile = text[text.rindex('<a class="tile"', 0, start) : text.index("</a>", start)]
    assert '<span class="face h' in tile and ">AC</span>" in tile
    assert 'role="tooltip"' in tile
    for service in ("WhatsApp", "iMessage", "Google Voice", "Voicemail"):
        assert f"{service}<b>" in tile


def test_the_dashboard_counts_each_source_and_its_files(site) -> None:
    renderer, out, _ = site
    text = (out / "index.html").read_text(encoding="utf-8")
    dashboard = text[
        text.index('<section class="dashboard"') : text.index(
            "</section>", text.index('<section class="dashboard"')
        )
    ]
    for service in {m["service"] for m in renderer.messages.values()}:
        assert f">{service}</span></td>" in dashboard
    assert f"<b>{len(renderer.messages)}</b><span>items</span>" in dashboard
    assert re.search(r"<td class=\"num\">[\d,.]+ (bytes|KB|MB)</td>", dashboard)
    assert "built-in method" not in text


def _overview(text: str) -> str:
    start = text.index('<section class="overview"')
    return text[start : text.index("</section>", start)]


OVERVIEW = {
    "documents": {
        "items": 15,
        "files": 15,
        "bytes": 2048,
        "line": "PDF · 9 authors",
        "months": {"2019-03": 4, "2024-03": 11},
        "first": "2019-03-02",
        "last": "2024-03-30",
    },
    "needs": [{"label": "Names to match", "count": 4, "href": "#unrecognized", "act": "Match"}],
    "recent": [{"date": "2026-11-28", "name": "Documents", "added": "15 added"}],
    "kinds": "3 people · 2 businesses",
}


def test_the_dashboard_view_shows_what_the_box_holds(full_archive, tmp_path: Path) -> None:
    with DatabaseManager(full_archive.database) as db:
        render_pages(Renderer(db), tmp_path)
    text = (tmp_path / "index.html").read_text(encoding="utf-8")
    overview = _overview(text)
    assert 'aria-label="Dashboard"' in overview
    assert (
        '<span class="k">items</span>' in overview and '<span class="k">on disk</span>' in overview
    )
    assert "Messages" in overview and "Documents" not in overview  # nothing for what is not held
    assert (
        "Needs you" not in overview and "Recently added" not in overview
    )  # Chattr alone has neither
    assert 'href="#dashboard" data-view="dashboard"' in text


def test_documents_are_a_source_like_the_others(full_archive, tmp_path: Path) -> None:
    with DatabaseManager(full_archive.database) as db:
        renderer = Renderer(db)
        render_pages(renderer, tmp_path, overview=OVERVIEW)
        items = len(renderer.messages)
    text = (tmp_path / "index.html").read_text(encoding="utf-8")
    overview = _overview(text)
    # a card, a colour in the timeline, its own line; no "Most:" line (it overflowed on small screens)
    assert 'class="k">Documents</span><b>15</b>' in overview and "PDF · 9 authors" in overview
    assert 'class="ov-documents"' in overview and "Most:" not in overview
    # each identity category has its colour dot beside its name, as in the bar above it
    assert '<i class="ov-unrecognized"></i>Unrecognized' in overview
    # a row in the All view's table, and a part of every total
    table = text[text.index('<table class="sources"') : text.index("</table>")]
    assert '>Documents</span></td><td class="num">15</td>' in table
    assert f"<b>{items + 15}</b><span>items</span>" in text
    assert "2019-03-02" in table and "2024-03-30" in table
    # what needs the owner: only what is waiting, its button only for Caixa running
    assert "Names to match" in overview and "Identities to sort" in overview  # Joao is not sorted
    assert "data-served hidden>Sort</a>" in overview and "data-served hidden>Match</a>" in overview
    assert "3 people · 2 businesses" in overview and "2026-11-28" in overview


def test_the_timeline_leaves_out_years_with_ten_items_or_fewer(
    full_archive, tmp_path: Path
) -> None:
    sparse = {
        "documents": {
            "items": 74,
            "months": {"2003-01": 3, "2004-01": 10, "2005-01": 31, "2006-01": 30},
        }
    }
    with DatabaseManager(full_archive.database) as db:
        render_pages(Renderer(db), tmp_path, overview=sparse)
    overview = _overview((tmp_path / "index.html").read_text(encoding="utf-8"))
    bars = re.findall(r'<div class="y" title="(\d{4}): ', overview)
    assert "2005" in bars and "2006" in bars  # the years with the data
    assert "2003" not in bars and "2004" not in bars  # 3 items, and exactly 10, are left out
    assert bars == sorted(bars)
    note = re.search(r"(\d+) years? with 10 items or fewer", overview)
    assert note is not None and int(note.group(1)) >= 2
    ticks = re.search(r'<div class="ov-axis"[^>]*>((?:<span>\d{4}</span>)+)</div>', overview)
    assert ticks is not None  # a year under each bar while there are few of them
    assert re.findall(r"\d{4}", ticks.group(1)) == bars


def test_a_box_of_only_small_years_still_draws_its_timeline(hostile) -> None:
    """Two messages in one year: nothing is left out, rather than an empty chart."""
    _, out, _ = hostile
    overview = _overview((out / "index.html").read_text(encoding="utf-8"))
    assert re.findall(r'<div class="y" title="(\d{4}): ', overview) == ["2024"]
    assert "not shown" not in overview


def test_a_business_category_tile_has_a_square_face_and_no_chips(
    full_archive, tmp_path: Path
) -> None:
    """Business is a category (D25): what is in it is drawn square; there is no kind of its own."""
    with DatabaseManager(full_archive.database) as db:
        render_pages(
            Renderer(db),
            tmp_path,
            categories={family.JOAO.name: "business", family.ANA.name: "family"},
        )
    text = (tmp_path / "index.html").read_text(encoding="utf-8")
    start = text.index(f'<span class="name">{family.JOAO.name}</span>')
    tile = text[text.rindex('<a class="tile"', 0, start) : start]
    assert 'class="face h' in tile and ' sq"' in tile
    ana = text[
        text.rindex(
            '<a class="tile"', 0, text.index(f'<span class="name">{family.ANA.name}</span>')
        ) :
    ].split("</a>")[0]
    assert " sq" not in ana.split('class="name"')[0]
    for gone in ('id="kinds"', "data-set-kind", "data-kind", "All kinds", "Businesses <span"):
        assert gone not in text


def test_tiles_carry_what_the_filter_and_the_sort_use(full_archive, tmp_path: Path) -> None:
    """Each tile has its words (name, aliases, handles: accents and case aside) and its last day;
    the toolbar and the letter rail wait for the script."""
    with DatabaseManager(full_archive.database) as db:
        render_pages(
            Renderer(db),
            tmp_path,
            overview={"identity_aliases": {family.ANA.name: ["Aninha Çosta"]}},
        )
    text = (tmp_path / "index.html").read_text(encoding="utf-8")
    start = text.index(f'<span class="name">{family.ANA.name}</span>')
    tile = text[text.rindex('<a class="tile"', 0, start) : start]
    words = html.unescape(re.search(r'data-words="([^"]*)"', tile).group(1))  # type: ignore[union-attr]
    assert "ana costa" in words and "aninha costa" in words  # the alias, folded
    assert re.search(r'data-last="\d{4}-\d{2}-\d{2}"', tile)
    assert 'id="toolbar"' in text and 'placeholder="Filter by name, handle or alias"' in text
    assert re.search(
        r'data-sort="name"[^>]*>Name<.*data-sort="items"[^>]*>Most items<.*data-sort="latest"[^>]*>Latest<',
        text,
        re.S,
    )
    assert re.search(r'<nav class="rail" id="rail"[^>]*hidden>', text)


def test_the_index_script_is_exactly_its_template(site) -> None:
    _, out, _ = site
    text = (out / "index.html").read_text(encoding="utf-8")
    (script,) = re.findall(r"<script>(.*?)</script>", text, re.S)
    assert script == _template("index.js")


def test_the_index_draws_the_links_it_is_given(full_archive, tmp_path: Path) -> None:
    """Links a program using Chattr adds to the index's sidebar (Caixa's documents), as given."""
    from chattr.pages import render_index

    links = [
        {
            "group": "Documents",
            "links": [{"label": "PDF", "href": "Documents/PDF/PDF.html", "count": 15}],
        }
    ]
    with DatabaseManager(full_archive.database) as db:
        render_index(Renderer(db), tmp_path / "with", links=links)
        render_index(Renderer(db), tmp_path / "without")
    text = (tmp_path / "with" / "index.html").read_text(encoding="utf-8")
    assert '<button type="button" class="sep fold-section" aria-expanded="true">Documents</button>' in text
    assert (
        '<a class="out" href="Documents/PDF/PDF.html">' in text
        and 'PDF <span class="n">15</span>' in text
    )
    assert "Documents/PDF" not in (tmp_path / "without" / "index.html").read_text(encoding="utf-8")


def test_the_sidebar_is_grouped_as_identities_categories_collections(
    full_archive, tmp_path: Path
) -> None:
    """InterfaceUpdates, ticket 20261201-01: the approved grouping, its first two headings renamed
    Identities and Categories (the sidebar hot fix before the social imports)."""
    from chattr.pages import render_index

    links = [
        {
            "group": "Documents",
            "links": [{"label": "PDF", "href": "Documents/PDF/PDF.html", "count": 15}],
        }
    ]
    with DatabaseManager(full_archive.database) as db:
        render_index(Renderer(db), tmp_path / "out", links=links)
    text = (tmp_path / "out" / "index.html").read_text(encoding="utf-8")
    nav = text.split('<nav class="sidebar"', 1)[1].split("</nav>", 1)[0]
    seen = re.findall(r'class="sep[^"]*"[^>]*>([^<]+)</|data-view="([a-z-]+)"[^>]*>', nav)
    order = [a or b for a, b in seen]
    assert order[:1] == ["dashboard"]
    assert "Caixa" not in order
    assert (
        order.index("Identities")
        < order.index("all")
        < order.index("unrecognized")
        < order.index("unassigned")
    )
    assert order.index("unassigned") < order.index("Categories") < order.index("family")
    assert (
        order.index("acquaintance")
        < order.index("Collections")
        < order.index("groups")
        < order.index("mail")
    )
    assert order.index("mail") < order.index("Documents")  # Documents ▸ PDF is under Collections
    assert "Conversations" not in nav and ">Group Texts<" not in nav and "Group Texts <span" in nav
    assert "Groups <span" not in nav
    assert order.count("unrecognized") == 1  # not repeated among the identities' categories


def test_the_sidebar_sections_fold(full_archive, tmp_path: Path) -> None:
    """The sidebar hot fix: Identities, Categories, Collections and each group of links in it
    (Documents, Social) fold from their heading; they start open, and a group with no links is not drawn, so
    Social appears only once something has been imported into it."""
    from chattr.pages import render_index

    links = [
        {
            "group": "Documents",
            "links": [{"label": "PDF", "href": "Documents/PDF/PDF.html", "count": 15}],
        },
        {"group": "Social", "links": []},
    ]
    with DatabaseManager(full_archive.database) as db:
        render_index(Renderer(db), tmp_path / "empty", links=links)
        links[1]["links"] = [{"label": "Facebook", "href": "Social/Facebook.html", "count": 3}]
        render_index(Renderer(db), tmp_path / "social", links=links)
    nav = _sidebar(tmp_path / "social")
    sections = re.findall(
        r'<section class="section" data-section="([a-z-]+)"><button type="button" '
        r'class="sep fold-section" aria-expanded="true">([^<]+)</button>\n<div class="section-body">',
        nav,
    )
    assert sections == [
        ("identities", "Identities"),
        ("categories", "Categories"),
        ("collections", "Collections"),
        ("group-documents", "Documents"),
        ("group-social", "Social"),
    ]
    social = nav.split('data-section="group-social"', 1)[1].split("</section>", 1)[0]
    assert 'href="Social/Facebook.html"' in social and 'Facebook <span class="n">3</span>' in social
    assert 'data-view="family"' in nav.split('data-section="categories"', 1)[1].split("</section>", 1)[0]
    assert 'data-view="all"' in nav.split('data-section="identities"', 1)[1].split("</section>", 1)[0]
    collections = nav.split('data-section="collections"', 1)[1]
    assert 'data-view="groups"' in collections and 'data-view="mail"' in collections
    assert collections.index('data-section="group-documents"') < collections.index('data-section="group-social"')
    assert nav.endswith("</div></div></section>")  # (Documents and Social fold inside Collections)
    empty = _sidebar(tmp_path / "empty")
    assert "Social" not in empty and 'data-section="group-documents"' in empty


def test_a_link_may_carry_links_beneath_it(full_archive, tmp_path: Path) -> None:
    """Social, ticket 20261210-08: a link in `links` may have links beneath it, at any depth, each
    level folding as Mail's accounts and labels do; a flat link draws as before."""
    from chattr.pages import render_index

    links = [
        {"group": "Documents", "links": [{"label": "PDF", "href": "Documents/PDF/PDF.html", "count": 15}]},
        {"group": "Social", "links": [
            {"label": "Facebook", "href": "Social/Facebook/Facebook.html", "count": 9, "key": "social-facebook",
             "links": [
                 {"label": "Posts", "href": "Social/Facebook/Posts/Posts.html", "count": 7},
                 {"label": "Photos", "href": "Social/Facebook/Photos/Photos.html", "count": 13,
                  "key": "social-facebook-photos", "links": [
                      {"label": "Mobile uploads", "href": "Social/Facebook/Photos/Photos.html#album-1", "count": 2},
                      {"label": "João's 40th", "href": "Social/Facebook/Photos/Photos.html#album-2", "count": 3}]},
                 {"label": "Friends", "href": "Social/Facebook/Friends.html", "count": 5},
             ]},
        ]},
    ]  # fmt: skip
    with DatabaseManager(full_archive.database) as db:
        render_index(Renderer(db), tmp_path / "tree", links=links)
    nav = _sidebar(tmp_path / "tree")
    social = nav.split('data-section="group-social"', 1)[1]
    assert ('<div class="cat-row"><button type="button" class="fold" data-fold="social-facebook" '
            'aria-expanded="true" aria-label="What is under Facebook"></button><a class="out" '
            'href="Social/Facebook/Facebook.html"><span class="dot c-out"></span>Facebook <span class="n">9</span></a></div>') in social
    facebook = social.split('<ul class="subs" data-for="social-facebook">', 1)[1]
    assert 'href="Social/Facebook/Posts/Posts.html">Posts <span class="n">7</span></a>' in facebook
    assert 'data-fold="social-facebook-photos"' in facebook
    photos = facebook.split('<ul class="subs" data-for="social-facebook-photos">', 1)[1]
    assert 'Mobile uploads <span class="n">2</span>' in photos and "João&#39;s 40th" in photos
    assert photos.index("João") < photos.index("</ul>")  # the albums are inside the Photos fold
    assert 'Friends.html">Friends <span class="n">5</span>' in facebook.split('data-for="social-facebook-photos"')[1]
    # the flat Documents link is as it always was
    assert ('<a class="out" href="Documents/PDF/PDF.html"><span class="dot c-out"></span>PDF '
            '<span class="n">15</span></a>') in nav


def test_the_dashboard_takes_several_sources_of_the_programs_own(full_archive, tmp_path: Path) -> None:
    """Social, ticket 20261210-09: beside the documents, a program using Chattr may give a list of
    sources (Facebook, Instagram): each a row of the sources table, a part of the totals, a card
    that links to its own page, and a colour in the timeline."""
    from chattr.pages import render_index

    overview = {
        "documents": {"name": "PDF", "items": 15, "months": {"2024-03": 15}},
        "sources": [
            {"name": "Facebook", "slug": "facebook", "items": 22, "files": 15, "bytes": 2048,
             "months": {"2016-07": 4, "2018-03": 10, "2022-02": 8}, "line": "7 posts · 13 pictures · 2 videos",
             "href": "Social/Facebook/Facebook.html"},
            {"name": "Instagram", "slug": "instagram", "items": 16, "months": {"2022-05": 16},
             "line": "4 posts · 7 pictures", "href": "Social/Instagram/Instagram.html"},
            {"name": "Empty", "slug": "empty", "items": 0},
        ],
    }  # fmt: skip
    with DatabaseManager(full_archive.database) as db:
        render_index(Renderer(db), tmp_path / "out", overview=overview)
        render_index(Renderer(db), tmp_path / "plain")
    text = (tmp_path / "out" / "index.html").read_text(encoding="utf-8")
    plain = (tmp_path / "plain" / "index.html").read_text(encoding="utf-8")
    assert ('<a class="ov-box ov-source" href="Social/Facebook/Facebook.html"><span class="k">Facebook</span>'
            '<b>22</b><span class="line">7 posts · 13 pictures · 2 videos</span>') in text
    assert 'href="Social/Instagram/Instagram.html"><span class="k">Instagram</span><b>16</b>' in text
    assert ">Empty<" not in text  # a source with nothing in it is not shown
    assert '<i class="ov-facebook"></i>Facebook' in text and '<i class="ov-instagram"></i>Instagram' in text
    assert 'class="ov-facebook" style="height:' in text  # in the one timeline
    assert '<span class="badge s-facebook">Facebook</span>' in text  # the sources table
    import re

    def items(page: str) -> int:
        return int(re.search(r'<span class="k">items</span><b>([\d,]+)</b>', page).group(1).replace(",", ""))

    assert items(text) == items(plain) + 15 + 22 + 16
    assert ov_source_count(text) == ov_source_count(plain) + 3  # PDF, Facebook, Instagram


def ov_source_count(page: str) -> int:
    return page.count('class="ov-box ov-source"')


def _sidebar(folder: Path) -> str:
    text = (folder / "index.html").read_text(encoding="utf-8")
    return text.split('<nav class="sidebar"', 1)[1].split("</nav>", 1)[0]


# --- Links a page is given (Caixa's documents, on person pages) ----------------------------------

PAGE_LINKS = {
    family.ANA.name: [{"group": "Documents", "links": [
        {"label": "(2020-05-04) Exame", "href": "Documents/PDF/2020/Clínica/(2020-05-04) Exame.pdf",
         "note": "names them"},
    ]}],
}  # fmt: skip


def _drawn_with(full_archive, out: Path, page_links, pages_list=None, **more):
    with DatabaseManager(full_archive.database) as db:
        renderer = Renderer(db)
        render_pages(renderer, out, [], page_links=page_links, pages_list=pages_list, **more)
        return renderer


def test_a_page_shows_the_links_it_is_given(full_archive, tmp_path: Path) -> None:
    renderer = _drawn_with(full_archive, tmp_path, PAGE_LINKS)
    ana = next(p for p in renderer.pages if (p.kind, p.title) == ("person", family.ANA.name))
    text = (tmp_path / ana.path).read_text(encoding="utf-8")
    assert '<details class="page-links">' in text and "Documents (1)" in text
    assert "(2020-05-04) Exame" in text and "names them" in text
    href = re.search(r'<a class="out" href="([^"]+)">Open</a>', text).group(1)
    assert not href.startswith(("/", "http"))
    target = (tmp_path / ana.path).parent / unquote(href)
    assert (
        target.resolve()
        == (tmp_path / PAGE_LINKS[family.ANA.name][0]["links"][0]["href"]).resolve()
    )
    others = [p for p in renderer.pages if p.title != family.ANA.name]
    assert others and all(
        '<details class="page-links">' not in (tmp_path / p.path).read_text(encoding="utf-8")
        for p in others
    )


def test_a_group_of_links_may_name_its_source(full_archive, tmp_path: Path) -> None:
    """Social, ticket 20261210-13: a program's group of links may name its source (Facebook): its
    entries carry that source's badge and filter and count under it, and a link keeps its anchor."""
    links = {family.ANA.name: [
        *PAGE_LINKS[family.ANA.name],
        {"group": "Social", "source": "Facebook", "links": [
            {"label": "Fourth of July at the lake", "href": "Social/Facebook/Posts/Posts.html#post-1467678600-1",
             "note": "tagged", "date": "2016-07-04"}]},
    ]}  # fmt: skip
    renderer = _drawn_with(full_archive, tmp_path, links)
    ana = next(p for p in renderer.pages if (p.kind, p.title) == ("person", family.ANA.name))
    text = (tmp_path / ana.path).read_text(encoding="utf-8")
    post = re.search(r'<article class="entry received k-document" id="doc-2016-07-04-[^"]+" data-source="facebook".*?</article>',
                     text, re.S).group(0)
    assert '<span class="badge s-facebook">Facebook</span>' in post and "Fourth of July at the lake" in post
    href = re.search(r'<a class="out" href="([^"]+)">Fourth of July', post).group(1)
    assert href.endswith("Social/Facebook/Posts/Posts.html#post-1467678600-1") and "%23" not in href
    exam = re.search(r'<article class="entry received k-document"[^>]*data-source="pdf".*?</article>', text, re.S).group(0)
    assert '<span class="badge s-documents">PDF</span>' in exam  # a group naming no source is PDF, as before
    assert "Documents (1)" in text and "Social (1)" in text


def test_a_change_of_links_draws_the_page_again(full_archive, tmp_path: Path) -> None:
    record = tmp_path / "pages.json"
    out = tmp_path / "site"
    renderer = _drawn_with(full_archive, out, PAGE_LINKS, record)
    ana = next(p for p in renderer.pages if (p.kind, p.title) == ("person", family.ANA.name))
    page = out / ana.path
    before = page.stat().st_mtime_ns
    _drawn_with(full_archive, out, PAGE_LINKS, record)
    assert page.stat().st_mtime_ns == before  # the same links: left as it was
    _drawn_with(full_archive, out, {}, record)
    assert '<details class="page-links">' not in page.read_text(encoding="utf-8")


def test_workers_draw_the_links_too(full_archive, tmp_path: Path) -> None:
    renderer = _drawn_with(full_archive, tmp_path, PAGE_LINKS, workers=2,
                           database=full_archive.database, parallel_from=1)  # fmt: skip
    ana = next(p for p in renderer.pages if (p.kind, p.title) == ("person", family.ANA.name))
    assert "Documents (1)" in (tmp_path / ana.path).read_text(encoding="utf-8")


def test_a_person_page_carries_the_served_tools_hidden_until_caixa_serves_it(site) -> None:
    _, text = _page(site, "person", family.ANA.name)
    tools = re.search(
        r'<div class="tools" data-served hidden>(.*?)<div class="tool-panel" hidden>', text, re.S
    )
    assert tools
    for label in ("Rename", "Merge into…", "Names and handles"):
        assert f">{label}</button>" in tools.group(1)


def test_names_to_match_is_a_view_only_caixa_shows(full_archive, tmp_path: Path) -> None:
    waiting = {
        "needs": [
            {
                "label": "Names to match",
                "count": 1204,
                "href": "#names",
                "act": "Match",
                "served": True,
            }
        ],
        "names": {"count": 1204},
    }
    with DatabaseManager(full_archive.database) as db:
        render_pages(Renderer(db), tmp_path, overview=waiting)
    text = (tmp_path / "index.html").read_text(encoding="utf-8")
    # its entry under Unrecognized, with the one number, hidden until Caixa serves the page
    sidebar = text.split('<nav class="sidebar"', 1)[1].split("</nav>", 1)[0]
    assert re.search(
        r'<a class="child" href="#names" data-view="names" data-served hidden>.*?Names to match <span class="n">1,204</span>',
        sidebar,
    )
    assert (
        sidebar.index('data-view="unrecognized"')
        < sidebar.index('data-view="names"')
        < sidebar.index('data-view="unassigned"')
    )
    # its section is there for the script to fill; its Needs row (and button) is for Caixa too
    assert re.search(r'<section class="list" id="names"[^>]*data-served hidden>', text)
    assert (
        'class="row" data-served hidden><a class="what" href="#names">Names to match</a><b>1,204</b>'
        in text
    )
    # with no names waiting there is neither entry nor section
    other = tmp_path / "other"
    with DatabaseManager(full_archive.database) as db:
        render_pages(Renderer(db), other, overview={"names": {"count": 0}})
    plain = (other / "index.html").read_text(encoding="utf-8")
    assert (
        '<a class="child" href="#names"' not in plain
        and '<section class="list" id="names"' not in plain
    )
