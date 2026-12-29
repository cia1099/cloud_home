# R-125 layout review: shared folder pages and public links

**Verdict: pass** (second look, closed 2026-12-29 on the build of commit 5a46219; 0 blocks).

## Second look (2026-12-29)

### SF-9 and the strip, looked at again (commit 5a46219)

**SF-9 is fixed.** Header and rows are one card again, centred, at all seven widths in both engines, on the public link and in Shared with You:

| | 390 | 800 | 900 | 1100 | 1180 | 1280 | 1680 |
|---|---|---|---|---|---|---|---|
| public link | 16-374 | 24-776 | 24-876 | 120-980 | 160-1020 | 210-1070 | 410-1270 |
| Shared with You | 16-374 | 100-776 | 100-876 | 272-1076 | 284-1144 | 334-1194 | 534-1394 |

**The strip on public links (R-123) still passes:** 84 px high with 56 px pictures (phone 72 and 48), 12 of 12 pictures loaded, one ring, name and "1 of 12" above, nothing overlaps, at all seven widths in both engines.
**Covered:** folder link with 21 files, one with 70, the folder in Shared with You, one picture opened from the list; light and dark, three languages. **Not covered:** a real finger, Safari itself, the pages for one file, the download.

![](media/R-125/second/sf-aligned.jpg)

### As first written

Merged app of 2026-12-29 (not rebuilt), invented data. The eight findings are fixed; the fixes caused one new block.

**Covered:** public link to a folder (top, scrolled, subfolder, empty, 70 files, link gone, too busy), format dialog, preview with strip, single-file links (image, PDF, video), the folder in Shared with You. 390, 800, 1280 and 1680 px in Chromium and WebKit, light and dark, 简体中文 and 繁體中文 once per screen.
**Not covered:** a real finger on a touch screen, real mouse clicks in WebKit (screen locked, clicks were sent as events), Safari itself, 200 % text zoom, reduced transparency, a folder removed while browsing, the download itself on an iPhone.

| Id | Result |
|---|---|
| SF-1 | Fixed: bottom sheet on the phone. |
| SF-2 | Fixed: 72 px top bar, second line white at 90 %. |
| SF-3, SF-4 | Fixed: *Download* visible at 1280 x 800 and 390 x 780, PDF without the black bar. |
| SF-5 to SF-8 | Fixed: one mark, brand bar on every public page, 44 px targets, bullets back. |

The strip on public links now shows pictures; all 12 were loaded after 0.4 s, the open one in the middle.

### Block found then (fixed, see above)

**SF-9 The file list no longer stands under its header.** New, caused by the fixes (commit 54fc61b). Every width, both engines, public link and Shared with You.

| Page | Header card | Rows |
|---|---|---|
| public, 1280 | 210-1070 | **0-860** |
| Shared with You, 1280 | 334 start | **248** start |
| public, 1680 | 386-1294 | **0-860** |
| public, 800 | centred, 24 px margins | **0-752** |
| public, 390 | 16-374 | **0-358** (touches the left edge) |

- **Expected:** header row and rows are one card on the same edges (`shared-folder-spec.md` 2).
- **Cause:** `.sf .virtual` in `shared-folder.css` has a width but no centring; it used to come from the shared `.rows` rule, which now only applies in `.lpage` (`app.css:500`).
- **Fix:** add `margin-inline: auto` to `.sf .virtual`. Tried in the running app: 210-1070 at 1280, 16-374 at 390.
- Add a check to the browser tests: left and right edge of header row and first file row are equal at 390, 800, 1280 and 1680 px.
- ![](media/R-125/second/fault-sf-left.jpg)

**Pictures:** `second/sf-strip-desktop.jpg` (before: `sf-caption.jpg`), `second/sf-strip-phone.jpg` (`pv-strip.jpg`), `second/sf-format-phone.jpg` (`sf-dialog.jpg`; SF-9 can be seen behind the sheet).

## First look (2026-12-29)

**Verdict then: changes needed** (2 blocks, both with a cause shared with other areas; 6 polish). The page itself is the best built screen of the app: header, card, columns, margins and languages match the mockup. Reviewed 2026-12-29, build of `agent/manager`, invented data.

**Covered:** public link to a folder (top, scrolled, subfolder, empty folder, 70 files, link gone), format dialog, *Preparing* state, preview from the list with the strip (image, PDF, Markdown, next image, close), public links to one image, PDF and video; Shared with You folder (same steps, share ended). 390, 800, 1280, 1680 px in Chromium and WebKit; dark and light, three languages. The page keeps its position when the dialog or a preview opens and closes (0 px).
**Not covered:** amber "busy" notice (429), folder removed while browsing, real download in Safari on an iPhone, audio and Markdown as a single-file link. The strip shows glyphs instead of pictures on public links: expected, the tested backend is older than the public thumbnails.

## Blocks

### SF-1 The format dialog is not a bottom sheet on the phone
- **Where:** 390 px, *Download All* and folder rows, both engines, both places.
- **Expected:** "bottom sheet on phone" (`shared-folder-spec.md` 2). **Actual:** a centred card, 18-372 x 241-539.
- **Fix:** with DR-8, once in `Dialog.tsx`.
- ![](media/R-125/sf-dialog.jpg)

### SF-2 "4 of 12" cannot be read on a bright picture
- **Where:** image preview, 800 px and wider, both engines; the same component as in Drive. Full entry: PV-1 in `R-125-previews-layout.md`.
- ![](media/R-125/sf-caption.jpg)

## Polish

| Id | Finding | Expected, actual | Fix |
|---|---|---|---|
| SF-3 | Link to one PDF: *Download* is below the window | The page exists to download. At 1280 x 800 the page is 952 px high and the button starts under the fold; at 390 px the same | Limit the PDF box to `max(320px, 100dvh - 400px)` ![](media/R-125/sf-pdf.jpg) |
| SF-4 | Link to one PDF: a black bar between the white pages | The viewer's dark stage shows through on a light page | In the embed: gap 12 px in `--surface-2`, page shadow `--sh-1` |
| SF-5 | "This link isn't available" shows two tiles on top of each other (logo and red link) | One mark per status page (`system.md` 19 Auth card: form **or** status mark) | Leave the logo out when a status mark is shown; put the product name in the top bar as on the folder page ![](media/R-125/sf-gone.jpg) |
| SF-6 | Single-file pages have no "Cloud Home" bar, folder pages do | One frame for all public pages | Use `.sf-brand` for both and drop the 64 px logo above the file |
| SF-7 | Phone: language switch 36 px high | 44 px | See SH-8 |
| SF-8 | The Markdown document shows a list without bullets when it also has check boxes ("Stove", "Pan") | Plain items keep their bullet | `list-style: none` only on the items with a check box |
