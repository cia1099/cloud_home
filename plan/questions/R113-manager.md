# Questions from the manager: downloading several files (R-113)

Source: owner improvement item 4 (`plan/proposals/2026-12-20-owner-improvements.md`).

## Q-R113-manager-1: How many files may download one by one before an archive is used?
**Context:** You asked that a selection below 1 GB downloads as separate files instead of a ZIP. Browsers ask "allow multiple downloads?" or quietly stop after a few automatic downloads, phones more than desktops, so a selection of 40 small photos would turn into 40 prompts or missing files.
**Options:**
1. Up to 10 files under 1 GB download one by one; 11 or more, a folder, or 1 GB and more become an archive.
2. No count limit, only the 1 GB rule.
3. Ask each time: "Download 14 files separately or as one ZIP?"
**Default in use:** option 1.
**Blocking:** no
**Status: answered 2026-12-20** — owner (#128): Neither option exactly. The number of files should not decide the archive; only folders and total size should. The 1 GB limit must be adjustable by the user in Settings (default 1 GB), not hard-coded and not in .env. Photos and videos must never become an archive on a phone: use the share sheet with the files (navigator.share), so iOS offers "Save N Images" to Photos and Android its own apps. Where it isn't available, download them one by one. Other files on a phone: one by one; if the browser blocks some, list the files that didn't start with a button for each. Desktop: Chrome and Edge save all files into a folder the user picks (showDirectoryPicker); other browsers download them one by one. Archive only for a folder in the selection, or a total above the Settings limit. Tester: check iOS Safari and Android Chrome on real phones with 30+ photos, and state what wasn't checked. → R-113 change.

## Q-R113-manager-2: Should the download size limit follow you to your other devices?
**Context:** You asked that the 1 GB limit (above it, a selection becomes an archive) is set in Settings. A phone and a computer may want different limits, and a per-device setting needs no server change.
**Options:**
1. Per device (stored in this browser), like the remembered Photos view.
2. Per account (one value on every device; a small backend setting).
**Default in use:** option 1.
**Blocking:** no
**Status:** answered 2026-12-21 — owner (#131): "option 1" (per device, stored in this browser; as built).
