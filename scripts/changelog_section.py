#!/usr/bin/env python3
"""Print the CHANGELOG.md section for a version: the exact text of its GitHub Release page.

Fails when the page would have a gap: no section for the version, or a stable version whose
section lists no changes, points to other sections, or left its release candidates unmerged.
The release workflow runs it before it builds anything; run it before you create a tag.
"""
import re, sys
version = sys.argv[1]
text = open("CHANGELOG.md", encoding="utf-8").read()
m = re.search(rf"^## \[{re.escape(version)}\][^\n]*\n(.*?)(?=^## \[|^\[[^\]]+\]: |\Z)", text, re.S | re.M)
if not m or not m.group(1).strip():
    sys.exit(f"CHANGELOG.md has no notes for {version}")
notes = m.group(1).strip()
if "-" not in version:
    rcs = re.findall(rf"^## \[({re.escape(version)}-[^\]]+)\]", text, re.M)
    if rcs:
        sys.exit(f"merge these sections into [{version}] in CHANGELOG.md: {', '.join(rcs)}")
    if not re.search(r"^### .+\n+- ", notes, re.M):
        sys.exit(f"the [{version}] section of CHANGELOG.md lists no changes (### Added, Changed, Fixed ...)")
    if re.search(r"sections?\s+below", notes):
        sys.exit(f"the [{version}] section of CHANGELOG.md points to sections the release page does not show")
print(notes)
