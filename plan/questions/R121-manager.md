# Questions from the manager: moving Google Photos into Cloud Home (proposed R-121)

Source: `plan/proposals/google-migration.md` (Part 2) and the report `2026-12-25-0050-google-migration-proposal`.
R-121 is a **proposed** requirement number ("Google Photos Takeout import"); it is not in SPEC.md until you approve it.

## Q-R121-manager-1: Do your Google Photos albums and favourites matter?
**Context:** Takeout is the only bulk way out of Google Photos (research, not tested). It puts a JSON file next to every photo with the date taken, GPS, description and favourite flag, and a second copy of every album photo in a folder per album. Option A tidies the export on your computer with a tool (GPTH or `exiftool`) and then uploads plain photos: dates and places are kept, albums, favourites and descriptions are lost. Option B (proposed R-121) is an import in the web app that reads the JSON files, uploads each photo once, and recreates albums and favourites with Cloud Home's existing album and favourites features.
**Options:**
- Yes, they matter: build Option B (R-121, recommended)
- No: Option A is enough, no product change
**Default in use:** Option B is recommended; nothing is built until you answer.
**Status:** answered 2026-12-31 (issue #166)
Option 1: yes, they matter: build Option B. (R-121 added to SPEC.md.)

## Q-R121-manager-2: How much of your Google Photos is video, and should Photos mode start showing videos?
**Context:** Photos mode in Cloud Home shows images only (the server lists `image/*` files, and a drop onto Photos leaves out every other file and says how many it skipped). Videos, Live Photo movies and motion photos uploaded through Drive mode are stored and play there, but do not appear in the Photos timeline. Showing videos in Photos would be a separate requirement.
**Options:**
- Hardly any video; images only is fine
- A lot of video: add a separate requirement so Photos mode shows videos too
- A lot of video, but Drive mode is fine for them for now
**Default in use:** Photos stays images only; videos go into a folder in Drive mode.
**Status:** open

## Q-R121-manager-3: Roughly how big is your Google Photos library?
**Context:** The size decides how many Takeout archives you download (Takeout splits an export into zips of a size you choose) and how long the upload runs with the tab open. One Takeout request can export both Drive and Photos. Google One or the Google Photos storage settings show the space used.
**Options:**
- Under 50 GB
- 50-200 GB
- 200 GB-1 TB
- More than 1 TB
**Default in use:** none; the how-to assumes one request with 50 GB archives.
**Status:** open
