"""Plan and describe the pages rendered from `chattr.sqlite`.

Pages are organized for people, not platforms (see the Requirements):

    People/<Person>/<Person>.html                    everything from this person, every platform
    People/<Person>/<Service>/…                      the files each source brought (see `filing`)
    Groups/<Group>/<Group>.html, <Service>/…
    Mail/<YYYY>/(YYYY-MM-DD) <sender> — <subject>.html     one page per mail thread
    People/<Person>/Mail/<Account>/(YYYY-MM-DD) <subject>.html  the same, for mail that came
                                                     through Caixa's mail workflow (with an account)

A conversation belongs to its *counterpart*: the non-owner person behind its handles, or the handle
itself while it has no person, so one person's iMessage, WhatsApp, Google Voice, voicemail and
Messenger history share one page. Two-person chats need the owner configured so the counterpart
can be told from the owner (on WhatsApp and Messenger the owner is just another name); without it a
chat falls back to its own name. Years and dates are the event's **local** time: UTC plus the stored
offset (UTC as stored when the zone is unknown).

`Renderer` loads the archive once, plans the pages, and builds each page's *data island*: a JSON
document with every stored column of its messages, so a database can be rebuilt from the pages.
"""

from __future__ import annotations

import json
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from typing import Any, Iterable, Mapping, Optional

from chattr.attachment_manager import safe_name
from chattr.database_manager import DatabaseManager

#: The data island's format. Version 2 leaves out a message's fields that hold nothing (see
#: `compact`); version 1 pages, which list every field, are still read.
SCHEMA = "chattr-page-2"
SCHEMAS = ("chattr-page-1", SCHEMA)

#: What a field of a message, an attachment or a reaction holds when the island leaves it out.
_EMPTY: dict[str, dict[str, Any]] = {
    "message": {
        "source_id": None, "tz_offset_minutes": None, "language": None, "translation": None,
        "transcript": None, "reply_to": None, "edit_history": None, "forwarded_from": None,
        "delivery_status": None, "body": None, "tz_assumed": False, "is_from_owner": False,
        "sender": None, "mail_headers": {}, "service_specific": {}, "attachments": [],
        "reactions": [], "version": 1,
    },
    "attachment": {
        "archival_filename": None, "mime_type": None, "storage_path": None, "processing_info": {},
    },
    "reaction": {"target_part": None, "emoji": None, "sender": None, "timestamp_utc": None},
}  # fmt: skip


def _drop(row: dict[str, Any], kind: str) -> dict[str, Any]:
    empty = _EMPTY[kind]
    return {
        k: v
        for k, v in row.items()
        if not (k in empty and v == empty[k] and type(v) is type(empty[k]))
    }


def _fill(row: dict[str, Any], kind: str) -> dict[str, Any]:
    return {**{k: (list(v) if isinstance(v, list) else dict(v) if isinstance(v, dict) else v)
               for k, v in _EMPTY[kind].items()}, **row}  # fmt: skip


def compact(document: dict[str, Any]) -> dict[str, Any]:
    """The document as a page stores it: a field that holds nothing is left out (a long page holds
    tens of thousands of messages, and most of their fields are empty)."""
    messages = []
    for message in document["messages"]:
        row = dict(message)
        row["attachments"] = [_drop(a, "attachment") for a in message.get("attachments", [])]
        row["reactions"] = [_drop(r, "reaction") for r in message.get("reactions", [])]
        messages.append(_drop(row, "message"))
    return {**document, "schema": SCHEMA, "messages": messages}


def expand(document: dict[str, Any]) -> dict[str, Any]:
    """A stored document with every field present again (the reverse of `compact`)."""
    messages = []
    for message in document.get("messages", []):
        row = _fill(message, "message")
        row["attachments"] = [_fill(a, "attachment") for a in row["attachments"]]
        row["reactions"] = [_fill(r, "reaction") for r in row["reactions"]]
        messages.append(row)
    return {**document, "messages": messages}


MAIL_SERVICE = "Mail"
PEOPLE = "People"
GROUPS = "Groups"
#: Under People: the mail of people removed from the box (kept, but nobody's page).
REMOVED = "Removed"
_CHAT_PREFIXES = ("WhatsApp Chat with ", "WhatsApp Chat - ")


def local_moment(timestamp_utc: str, offset_minutes: Optional[int]) -> datetime:
    """The event's wall-clock time (naive): UTC plus the stored offset, or UTC when unknown."""
    moment = datetime.fromisoformat(timestamp_utc)
    if offset_minutes is not None:
        moment = moment + timedelta(minutes=offset_minutes)
    return moment.replace(tzinfo=None)


@dataclass
class PageSpec:
    kind: str  # "person" | "group" | "mail"
    title: str
    year: int  # the year of its first message
    folder: str
    filename: str
    conversation_ids: list[str] = field(default_factory=list)
    message_ids: list[str] = field(default_factory=list)
    #: A mail conversation's account (Caixa's mail workflow); None for mail drawn the Phase 1 way.
    account: Optional[str] = None
    #: An account's mail conversation: the person it is filed with (None when everyone in it but
    #: the owner was removed from the box: it is kept under People/Removed).
    home: Optional[str] = None
    #: An account's mail conversation: who it is with, as the mail names them (shown in the Mail
    #: list even when they were removed).
    correspondent: Optional[str] = None
    #: A person's page: the account mail conversations they are in (an entry for each).
    mail: list["PageSpec"] = field(default_factory=list)
    #: An identity the conversations do not show (`Renderer.add_people`): the numbers and names it
    #: could be named from (a name nobody has matched yet has them; a known identity has none).
    handles: list[dict[str, str]] = field(default_factory=list)
    #: Whether this page is such an identity's (it has no messages of its own).
    extra: bool = False

    @property
    def path(self) -> str:
        return f"{self.folder}/{self.filename}"


def _chat_label(name: str) -> str:
    for prefix in _CHAT_PREFIXES:
        if name.startswith(prefix):
            return name[len(prefix) :]
    return name


def _handle_label(row: Any) -> str:
    return row["person"] or row["display_name"] or row["identifier"]


class Renderer:
    """The archive, loaded once, planned into pages."""

    def __init__(self, db: DatabaseManager) -> None:
        conn = db.connection
        self.conversations: dict[str, dict[str, Any]] = {
            r["id"]: dict(r) for r in conn.execute("SELECT * FROM conversations")
        }
        self.handles: dict[int, dict[str, Any]] = {
            r["id"]: dict(r) for r in conn.execute("SELECT * FROM handles")
        }
        self.messages: dict[str, dict[str, Any]] = {}
        for row in conn.execute(
            "SELECT m.*, c.service AS service FROM messages m "
            "JOIN conversations c ON c.id = m.conversation_id ORDER BY m.timestamp_utc, m.id"
        ):
            message = dict(row)
            message["local"] = local_moment(message["timestamp_utc"], message["tz_offset_minutes"])
            self.messages[message["id"]] = message
        self.attachments: dict[str, list[dict[str, Any]]] = {}
        for row in conn.execute("SELECT * FROM attachments ORDER BY rowid"):
            self.attachments.setdefault(row["message_id"], []).append(dict(row))
        self.reactions: dict[str, list[dict[str, Any]]] = {}
        for row in conn.execute("SELECT * FROM reactions ORDER BY id"):
            self.reactions.setdefault(row["message_id"], []).append(dict(row))
        self.participants: dict[str, list[int]] = {}
        self.owner_handles: set[int] = set()
        for row in conn.execute("SELECT * FROM participants"):
            self.participants.setdefault(row["conversation_id"], []).append(row["handle_id"])
            if row["role"] == "owner":
                self.owner_handles.add(row["handle_id"])
        for message in self.messages.values():
            if message["is_from_owner"] and message["sender_handle_id"]:
                self.owner_handles.add(message["sender_handle_id"])
        self.pages: list[PageSpec] = self._plan()
        #: Messages by the id their source gave them (an iMessage GUID), for replies.
        self.by_source: dict[str, str] = {
            m["source_id"]: mid for mid, m in self.messages.items() if m["source_id"]
        }
        #: The page each message is on (so its files can be put beside it).
        self.page_of: dict[str, PageSpec] = {
            message_id: spec for spec in self.pages for message_id in spec.message_ids
        }

    def add_people(self, people: Iterable[Mapping[str, Any]]) -> None:
        """Plan a page for each identity the program using Chattr knows and the conversations do
        not show: `{"title", "year", "handles": [{"service", "identifier"}]}` (handles only for a
        name nobody has matched). A title that has a page already is left as it is."""
        known = {(spec.kind, spec.folder) for spec in self.pages}
        for given in people:
            title = str(given["title"])
            folder_name = safe_name(title, "Unknown")
            folder = f"{PEOPLE}/{folder_name}"
            if ("person", folder) in known:
                continue
            known.add(("person", folder))
            self.pages.append(
                PageSpec(
                    "person", title, int(given.get("year") or 0), folder, f"{folder_name}.html",
                    handles=[
                        {"service": str(h["service"]), "identifier": str(h["identifier"])}
                        for h in given.get("handles") or []
                    ],
                    extra=True,
                )
            )
        self.pages.sort(key=lambda p: (p.folder, p.filename))

    def label(self, handle_id: Optional[int]) -> str:
        """The name to show for a handle: the person, else what the source called it."""
        if not handle_id:
            return "Me"
        return _handle_label(self.handles[handle_id])

    # --- Planning ---------------------------------------------------------------------------

    def _by_conversation(self) -> dict[str, list[dict[str, Any]]]:
        grouped: dict[str, list[dict[str, Any]]] = {}
        for message in self.messages.values():
            grouped.setdefault(message["conversation_id"], []).append(message)
        return grouped

    def _counterpart(self, conversation: dict[str, Any], messages: list[dict[str, Any]]) -> str:
        handle_ids = set(self.participants.get(conversation["id"], []))
        handle_ids |= {m["sender_handle_id"] for m in messages if m["sender_handle_id"]}
        people = {_handle_label(self.handles[h]) for h in handle_ids if h not in self.owner_handles}
        if len(people) == 1:
            return next(iter(people))
        return _chat_label(conversation["name"] or conversation["source_id"])

    def _plan(self) -> list[PageSpec]:
        pages: dict[tuple[str, str], PageSpec] = {}
        for conversation_id, messages in self._by_conversation().items():
            conversation = self.conversations[conversation_id]
            if conversation["service"] == MAIL_SERVICE:
                spec = self._mail_page(conversation, messages)
                number, stem = 2, spec.filename[: -len(".html")]
                while ("mail", spec.path) in pages:  # the same day and subject: a number
                    spec.filename = f"{stem} ({number}).html"
                    number += 1
                pages[("mail", spec.path)] = spec
                continue
            group = conversation["type"] == "group"
            title = (
                conversation["name"] or conversation["source_id"]
                if group
                else self._counterpart(conversation, messages)
            )
            kind = "group" if group else "person"
            folder_name = safe_name(title, "Unknown")
            folder = f"{GROUPS}/{folder_name}" if group else f"{PEOPLE}/{folder_name}"
            page = pages.get((kind, folder))
            if page is None:
                page = pages[(kind, folder)] = PageSpec(
                    kind, title, 0, folder, f"{folder_name}.html"
                )
            page.conversation_ids.append(conversation_id)
            page.message_ids.extend(message["id"] for message in messages)
        for spec in pages.values():
            spec.message_ids.sort(key=lambda m: (self.messages[m]["timestamp_utc"], m))
        for spec in sorted(pages.values(), key=lambda p: self._first(p.message_ids)):
            if spec.kind != "mail" or not spec.account:
                continue
            for label in self._mail_people(spec):  # an entry on each of their pages
                folder_name = safe_name(label, "Unknown")
                folder = f"{PEOPLE}/{folder_name}"
                person = pages.get(("person", folder))
                if person is None:  # someone met only in mail
                    person = pages[("person", folder)] = PageSpec(
                        "person", label, 0, folder, f"{folder_name}.html"
                    )
                person.mail.append(spec)
        for spec in pages.values():
            if spec.kind != "mail":
                firsts = [m.message_ids[0] for m in spec.mail]
                spec.year = min(
                    self.messages[m]["local"].year for m in [*spec.message_ids, *firsts]
                )
        return sorted(pages.values(), key=lambda p: (p.folder, p.filename))

    def _first(self, message_ids: list[str]) -> tuple[str, str]:
        return (
            (self.messages[message_ids[0]]["timestamp_utc"], message_ids[0])
            if message_ids
            else ("", "")
        )

    def _mail_people(self, spec: PageSpec) -> list[str]:
        """Who gets an entry for an account's mail conversation: the person it is filed with, and
        every other person of the box in it (a handle that names a person; not the owner)."""
        handles: set[int] = set()
        for conversation_id in spec.conversation_ids:
            handles |= set(self.participants.get(conversation_id, []))
        handles |= {
            self.messages[m]["sender_handle_id"]
            for m in spec.message_ids
            if self.messages[m]["sender_handle_id"]
        }
        people = [spec.home] if spec.home else []
        for handle in sorted(handles):
            row = self.handles[handle]
            if handle not in self.owner_handles and row["person"] and row["person"] not in people:
                people.append(row["person"])
        return people

    def _mail_home(
        self,
        conversation: dict[str, Any],
        messages: list[dict[str, Any]],
        with_removed: bool = False,
    ) -> Optional[str]:
        """The person a mail conversation is filed with: the non-owner who wrote most of it (the
        first, on a tie); for mail only the owner wrote, the person it was written to. Someone
        removed from the box is passed by (unless `with_removed`): a thread they shared stays with
        the others, and one with nobody else is filed with nobody (None)."""

        def present(handle: Optional[int]) -> bool:
            return (
                bool(handle)
                and handle not in self.owner_handles
                and (with_removed or not self.handles[handle].get("removed"))
            )

        counts: dict[str, int] = {}
        for message in messages:
            handle = message["sender_handle_id"]
            if present(handle) and not message["is_from_owner"]:
                label = _handle_label(self.handles[handle])
                counts[label] = counts.get(label, 0) + 1
        if counts:
            most = max(counts.values())
            return next(label for label, n in counts.items() if n == most)
        for handle in self.participants.get(conversation["id"], []):
            if present(handle):
                return _handle_label(self.handles[handle])
        return None

    def _mail_page(self, conversation: dict[str, Any], messages: list[dict[str, Any]]) -> PageSpec:
        first = messages[0]
        account = next(
            (
                json.loads(m["service_specific"] or "{}").get("account")
                for m in messages
                if json.loads(m["service_specific"] or "{}").get("account")
            ),
            None,
        )
        if account:  # Caixa's mail workflow: with its person, in its account's folder
            subject = conversation["name"] or "(no subject)"
            date = first["local"]
            person = self._mail_home(conversation, messages)
            shown = person or self._mail_home(conversation, messages, with_removed=True)
            home = safe_name(person, "Unknown") if person else REMOVED
            return PageSpec(
                "mail",
                subject,
                date.year,
                f"{PEOPLE}/{home}/Mail/{safe_name(str(account), 'Mail')}",
                f"({date:%Y-%m-%d}) {safe_name(subject, '(no subject)', 100)}.html",
                [conversation["id"]],
                [m["id"] for m in messages],
                account=str(account),
                home=person,
                correspondent=shown or "Unknown",
            )
        sender_id = first["sender_handle_id"]
        sender = _handle_label(self.handles[sender_id]) if sender_id else "unknown sender"
        subject = conversation["name"] or "(no subject)"
        date = first["local"]
        name = f"({date:%Y-%m-%d}) {safe_name(sender)} — {safe_name(subject, '(no subject)', 100)}.html"
        return PageSpec(
            "mail",
            subject,
            date.year,
            f"Mail/{date.year}",
            name,
            [conversation["id"]],
            [m["id"] for m in messages],
        )

    # --- The data island --------------------------------------------------------------------

    def document(self, spec: PageSpec) -> dict[str, Any]:
        """Everything stored about this page's messages, as plain JSON-able data."""
        handle_ids: set[int] = set()
        for cid in spec.conversation_ids:
            handle_ids |= set(self.participants.get(cid, []))
        messages = []
        for mid in spec.message_ids:
            row = self.messages[mid]
            if row["sender_handle_id"]:
                handle_ids.add(row["sender_handle_id"])
            messages.append(self._message_document(row))
            handle_ids |= {
                r["sender_handle_id"] for r in self.reactions.get(mid, []) if r["sender_handle_id"]
            }
        handles = [self._handle_document(self.handles[h]) for h in sorted(handle_ids)]
        conversations = []
        for cid in spec.conversation_ids:
            conversation = dict(self.conversations[cid])
            conversation["service_specific"] = _loads(conversation.get("service_specific"))
            conversation["participants"] = [
                {
                    "service": self.handles[h]["service"],
                    "identifier": self.handles[h]["identifier"],
                    "role": self._role(cid, h),
                }
                for h in self.participants.get(cid, [])
            ]
            conversations.append(conversation)
        return {
            "schema": SCHEMA,
            "kind": spec.kind,
            "title": spec.title,
            "year": spec.year,
            "conversations": conversations,
            "handles": handles,
            "messages": messages,
        }

    def _role(self, conversation_id: str, handle_id: int) -> str:
        return "owner" if handle_id in self.owner_handles else "member"

    @staticmethod
    def _handle_document(row: dict[str, Any]) -> dict[str, Any]:
        return {
            key: row[key]
            for key in ("service", "identifier", "normalized", "display_name", "person")
        }

    def _message_document(self, row: dict[str, Any]) -> dict[str, Any]:
        sender = None
        if row["sender_handle_id"]:
            handle = self.handles[row["sender_handle_id"]]
            sender = {"service": handle["service"], "identifier": handle["identifier"]}
        document = {
            key: row[key]
            for key in (
                "id", "conversation_id", "source_id", "timestamp_utc", "tz_offset_minutes",
                "time_precision", "language", "translation", "transcript", "reply_to",
                "edit_history", "forwarded_from", "delivery_status", "content_type", "body",
                "content_hash", "version",
            )
        }  # fmt: skip
        document["tz_assumed"] = bool(row["tz_assumed"])
        document["is_from_owner"] = bool(row["is_from_owner"])
        document["sender"] = sender
        document["mail_headers"] = _loads(row["mail_headers"])
        document["service_specific"] = _loads(row["service_specific"])
        document["attachments"] = [
            {
                "sha256": a["sha256"],
                "original_filename": a["original_filename"],
                "archival_filename": a["archival_filename"],
                "mime_type": a["mime_type"],
                "size": a["size"],
                "storage_path": a["storage_path"],
                "processing_info": _loads(a["processing_info"]),
            }
            for a in self.attachments.get(row["id"], [])
        ]
        document["reactions"] = [
            {
                "target_part": r["target_part"],
                "sender": self._sender_ref(r["sender_handle_id"]),
                "type": r["type"],
                "emoji": r["emoji"],
                "timestamp_utc": r["timestamp_utc"],
                "action": r["action"],
            }
            for r in self.reactions.get(row["id"], [])
        ]
        return document

    def _sender_ref(self, handle_id: Optional[int]) -> Optional[dict[str, str]]:
        if not handle_id:
            return None
        handle = self.handles[handle_id]
        return {"service": handle["service"], "identifier": handle["identifier"]}


def _loads(value: Optional[str]) -> Any:
    return json.loads(value) if value else {}


__all__ = [
    "GROUPS", "PEOPLE", "PageSpec", "Renderer", "local_moment", "SCHEMA", "SCHEMAS", "compact",
    "expand",
]  # fmt: skip
