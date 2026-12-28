# R-125 layout review: shared folder pages and public links

**Verdict: changes needed** (2 blocks, both with a cause shared with other areas; 6 polish). The page itself is the best built screen of the app: header, card, columns, margins and languages match the mockup. Reviewed 2026-12-29, build of `agent/manager`, invented data.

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
