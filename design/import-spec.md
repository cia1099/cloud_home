# Folder upload and Google Photos import: design spec (R-120, R-121)

For the frontend and backend engineer. Tokens and components: `system.md` (section 29 for the few additions). Strings: `glossary.md` table O, complete in three languages. **Mockup:** `design/mockups/folder-import.html` (open from disk; the dark bar picks state, language and appearance; `#gp-again?lang=zh-Hant&theme=dark&bare=1`). In the mockup, a click on *My Drive* or on the photo wall plays the drop.

**Thesis.** Moving in takes hours and gets interrupted. The design has one promise: *add the same folder again and only what is missing is sent*. So the count **already there** is always visible, next to uploaded and failed, and nothing is ever asked per file.

One queue, one panel (`.up`, `UploadPanel`), one result dialog. No new page, no second upload path.

## 1. Decisions

| # | Decision | Why |
|---|---|---|
| 1 | Merging into an existing folder is **told, not asked**: one quiet line in the folder's row, `upload.merge`, for as long as it is uploading. No dialog, no Undo toast. | Nothing is replaced or removed, so there is nothing to protect. The browser does not reveal names before the drop, so a warning while dragging is not possible. An Undo after 6,000 files would be a mass delete; stopping is the X, and what arrived can be selected and moved to Trash. |
| 2 | Order: read everything, compare with the box, then send. | Totals, "already there" and too-large files are right and visible before the first byte. |
| 3 | A stopped, broken or repeated run is continued by adding the folder again. The app remembers nothing between visits. | The box is the only truth. |
| 4 | The box being away (offline, drive gone, box restarting, drive full) **pauses** the queue; it never marks files as failed. | Otherwise a loose cable at night turns 8,000 files into 8,000 errors. |
| 5 | Import: recognised by content, not by folder names. | Google translates the names. |
| 6 | Import: albums and favorites are written at the end. | Adding needs the ids of all photos, also of those already there. The stop dialog says so. |
| 7 | Videos go next to the photos and show in Drive (default of Q-R121-manager-2). | |

## 2. Folder upload (R-120)

### 2.1 What is sent, and where

- **Merge.** Per folder of the drop, at every level: a folder with this name in the destination is used, otherwise it is created. If the name belongs to a *file*, the box numbers the new folder, and the next run finds that numbered folder by the rule below.
- **Already there.** A file is skipped when its folder on the box holds a file with the same name and size. Names are compared after trimming and Unicode NFC (macOS hands out decomposed "é"), case-sensitive like the box.
- **Same name, another size.** The box stores it under a numbered name (`budget(1).xlsx`), nothing is replaced. Next run: a sibling `stem(n)ext` with the same size also counts as already there, **unless the dropped folder itself has a file with that numbered name**. Without this exception two real files, `a.txt` and `a(1).txt` of the same size, would lose one.
- **Empty folders** are created (drop only; the browser's folder picker does not report them).
- **Left out silently** from folders: `.DS_Store`, `Thumbs.db`, `desktop.ini`, the macOS file `Icon` + carriage return, and folders named `.tmp.drivedownload` / `.tmp.driveupload`. The computer rewrites them, so each run would add another numbered copy. The how-to mentions it.
- **Too large.** The limit is `max_upload_bytes` from `GET /usage`. Shown with the normal size formatter: 4096 MB reads "4.3 GB", like the sizes next to it.
- **Loose files** behave as today: always sent, numbered if the name is taken. A loose file over the limit has no *Try Again*: it would be refused again.
- **The same folder dropped again while its row is active:** files already waiting or uploading for the same place are ignored; new ones join that row.

### 2.2 States of the panel

Header = ring, title, subtitle. A dropped folder is one row: name, bar, status lines. Lines are left out when their number is 0. "·" joins parts of one line.

| State | Ring | Title / subtitle | Row |
|---|---|---|---|
| **Reading** (from 300 ms after the drop) | spinner | `upload.scan.title` (one item) or `.title_many` / `upload.scan.found`, at most 4 updates a second | none; X = `upload.scan.stop`, stops at once without asking, nothing was sent |
| **Checking** | spinner | `upload.check.title` / `upload.scan.found` | none; X as above. Only existing folders are listed, 4 requests at a time. The folder picker starts here |
| **Uploading** | filling | `upload.title.active` (files left) / time left · `upload.keep_open` when more than 10 minutes remain, else time left · `upload.to` | bar; `{done} of {n} files · {loaded} of {total}`; `upload.there` · `upload.merge` (merge only if the top folder existed); amber `upload.large` |
| **Paused** | grey, pause glyph (full: amber, warning glyph) | `upload.title.paused` / `upload.keep_open` | first line = the reason (2.3), rest as above, bar stands still |
| **Stopped** | amber | `upload.title.cancelled` / `upload.to` | `{n} uploaded · {n} already there · {n} cancelled`; button `upload.continue` |
| **Finished** | green tick | `upload.title.done` / `upload.to` | green `{n} uploaded · {n} already there`; `upload.sum.renamed`; button `upload.details` only if there is something in it |
| **Finished with problems** (failed or too large > 0) | red | `upload.title.partial` with failed + too large / `upload.to` | counts; red `{n} failed · {n} too large`; `upload.sum.renamed`; `upload.retry_failed` (if any failed), `upload.details` |
| **Nothing to send** | green tick | `upload.title.there` / `upload.to` | `upload.there`. Only empty folders were new: `upload.title.done` and `upload.sum.folders` |

- **n of "{done} of {n} files" = files to send**, without already there and too large. Always: uploaded + already there + failed + cancelled + too large = files found.
- **Too large, before sending:** `upload.large` names the first three files and then `upload.more`, joined with `Intl.ListFormat` (conjunction). The full list with sizes is in Details afterwards.
- `upload.title.failed` ("Upload failed") stays only for loose files when *all* failed. One bad file among 10,000 is not a failed upload.
- **Continue and Retry Failed** run the check again for the files concerned: the answer to a file may have been lost after the box stored it.
- **Remaining time** leaves out paused time.
- **Queue order:** two at a time as today. Loose files and small later uploads go **before** the waiting files of an import, so one PDF does not wait six hours.

### 2.3 Pausing

| Cause | Reason line | Goes on |
|---|---|---|
| Browser is offline | `upload.paused.offline` | by itself, when online |
| `NETWORK` error while online | ask `/health` once. It answers: only this file fails (`error.FILE_UNREADABLE`, the browser cannot read it). It does not: `upload.paused.box` | by itself, `/health` every 5 s |
| `DRIVE_UNAVAILABLE` | `upload.paused.drive` | by itself, the file is tried again every 5 s |
| `INSUFFICIENT_STORAGE` | `upload.paused.full` (amber) | button *Try Again* |

The interrupted file is checked against the box before it is sent again. Every other error belongs to its file and the queue goes on. The computer sleeping looks like a lost connection and continues on waking. If the session ends, the sign-in page appears and the run is over; adding the folder again continues it.

### 2.4 Stopping

X while uploading opens the existing dialog `upload.cancel_all.*` with one more paragraph, `upload.cancel_all.resume`, when the queue contains a folder. **Changed for every use of this dialog:** *Keep Uploading* is the blue button and has the focus; *Cancel Uploads* is the grey one, on its left. Return must not end a three-hour upload. Closing the tab keeps the browser's own warning.

### 2.5 Details dialog

`Dialog`, 440 px, title `upload.details.title`. One `.facts` list with a disclosure row per group, first group open, empty groups left out: **Failed** (path, reason), **Over 4.3 GB** (path, size), **Saved under a new name** (path, `upload.saved_as`; explanation `upload.details.renamed_why`). Paths are relative to the dropped folder and wrap. Each list scrolls inside 176 px and is virtual from 200 lines. **Virtual rows (R-120 review)** have a fixed height of 70 px and three lines of one line each: file name in `--text`, folder path in `--text-2`, note in `--text-2`; padding 7 px above, 8 px below; each line ends in an ellipsis when too long, the full path is the `title` of the row. The file name is never the part that is cut off by a long folder path. Buttons: *Retry Failed* (only with failures), *Done*. *Done* has the focus, so Return closes the dialog. The focus ring of a group header lies inside it (offset -3 px), because the body clips; the header reaches over the whole width of the card (`margin-inline: -14px; padding-inline: 14px`), so the ring does not touch the text, and is 44 px high with every pointer (`min-height: 44px; margin-block: -11px`), so the ring has air above and below. The scroll area of a virtual list can be reached with Tab (`tabindex="0"`), ring inside it (offset -3 px); it reaches 8 px beyond the text on both sides (`.virtual-names { margin-inline: -8px }`, `.rrow { margin-inline: 8px }`), so that the ring does not run through the first letter.

### 2.6 Many files

10,000 files in 1,000 folders: the page answers a click within 100 ms in every state; one row in the DOM; state updates of all files together at most 4 times a second. The open folder refreshes at most every 2 s during a run, keeping scroll and selection.

## 3. Google Photos import (R-121)

### 3.1 Ways in

1. **Drop** the unzipped folder(s) onto Photos (By Date, By Place): several at once, because macOS unzips into `Takeout`, `Takeout 2`, …
2. **Keyboard, and no drag:** Settings › Photos, last row of the card with the upload folder, above the map card: `gp.title`, hint `gp.set.hint`, button `gp.set.choose` (folder picker). Whatever folder is chosen here, the start sheet opens before anything is sent; one that is not an export shows the state *No data* (3.3). Only a drop of ordinary photos onto Photos is an ordinary upload. Not shown for touch-only devices, which have no unzipped Takeout. The *Upload Photos* button stays as it is.

Dropped onto **Files**, a Takeout folder is an ordinary folder. The how-to says: photos go onto Photos.

### 3.2 Recognising

While reading, the panel shows *Reading* (2.2). The drop is an import as soon as one is true:

- a `.json` file has `photoTakenTime` and `title`. Look only at JSON files in folders that also hold pictures or videos;
- a dropped folder is called `Takeout` or contains `Google Photos` directly inside `Takeout` (then without Google's data, state *No data*);
- the drop has files `takeout-*.zip` or `.tgz` **and nothing else usable**: state *Zip files*.

Otherwise a drop is today's Photos upload (a folder chosen in Settings: 3.1). At recognition the panel gives way to the start sheet, which fills in its numbers while reading goes on. The person is still looking; a sheet minutes later would interrupt.

**Reading the tree** (names are never compared with "Photos from"):

- *Data file:* belongs to the picture in the same folder whose name it carries: `IMG.jpg.json`, `IMG.jpg.supplemental-metadata.json`, any cut-off of these, the numbered form `IMG.jpg(1).json` for `IMG(1).jpg`, and `IMG-edited.jpg` uses the file of `IMG.jpg`. The `title` inside settles doubts. All dropped roots are laid over each other first: picture and data can be in different zips.
- *Year folders:* names equal except for a four-digit year, whose pictures were taken in that year. If several patterns fit (*Christmas 2018*, *Christmas 2019*), the one with the most pictures.
- *Album:* any other folder with an album data file (`title`, no `photoTakenTime`). Its name is that `title`; if empty, the folder name.
- *One photo:* same name and size in an album and a year folder = one upload, member of the album. A picture only in an album (shared by somebody else) is uploaded once.
- *Edited copies* are imported next to the original (Q-R121-designer-1). *Archived* photos are imported like all others (Q-R121-designer-2). Photos with `trashed: true` are left out and counted.
- *Videos:* everything the box would store as `video/*`, plus Google's `.MP`, `.MV` motion files. The rest (`archive_browser.html`, unknown types) is *Other files*; matched data files and album data files are not counted anywhere.

This structure comes from published descriptions of Takeout, **not from a real export**. Whatever does not fit must end up in *Without Google's data* or *Other files*, never disappear.

### 3.3 Start sheet

`Dialog`, 440 px (phone: bottom sheet). Title `gp.title`, sentence `gp.intro`, `.facts` list, two notes, buttons *Cancel* and *Import* (`gp.import`, blue, focused when ready). The list scrolls, title and buttons stay.

| Row | Value | Second line |
|---|---|---|
| `gp.photos` | photos found, each once | |
| `gp.videos` | | `gp.videos.sub` |
| `gp.albums` | | `gp.albums.exist`, if some exist |
| `gp.favorites` | | |
| `gp.there` (only if > 0) | photos and videos already there | `gp.there.sub` |
| `gp.size` | bytes to send | `gp.size.sub`, free space as on Storage |

Rows other than *Photos* and *To upload* are left out at 0. Notes, 13 px: `gp.note.data` and `gp.note.time`.

| State | Difference |
|---|---|
| **Counting** | `gp.reading` in place of the sentence; grey bars for the values; rows keep their place: the second lines of *Videos* and *To upload* and the height of the sentence (two lines, in Chinese 24 px each) are there from the start. Rows that turn out to be 0 go, and *Already there* comes, when the numbers arrive; this one change of height is accepted; *Import* disabled. Cancel works at once |
| **Second run** | row *Already there*. This is also how a stopped import continues; no other wording needed |
| **Parts missing** | amber notice above the list: `gp.missing.title`, the facts that apply (`gp.missing.zips`, `.nojson`, `.nomedia`), `gp.missing.fix`. Shown when a zip lies in the drop, a data file has no picture, or more than 5 % of the pictures have no data. *Import* stays possible |
| **No data** | notice `gp.nodata` + `gp.missing.fix`; no album and favorite rows; without `gp.note.data` |
| **Not enough space** | notice `gp.space`; *Import* disabled |
| **Zip files** | small dialog `gp.zip.title`, `gp.zip.text`, *OK*. Nothing is uploaded |
| **Too large** | nothing on the sheet; *To upload* leaves these files out. They count as failed from the start of the run (red line in the row) and are listed under *Failed* with `error.PAYLOAD_TOO_LARGE`. *Retry Failed* only if something else failed too: a second try would be refused again |
| **Everything there** | *To upload* 0 bytes; *Import* is active and completes albums and favorites |

Cancel, Esc and a click outside close the sheet; nothing was sent and nothing is kept.

### 3.4 What is written

- **Folder:** `Photos/`, and `YYYY/MM` if the setting is on, by the date from Google's data, else the file's modified time.
- **Already there:** same name (or numbered sibling) and size **anywhere below `Photos/`**, not only in the target folder: the month setting may have changed since the last run. Photos elsewhere in Drive are not compared.
- **Date and place:** Google's data go with the upload; the info panel shows `photos.src.import` for `taken_source: import`. A place of 0, 0 means none.
  - *Wall clock.* `photoTakenTime` is UTC; the box stores the camera's local time as if it were UTC. The app therefore converts Google's time to this computer's time zone and sends that wall-clock time with a `Z`. Otherwise a photo taken at 7 in the morning in Taipei lands on the day before. The month folder uses the same value.
  - *Camera date.* It should stay when it lies within 24 hours of the value sent (then only the time zone differs, for example on a trip); beyond that Google's wins, because the person corrected it there. **The box does not do this yet**, see section 5.
  - The same time goes along as `modified_at`, for videos too: they have no `taken_at`, and the unzipped file's own date means nothing.
- **Albums:** an existing *manual* album with the same name (trimmed, NFC) gets the photos; of several, the oldest. A smart album does not count: a manual one with that name is created next to it. Two Takeout albums with one title become one. Videos are not put into albums.
- **Favorites** are only ever added. Photos without upload in this run (already there) get album and favorite too. Up to 1,000 ids per request.
- A photo removed from an album in Cloud Home comes back when the import runs again. The how-to says so.

### 3.5 Running, stopping, finishing

One row *Google Photos* (`gp.name`, icon `image`) in the upload panel. As in 2.2 to 2.4, with these differences:

| State | Title / subtitle | Row |
|---|---|---|
| Importing | `gp.active` / time left · `upload.keep_open` | `gp.progress` · bytes; `upload.there` |
| Paused | `gp.paused` | reason first (2.3) |
| Albums | spinner, `gp.finishing` / `upload.keep_open` | `gp.imported` |
| Stopped | `gp.stopped` / to Photos | `gp.imported` · `upload.there`; button *Continue* |
| Finished | green, `gp.done` / to Photos | `gp.imported` · `upload.there`; button `gp.show_summary` |
| Finished with failures | red, `gp.partial` / to Photos | plus red `upload.sum.failed`; *Retry Failed*, `gp.show_summary` |

- Another upload in the panel at the same time: the generic title `upload.title.active`.
- X while importing: `gp.stop` → dialog `gp.stop.*`, *Keep Importing* blue and focused, *Stop Import* grey. *Continue* works while the tab is open; later, the drop.
- When it ends, a minimized panel opens. **The summary does not open by itself:** after hours the person is doing something else, perhaps typing. The panel stays until it is closed.

### 3.6 Summary

Same dialog as Details, title `gp.sum.title`. Rows at 0 are left out, except *Photos*.

1. `gp.sum.failed`, open: path and reason; an album that could not be created as `gp.sum.album_failed`
2. `gp.photos`, `gp.videos` (**newly imported**; the video row has the link *Show in Drive* to `/files/:photosFolderId`), `gp.albums` with `gp.albums.exist`, `gp.favorites` (in the export and now marked)
3. `gp.there`
4. `gp.sum.nojson`, closed: list of names, `gp.sum.nojson.sub`. Part of the photos and videos above, not in addition: only what this run imported, not what was already there or failed
5. `gp.sum.trash` and `gp.sum.other` (closed list), `gp.sum.left_out`
6. under the list: `gp.sum.desc` with the number of descriptions

Check: photos + videos + already there + failed files = photos + videos on the start sheet. Buttons: *Retry Failed* (only with failures that can succeed, 3.3), *Done*, which has the focus.

## 4. Layout, appearance, accessibility

| | 390 | 800 | 1280 and wider |
|---|---|---|---|
| Panel | 12 px left and right, 12 px above the tab bar | 360 px, 20 px from the corner | same |
| Dialogs | bottom sheet, full width, up to 24 px from the top edge | 440 px, centred | same |

- Panel height grows with its lines (63 to 262 px measured); the row list scrolls from 264 px as today. The tallest sheet (*Parts missing*, English) is 762 px of 844 on the phone and fits without scrolling. At 390 x 560 the list scrolls and the buttons stay in view.
- Nothing in the page moves when panel or dialog opens.
- **Contrast**, computed over the blended layers in both appearances: at least 4.5:1 for all text. Links inside `.facts` in dark are `#64b5ff`, because `--accent` reaches only 4.0:1 there. The panel is denser than other glass, because it stays while the page behind it changes, also over photos: `rgba(255,255,255,.95)`, dark `rgba(44,44,46,.96)`, and its text buttons in dark are `#64b5ff`. Over nearly black photos (light) and over white ones (dark) all its text then keeps 4.5:1; with `--glass-pop` it was 4.0:1 (R-120 review). Dialogs use the same two fills, and `--well` in dark is `rgba(120,120,128,.12)` (R-121 review: 3.8:1 and 4.1:1 before).
- **Color never alone:** the ring carries tick, warning or pause glyph; every red or amber line says it in words.
- **Keyboard:** the panel is a labelled region at the end of the tab order; order: rows' buttons after minimize and X. Return in the start sheet = Import. After a dialog closes, focus returns to the button that opened it; after a drop, a stop, *Try Again*, *Continue* or *Retry Failed* (their button goes away), to the panel's title (`tabindex=-1`). When the panel disappears, to the page's main area.
- **Screen readers:** the visible title counts down with every file and must **not** be a live region (it is `role=status` today: change it). A hidden `role=status` announces only: each change of state (title, plus the reason when paused) and every tenth percent (`upload.announce`). Start sheet: `aria-busy` while counting, then the first sentence is announced once. Bars are `role=progressbar` with name and value; grey value bars are hidden.
- **Motion:** panel and sheets as today. Reduced motion: no entrance, spinner at 2.4 s per turn, progress still updates.
- **Interaction rules used** (`system.md` 24): 1 drop it where it belongs; 2 *Upload* stays available during a run; 3 click outside and Esc; 4 the merge is told, nothing is replaced; 5 no run without a visible stop; 7 Settings row and picker for people who don't drag, 44 px targets on touch. Not met: Undo for an upload (decision 1).

## 5. API

Built already (`spec/backend.md`, upload fields): `modified_at`, `taken_at`, `latitude`, `longitude` with `POST /files/upload`; `max_upload_bytes` in `GET /usage` and its SSE event; albums and favorites can be added to twice without harm.

| Still open | Why | Proposal |
|---|---|---|
| `taken_at` always beats EXIF | Photos with a correct camera date from a trip move by the time difference, often to another day | keep EXIF when it is within 24 hours of `taken_at` |
| `POST /files/upload` on a full drive answers `INTERNAL_ERROR`; `INSUFFICIENT_STORAGE` exists only for saving text (`src/services/file_service.rs`) | the pause *drive is full* (2.3) cannot be told from other errors | answer `507 INSUFFICIENT_STORAGE` when writing fails for lack of space |

**Accepted limit:** a photo imported without Google's data does not get its date on a later run, because it is already there. `gp.missing.fix` says so before the import.

## 6. How-to pages (R-120 g, R-121 h)

Say in one line each: unzip every Takeout file; drop all folders together; keep the tab open; add the same folder again to continue; empty folders come only with a drop; system files such as `.DS_Store` are left out; a file changed without changing its size counts as already there; keep the Takeout folder until the summary is checked.
