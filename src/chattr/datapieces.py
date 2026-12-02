"""An index's long lists as data files beside it (InterfaceUpdates R3, D6, D11).

A list too long to carry in the page keeps its first screen in the page and the rest in pieces of
at most `MAX_PIECE` bytes, in a hidden `.data/` folder beside the index: `<key>-<n>.js`, each the text

    Caixa.piece({"key": "identities", "n": 1, "of": 3, "rows": ["<a class=\\"tile\\" …", …]});

From disk the page loads them with script tags (browsers refuse to `fetch` local files); served by
Caixa it fetches them and reads the JSON between `Caixa.piece(` and `);`. A row bigger than the
limit is a piece of its own, never split. Each row is the HTML of one tile or one list item, drawn
from the same templates as the page's first screen, so the two cannot differ.

A piece is written only when its text changed, and pieces left over from a longer list are deleted.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Sequence

#: A piece's largest size in bytes.
MAX_PIECE = 2 * 1024 * 1024
#: The folder beside the index that holds its data: hidden, so Finder does not show it.
FOLDER = ".data"
PREFIX, SUFFIX = "Caixa.piece(", ");\n"


def _safe(body: str) -> str:
    """JSON made safe to sit in a script: a row's own "</script" cannot end it, and U+2028/9 broke
    strings in older engines."""
    return body.replace("</", "<\\/").replace("\u2028", "\\u2028").replace("\u2029", "\\u2029")


def _text(key: str, n: int, of: int, rows: Sequence[Any]) -> str:
    body = json.dumps({"key": key, "n": n, "of": of, "rows": list(rows)},
                      ensure_ascii=False, separators=(",", ":"))  # fmt: skip
    return PREFIX + _safe(body) + SUFFIX


def pieces(key: str, rows: Sequence[Any], limit: int = MAX_PIECE) -> list[tuple[str, str]]:
    """`[(file name, text)]`: the rows split into pieces of at most `limit` bytes."""
    overhead = len(_text(key, 999_999, 999_999, []).encode("utf-8"))
    groups: list[list[Any]] = [[]]
    size = overhead
    for row in rows:
        width = len(_safe(json.dumps(row, ensure_ascii=False)).encode("utf-8")) + 1
        if groups[-1] and size + width > limit:
            groups.append([])
            size = overhead
        groups[-1].append(row)
        size += width
    of = len(groups)
    return [(f"{key}-{n}.js", _text(key, n, of, group)) for n, group in enumerate(groups, start=1)]


def write(folder: Path, key: str, rows: Sequence[Any], limit: int = MAX_PIECE) -> list[str]:
    """Write the list's pieces into `folder` (those whose text changed) and delete the list's older
    pieces that are no longer wanted; no rows, no pieces. Returns the file names, in order."""
    wanted = pieces(key, rows, limit) if rows else []
    names = [name for name, _ in wanted]
    if wanted:
        folder.mkdir(parents=True, exist_ok=True)
    for name, text in wanted:
        target = folder / name
        data = text.encode("utf-8")
        if target.is_file() and target.read_bytes() == data:
            continue
        target.write_bytes(data)
    if folder.is_dir():
        for old in folder.glob(f"{key}-*.js"):
            stem = old.name[len(key) + 1 : -3]
            if stem.isdigit() and old.name not in names:
                old.unlink()
        if not any(folder.iterdir()):
            folder.rmdir()
    return names


__all__ = ["FOLDER", "MAX_PIECE", "pieces", "write"]
