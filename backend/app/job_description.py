"""Canonical plain-text representation of ATS job descriptions.

The HTML column remains the display/source representation.  This Module owns
the text contract used by ingestion, the temporary ``parsed_desc`` storage,
and later search/embedding consumers so the storage location can change
without changing every caller.
"""

import re
from html.parser import HTMLParser

PLAIN_TEXT_KEY = "plain_text"

_BLOCK_TAGS = {
    "blockquote",
    "dd",
    "div",
    "dl",
    "dt",
    "h1",
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
    "ol",
    "p",
    "pre",
    "table",
    "tbody",
    "thead",
    "tr",
    "ul",
}
_DISCARDED_WITH_CONTENT = {
    "embed",
    "form",
    "iframe",
    "math",
    "noscript",
    "object",
    "script",
    "style",
    "svg",
    "template",
}
_HORIZONTAL_WHITESPACE = re.compile(r"[^\S\n]+")


class _VisibleTextParser(HTMLParser):
    """Extract visible text while retaining semantic line/list boundaries."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.parts: list[str] = []
        self.discarded_stack: list[str] = []

    def _line_break(self) -> None:
        if self.parts and self.parts[-1] != "\n":
            self.parts.append("\n")

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        tag = tag.lower()
        if self.discarded_stack:
            if tag in _DISCARDED_WITH_CONTENT:
                self.discarded_stack.append(tag)
            return
        if tag in _DISCARDED_WITH_CONTENT:
            self.discarded_stack.append(tag)
            return
        if tag == "li":
            self._line_break()
            self.parts.append("- ")
        elif tag in _BLOCK_TAGS or tag in {"br", "hr"}:
            self._line_break()
        elif tag in {"td", "th"} and self.parts and self.parts[-1] != "\n":
            self.parts.append(" | ")

    def handle_startendtag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        self.handle_starttag(tag, attrs)

    def handle_endtag(self, tag: str) -> None:
        tag = tag.lower()
        if self.discarded_stack:
            if tag == self.discarded_stack[-1]:
                self.discarded_stack.pop()
            return
        if tag == "li" or tag in _BLOCK_TAGS:
            self._line_break()

    def handle_data(self, data: str) -> None:
        if not self.discarded_stack:
            self.parts.append(data)


def _normalize_lines(value: str) -> str:
    lines = []
    for raw_line in value.replace("\r\n", "\n").replace("\r", "\n").split("\n"):
        line = _HORIZONTAL_WHITESPACE.sub(" ", raw_line).strip()
        if line:
            lines.append(line)
    return "\n".join(lines)


def normalize_job_description_text(
    *,
    plain_text: object = None,
    html: object = None,
) -> str:
    """Return canonical visible text, preferring a provider's plain field.

    Provider text still passes through the same whitespace normalizer.  When it
    is absent, semantic HTML is parsed locally instead of stripped with a regex,
    preserving headings and list items for later section classification.
    """
    if isinstance(plain_text, str):
        normalized = _normalize_lines(plain_text)
        if normalized:
            return normalized
    if not isinstance(html, str) or not html.strip():
        return ""

    parser = _VisibleTextParser()
    parser.feed(html)
    parser.close()
    return _normalize_lines("".join(parser.parts))


def merge_plain_text(parsed_desc: object, plain_text: str) -> dict:
    """Return parsed metadata with only the temporary plain-text key changed."""
    merged = dict(parsed_desc) if isinstance(parsed_desc, dict) else {}
    if plain_text:
        merged[PLAIN_TEXT_KEY] = plain_text
    return merged


def stored_plain_text(parsed_desc: object) -> str | None:
    """Read the temporary plain-text value without exposing JSON details."""
    if not isinstance(parsed_desc, dict):
        return None
    value = parsed_desc.get(PLAIN_TEXT_KEY)
    return value if isinstance(value, str) and value.strip() else None
