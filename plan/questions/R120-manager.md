# Questions from the manager: moving Google Drive into Cloud Home (proposed R-120)

Source: `plan/proposals/google-migration.md` (Part 1) and the report `2026-12-25-0050-google-migration-proposal`.
R-120 is a **proposed** requirement number ("migration-safe folder upload"); it is not in SPEC.md until you approve it.

## Q-R120-manager-1: Roughly how big is your Google Drive, and is any single file over 4 GB?
**Context:** Cloud Home takes one file per upload request, up to `MAX_UPLOAD_SIZE_MB=4096` (4 GB), and the browser sends 2 files at a time with the tab open. The size and file count decide whether a drag into the web app is enough, or whether files over 4 GB need their own handling (a higher limit, or a list for manual copying). On a Mac you can measure the mirrored folder with `du -sh ~/"My Drive"`, `find ~/"My Drive" -type f | wc -l` and `find ~/"My Drive" -size +4G`.
**Options:**
- Under 50 GB, no file over 4 GB
- 50-500 GB, no file over 4 GB
- Some files are over 4 GB (please say how many and how big)
- More than 500 GB or more than 100,000 files
**Default in use:** none; the how-to assumes "under 500 GB, no file over 4 GB" until you answer.
**Status:** open

## Q-R120-manager-2: Are there Google Docs, Sheets or Slides worth keeping?
**Context:** Drive for desktop copies Docs, Sheets and Slides only as small `.gdoc` / `.gsheet` / `.gslides` link files with no content (research, not tested on your account). Their content can only be taken out with Google Takeout, which converts them to docx / xlsx / pptx. If none are worth keeping, Takeout is not needed for Drive at all.
**Options:**
- Yes, keep them: export them with Takeout (Docs/Sheets/Slides only) and upload the converted files
- No, the link files are enough or can be dropped
- Not sure; tell me how to count them first
**Default in use:** the how-to includes the Takeout step as optional.
**Status:** answered 2026-12-31 (issue #164)
Option 2: no, the link files are enough or can be dropped. (The how-to leaves the Takeout step for Docs out.)

## Q-R120-manager-3: Should I build the migration-safe folder upload (R-120), or only write a how-to for today's upload?
**Context:** Today a second drop of the same folder is renamed to `My Drive(1)` and uploads everything again, empty folders are skipped, every file gets the upload time as its date, and files over 4 GB fail. Proposed R-120 changes the existing folder upload (no second upload path): merge into an existing folder of the same name, skip files that already exist with the same name and size (so a stopped import can be resumed), create empty folders, keep each file's modified time, and handle files over 4 GB (raise the limit or list them). It shares the skip-existing logic with the proposed Google Photos import (R-121).
**Options:**
- Build R-120 (recommended for a large Drive)
- Only write the how-to for today's behaviour; I accept the risk of duplicates and lost dates
**Default in use:** nothing is built; the how-to for today's product is in the report.
**Status:** answered 2026-12-31 (issue #165)
Option 1: build R-120. (Added to SPEC.md.)
