#!/usr/bin/env python3
"""Checks the documentation (R-075): every relative link and image resolves, every image has alt text and is at
most 300 KB, and no file carries a local path or a token-like string.

Usage: python3 -I scripts/check_docs.py        (from anywhere; exits 1 and lists the problems when something is wrong)

Files checked: the README files, CONTRIBUTING.md, CODE_OF_CONDUCT.md, SECURITY.md, .github/*.md and wiki/*.md.
Links in wiki pages are page names (`[Installation](Installation)`, as GitHub wikis write them) and resolve to
wiki/<name>.md; in every other file they are paths relative to the file.
"""
from __future__ import annotations

import re
import sys
from pathlib import Path
from urllib.parse import unquote

ROOT = Path(__file__).resolve().parent.parent
MAX_IMAGE_BYTES = 300 * 1024

FILES = sorted(
    [*ROOT.glob("README*.md"), *ROOT.glob("CONTRIBUTING.md"), *ROOT.glob("CODE_OF_CONDUCT.md"), *ROOT.glob("SECURITY.md"),
     *(ROOT / ".github").glob("*.md"), *(ROOT / "wiki").glob("*.md")]
)

MD_LINK = re.compile(r"(!?)\[[^\]]*\]\(([^)\s]+)(?:\s+\"[^\"]*\")?\)")
HTML_ATTR = re.compile(r"""<(img|source|a)\b[^>]*?\s(src|srcset|href)\s*=\s*"([^"]+)"[^>]*>""", re.I)
IMG_TAG = re.compile(r"<img\b[^>]*>", re.I)
ALT = re.compile(r"""\salt\s*=\s*"([^"]*)\"""", re.I)
SECRETS = [
    (re.compile(r"/Users/[A-Za-z0-9._-]+"), "local macOS path"),
    (re.compile(r"/home/[a-z][a-z0-9_-]+/"), "local Linux path"),
    (re.compile(r"eyJ[A-Za-z0-9_-]{10,}\."), "JWT-like token"),
    (re.compile(r"\b\d{8,10}:[A-Za-z0-9_-]{30,}\b"), "Telegram bot token"),
    (re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY"), "private key"),
]

problems: list[str] = []


def fail(path: Path, message: str) -> None:
    problems.append(f"{path.relative_to(ROOT)}: {message}")


def resolve(source: Path, target: str) -> Path | None:
    target = unquote(target.split("#", 1)[0].split("?", 1)[0])
    if not target:
        return source  # a pure anchor
    if source.parent == ROOT / "wiki":
        page = ROOT / "wiki" / (target if target.endswith(".md") else target + ".md")
        return page if page.exists() else None
    candidate = (source.parent / target).resolve()
    if ROOT not in candidate.parents and candidate != ROOT:
        return None
    return candidate if candidate.exists() else None


def is_external(target: str) -> bool:
    return bool(re.match(r"^(https?:|mailto:|tel:|#)", target))


def check_target(source: Path, target: str, is_image: bool) -> None:
    if is_external(target):
        return
    found = resolve(source, target)
    if found is None:
        fail(source, f"broken {'image' if is_image else 'link'}: {target}")
    elif is_image and found.is_file() and found.stat().st_size > MAX_IMAGE_BYTES:
        fail(source, f"image over 300 KB: {target} ({found.stat().st_size // 1024} KB)")


for path in FILES:
    text = path.read_text(encoding="utf-8")
    # Fenced code blocks hold commands and examples, not links.
    prose = re.sub(r"```.*?```", "", text, flags=re.S)
    for bang, target in MD_LINK.findall(prose):
        check_target(path, target, bang == "!")
    for tag, attr, value in HTML_ATTR.findall(prose):
        for part in value.split(","):
            check_target(path, part.strip().split(" ")[0], tag.lower() in ("img", "source"))
    for tag in IMG_TAG.findall(prose):
        alt = ALT.search(tag)
        if not alt or not alt.group(1).strip():
            fail(path, f"image without alt text: {tag[:80]}")
    for match in re.finditer(r"!\[([^\]]*)\]\(", prose):
        if not match.group(1).strip():
            fail(path, "markdown image without alt text")
    for pattern, label in SECRETS:
        if pattern.search(text):
            fail(path, f"contains a {label}")

for image in sorted((ROOT / "docs" / "images").rglob("*")):
    if image.is_file() and image.suffix in (".webp", ".png") and image.stat().st_size > MAX_IMAGE_BYTES:
        fail(image, f"over 300 KB ({image.stat().st_size // 1024} KB)")

if problems:
    print("\n".join(problems))
    sys.exit(1)
print(f"ok: {len(FILES)} files checked, all relative links and images resolve")
