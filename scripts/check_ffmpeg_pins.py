#!/usr/bin/env python3
"""Re-checks the pinned ffmpeg downloads in packaging/ffmpeg-pins.json (R-076d).

For every entry, and for `url` and each of `mirrors`: download the file, compare its size and sha256 with the pin, and
check that the pinned `member` is inside the archive (.zip or .tar.xz) with the pinned `member_sha256`. A pin that no
longer downloads or no longer matches fails the run, so someone refreshes it deliberately (download, hash, run the
checks, commit) instead of an owner finding out on the day they press Install.

Usage: python3 -I scripts/check_ffmpeg_pins.py [--quick]
  --quick  only ask for the size with a HEAD request (no download, no hash); the scheduled job runs the full check.
Exits 1 and lists the problems when something is wrong. Network access is required; nothing is written to the repo.
"""
from __future__ import annotations

import hashlib
import json
import sys
import tarfile
import tempfile
import urllib.request
import zipfile
from pathlib import Path

PINS = Path(__file__).resolve().parent.parent / "packaging" / "ffmpeg-pins.json"
TIMEOUT = 120  # seconds per network read; the publisher's server can be slow


def request(url: str, method: str = "GET") -> urllib.request.Request:
    return urllib.request.Request(url, method=method, headers={"User-Agent": "cloud_home-pin-check"})


def check_quick(entry: dict, url: str) -> list[str]:
    with urllib.request.urlopen(request(url, "HEAD"), timeout=TIMEOUT) as r:
        size = int(r.headers.get("Content-Length", "-1"))
    return [] if size == entry["size_bytes"] else [f"size {size} != pinned {entry['size_bytes']}"]


def sha256_of(stream) -> str:
    digest = hashlib.sha256()
    while chunk := stream.read(1 << 20):
        digest.update(chunk)
    return digest.hexdigest()


def check_full(entry: dict, url: str, workdir: Path) -> list[str]:
    archive = workdir / "archive"
    digest, size = hashlib.sha256(), 0
    with urllib.request.urlopen(request(url), timeout=TIMEOUT) as r, archive.open("wb") as out:
        while chunk := r.read(1 << 20):
            digest.update(chunk)
            out.write(chunk)
            size += len(chunk)
    problems = []
    if size != entry["size_bytes"]:
        problems.append(f"size {size} != pinned {entry['size_bytes']}")
    if digest.hexdigest() != entry["sha256"]:
        return problems + [f"sha256 {digest.hexdigest()} != pinned {entry['sha256']}"]

    member = entry["member"]
    if entry["format"] == "zip":
        with zipfile.ZipFile(archive) as z:
            if member not in z.namelist():
                return problems + [f"member {member} is not in the archive"]
            member_hash = sha256_of(z.open(member))
    else:
        with tarfile.open(archive, "r:xz") as t:
            try:
                data = t.extractfile(member)
            except KeyError:
                data = None
            if data is None:
                return problems + [f"member {member} is not in the archive"]
            member_hash = sha256_of(data)
    if member_hash != entry["member_sha256"]:
        problems.append(f"member sha256 {member_hash} != pinned {entry['member_sha256']}")
    return problems


def main() -> int:
    quick = "--quick" in sys.argv[1:]
    pins = json.loads(PINS.read_text())
    failures: list[str] = []
    for entry in pins["entries"]:
        for url in [entry["url"], *entry.get("mirrors", [])]:
            label = f"{entry['target']} {url}"
            try:
                if quick:
                    found = check_quick(entry, url)
                else:
                    with tempfile.TemporaryDirectory() as tmp:
                        found = check_full(entry, url, Path(tmp))
            except Exception as e:  # network, HTTP, corrupt archive: all mean the pin needs attention
                found = [f"{type(e).__name__}: {e}"]
            print(("FAIL " if found else "ok   ") + label, flush=True)
            failures += [f"{label}: {p}" for p in found]
    if failures:
        print("\nProblems:\n" + "\n".join("  " + f for f in failures), file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
