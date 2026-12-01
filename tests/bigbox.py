"""A synthetic box of any size, for the index's long lists: `identities` people (each with a few
WhatsApp messages), some group conversations and `mails` mail conversations in two accounts.

`python bigbox.py <folder> [identities] [mails]` writes the index (and its `.data` pieces) to
`<folder>/site/index.html`; `build()` does the same and returns the paths. Only the index is drawn:
the pages it links to are not needed to look at it.
"""

from __future__ import annotations

import random
import sys
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parent / "src")]

from fixtures import family  # noqa: E402

from chattr.database_manager import DatabaseManager  # noqa: E402
from chattr.pages import render_index  # noqa: E402
from chattr.records import ConversationRecord, MessageRecord  # noqa: E402
from chattr.render import Renderer  # noqa: E402

FIRST = ("Adriana Bruno Carla Diogo Eva Filipe Graça Hugo Inês Jorge Karina Luís Marta Nuno Olga Pedro "
         "Quitéria Rui Sofia Tiago Úrsula Vasco Xavier Zita Alice Beatriz Clara Daniel Elsa Fábio Gil "
         "Helena Isabel Joana Leonor Miguel Nélia Paula Ricardo").split()  # fmt: skip
STEMS = ("Cost Pere Mend Lop Duart Alv Ferr Ram Silv Gome Mart Carv Rodr Nogu Teix Moreir Vieir Cardos "
         "Monteir Barbos Araúj Fonsec Pint Tavar Macedo").split()  # fmt: skip
ENDS = ("a", "es", "os", "ino", "eira")
SUBJECTS = (
    "Invoice",
    "Photos",
    "Lunch",
    "Meeting notes",
    "Receipt",
    "Tickets",
    "Reminder",
    "Hello",
)


def name_of(i: int) -> str:
    return f"{FIRST[i % len(FIRST)]} {STEMS[(i // len(FIRST)) % len(STEMS)]}{ENDS[(i // (len(FIRST) * len(STEMS))) % len(ENDS)]}"


def build(
    folder: Path, identities: int = 5000, mails: int = 20000, groups: int = 40
) -> dict[str, Any]:
    folder.mkdir(parents=True, exist_ok=True)
    random.seed(4)
    categories: dict[str, str] = {}
    kinds: dict[str, str] = {}
    aliases: dict[str, list[str]] = {}
    with DatabaseManager(folder / "big.sqlite") as db:
        for i in range(identities):
            name = name_of(i)
            n = random.randint(1, 6)
            messages = [
                MessageRecord(
                    timestamp=family.at(2012 + (i + k) % 13, 1 + k % 12, 1 + (i + k) % 27, 9, k % 60),
                    sender=name, sender_name=name, body=f"hello {k}",
                )
                for k in range(n)
            ]  # fmt: skip
            db.upsert(ConversationRecord("WhatsApp", f"c{i}", name=name), messages)
            categories[name] = ("family", "friends", "business", "acquaintance", "")[i % 5]
            if i % 25 == 0:
                kinds[name] = "business"
            aliases[name] = [f"{name.split()[0].lower()}{i}@example.com"]
        for g in range(groups):
            people = tuple(name_of(g * 7 + k) for k in range(3))
            db.upsert(
                ConversationRecord("WhatsApp", f"g{g}", type="group", name=f"Group {g}", participants=people),
                [MessageRecord(timestamp=family.at(2020, 1 + g % 12, 1 + g % 27, 10, 0), sender=people[0], sender_name=people[0], body=f"hi {g}")],
            )  # fmt: skip
        for m in range(mails):
            account = ("Gmail", "Work")[m % 2]
            who = name_of(m % identities)
            db.upsert(
                ConversationRecord("Mail", f"t{m}", name=f"{SUBJECTS[m % len(SUBJECTS)]} {m}"),
                [
                    MessageRecord(
                        timestamp=family.at(2010 + m % 16, 1 + m % 12, 1 + m % 27, 8, m % 60),
                        sender=who, sender_name=who,
                        body=f"mail {m}", content_type="email",
                        mail_headers={"labels": ["Inbox"] if m % 3 else ["Inbox", "Receipts"]},
                        service_specific={"account": account},
                    )
                ],
            )  # fmt: skip
        db.commit()
        db._db.execute("UPDATE handles SET person = identifier WHERE person IS NULL")
        db.commit()
        renderer = Renderer(db)
        index = render_index(
            renderer, folder / "site", [folder / "files"], categories=categories, title="Big box",
            overview={"identity_aliases": aliases, "identity_kinds": kinds},
        )  # fmt: skip
    return {"index": index, "site": folder / "site", "pages": len(renderer.pages)}


if __name__ == "__main__":
    made = build(Path(sys.argv[1]), *(int(a) for a in sys.argv[2:]))  # identities, mails, groups
    print(made["index"], made["pages"], "pages planned")
