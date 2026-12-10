"""The find index (InterfaceUpdates R11): names, other names, titles and tags, found from disk by the
find box on the index and the box's other pages, which loads only the pieces for the letter typed.

It is written with the index into `.data/` (see `datapieces`):

- `find-<letter>-<n>.js`: one list per first letter (`a`–`z`, `0` for a digit, `_` for anything else).
  A row goes under the first letter of every word of its name and its other names, so `Costa`
  finds Ana Costa. A row: `n` the name or title, `k` its kind (`identity`, `group`, `document`,
  `tag`), `h` its link from the box's root, `s` a line under it, `a` its other names.
- `find-1.js`: the manifest, one row per letter, `{"l": letter, "p": [its pieces from the root]}`.

Chattr's own rows are its named identities (with the names and addresses a program using Chattr
knows them by) and its groups; a program adds the rest (`overview["find"]`: documents, tags).
"""

from __future__ import annotations

import unicodedata
from pathlib import Path
from typing import Any, Iterable, Mapping, Sequence

from chattr import datapieces

KINDS = ("identity", "group", "document", "tag", "post", "album")


def fold(text: str) -> str:
    """Case and accents aside."""
    return "".join(
        c for c in unicodedata.normalize("NFD", str(text)) if not unicodedata.combining(c)
    ).lower()


def letter(word: str) -> str:
    """The letter a word is found under: `a`–`z`, `0` for a digit, `_` for anything else."""
    first = fold(word)[:1]
    if "a" <= first <= "z":
        return first
    return "0" if first.isdigit() else "_"


def _letters(row: Mapping[str, Any]) -> set[str]:
    return {letter(w) for text in [row["n"], *row.get("a", [])] for w in str(text).split() if w}


def rows(
    people: Iterable[Mapping[str, Any]],
    groups: Iterable[Mapping[str, Any]],
    aliases: Mapping[str, Sequence[str]],
    categories: Mapping[str, str],
    extra: Iterable[Mapping[str, Any]] = (),
) -> list[dict[str, Any]]:
    """Every row: the named identities, the groups, and what a program adds."""
    found: list[dict[str, Any]] = []
    for card in people:
        if not card.get("named"):
            continue  # (a number or address nobody named is not something to look for by name)
        title = str(card["title"])
        line = ["Business" if card.get("kind") == "business" else "Person"]
        if card.get("category") and card["category"] in categories:
            line.append(categories[str(card["category"])])
        found.append({"n": title, "k": "identity", "h": str(card["href"]), "s": " · ".join(line),
                      "a": [str(a) for a in aliases.get(title.casefold(), [])]})  # fmt: skip
    for card in groups:
        found.append({"n": str(card["title"]), "k": "group", "h": str(card["href"]),
                      "s": str(card.get("count") or ""), "a": []})  # fmt: skip
    for row in extra:
        if str(row.get("k")) in KINDS and row.get("n") and row.get("h"):
            found.append({"n": str(row["n"]), "k": str(row["k"]), "h": str(row["h"]),
                          "s": str(row.get("s") or ""), "a": [str(a) for a in row.get("a") or []]})  # fmt: skip
    return found


def write(out_root: Path, found: Sequence[Mapping[str, Any]]) -> None:
    """Write the index's pieces under `out_root/.data` (those whose text changed) and take away
    those of letters nothing is found under any more."""
    folder = out_root / datapieces.FOLDER
    by_letter: dict[str, list[Mapping[str, Any]]] = {}
    for row in found:
        for first in sorted(_letters(row)):
            by_letter.setdefault(first, []).append(row)
    manifest: list[dict[str, Any]] = []
    kept: set[str] = set()
    for first in sorted(by_letter):
        names = datapieces.write(folder, f"find-{first}", by_letter[first])
        kept |= set(names)
        manifest.append({"l": first, "p": [f"{datapieces.FOLDER}/{name}" for name in names]})
    kept |= set(datapieces.write(folder, "find", manifest))
    if folder.is_dir():
        for old in folder.glob("find-*.js"):
            if old.name not in kept:
                old.unlink()
        if not any(folder.iterdir()):
            folder.rmdir()


__all__ = ["KINDS", "fold", "letter", "rows", "write"]
