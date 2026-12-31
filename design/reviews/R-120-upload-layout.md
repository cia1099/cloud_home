# R-120 layout review: folder upload, panel and dialogs

**Verdict: pass** (fourth look, 2027-01-01, merge ee61257; UP-8 and UP-9 fixed, 0 open here).

## Fourth look: UP-8 and UP-9 (2027-01-01)

**Covered:** *Upload Details* with 250 failed files and 2 too large, and the summary of the Google Photos import with 250 failed and 210 other files. By keyboard, 390 x 844 (English light, 繁體中文 dark) and 1280 x 800 (English light, 简体中文 dark), Chromium and WebKit: 16 cases. Failures made up in the browser. **Not covered:** 800 and 1680 px (the rule no longer depends on width or pointer), the short list under 200 lines, Safari itself, a screen reader.

| Id | Result | Measured, the same in all 16 cases |
|---|---|---|
| UP-8 | Fixed | Between the ring and the first letter: 5 px. List 338 px wide in a card of 350 (390), 380 in 392 (1280); the ring lies whole inside the card |
| UP-9 | Fixed | Header 44 px high with mouse and touch, as wide as the card. Inside the ring: 11 px beside the text and the arrow, 8.5 px above and below the text |
| Nothing else moved | Right | Texts, arrows, lines, buttons and scroll height compared with the old rules put back: identical, first group open and all groups open |

![](media/R-120/ring-fixed.jpg) The list, phone; a group header with a mouse, 1280 px; the import summary, dark, WebKit.

Against Apple's guidelines (apple-design): the header reaches the 44 px of `accessibility.md`, and the ring now frames what it marks without covering it (`focus-and-selection.md`). The line cut at the lower edge is meant: it shows that the list goes on.

## Third look: UP-6 and UP-7 (2026-12-31)

**Verdict then: pass** (merge b811ee6; 0 blocks, 2 new polish, both faults of my values).

**Covered:** *Upload Details* by keyboard in Chromium and WebKit: 250 failed files at 390 x 844 (繁體中文, dark) and 1280 x 800 (English, light), 12 failed files at 800 x 900 (English, light). Failures made up in the browser. **Not covered:** Safari itself, a screen reader, the import summary (same component, not opened).

| Id | Result | Measured, both engines |
|---|---|---|
| UP-6 | Fixed | The header is as wide as the card (350 of 350, 392 of 392). Inner edge of the ring to the text: 11 px; to the arrow: 11 px |
| UP-7 | Fixed | WebKit: Tab goes header, list, *Retry Failed*. In the list Down moves 40 px, Page Down a page, End to the last line (17,324 of 17,500), Home back. The short list works the same way |

### New polish

| Id | Finding | Measured | Wanted |
|---|---|---|---|
| UP-8 | **Design fault** ("ring inside it"). The ring of the long list runs through the first letter of every line | ring x 458 to 461, text from 458 (1280); 34 to 37 and 34 (390) | `.facts .virtual-names { margin-inline: -8px }` and `.facts .virtual-names .rrow { margin-inline: 8px }`: 5 px between ring and text |
| UP-9 | With a mouse the ring of the group header is as low as the line: 16 px inside for 15 px text. On touch it is right | header 22 px high at 800 and 1280, 44 at 390 | The touch rule for every pointer: `.facts summary { min-height: 44px; margin-block: -11px }`, without the media query. The whole row can then be clicked as well |

Both tried in the running app by adding the CSS, 390 and 1280, both engines: dialog, card, lines of text and buttons stay where they are, to the pixel. Spec 2.5 changed.

![](media/R-120/ring-list.jpg) The list today; with UP-8; the header with UP-9.


## Second look (2026-12-31)

**Verdict then: pass** (merge 805dc28; 0 blocks, 2 new polish).

UP-1 to UP-5 are fixed. Chromium and WebKit at 390 x 844, 390 x 420, 800 and 1280 px; light and dark at 390 and 1280; English, 简体中文 (800), 繁體中文 (390, dark). Failures and the full drive were made up in the browser. The panel's other states were not looked at again; only their fill, focus and buttons changed.

| Id | Result | Measured, both engines |
|---|---|---|
| UP-1 | Fixed | 210 lines: every row 70 px with name, folder and reason, one line each; the name is whole, only the folder ends in "…". 8 px above (1 of it the line) and 8 below. Full path in the `title`. A name of 100 characters is cut at its end; the `title` has it. At 390 x 420 the sheet runs from 35 to 420, buttons 350 to 400 |
| UP-2 | Fixed | After *Try Again*, *Continue* and *Retry Failed* the focus is on the panel's title |
| UP-3 | Fixed | Fill `rgba(255,255,255,.95)`, dark `rgba(44,44,46,.96)`, for panel and dialogs |
| UP-4 | Fixed | *Done* has the focus, Return closes, the focus goes back to *Details*. The ring is complete, but see UP-6 |
| UP-5 | Fixed | No *Try Again* on a loose file over the limit; no *Retry Failed* when nothing else failed |

![](media/R-120/details-long-fixed.jpg) The long list, fixed.

### New polish

| Id | Finding | Wanted |
|---|---|---|
| UP-6 | **Design fault** (my offset of -3 px). The focus ring of a group header runs through the first letter and touches the arrow: text and ring both start at x 34 (390 px). Also in the import summary. ![](media/R-120/ring-touches-text.jpg) | Ring over the whole width of the card, 14 px beside the text: `.facts summary { margin-inline: -14px; padding-inline: 14px }`. Spec 2.5 changed |
| UP-7 | WebKit: Tab goes from the group header straight to *Retry Failed*; the long list cannot be reached or scrolled with the keyboard. Chromium makes a scroll area focusable by itself | `tabindex="0"` on the scroll area of the long list, ring inside it |

## First look (2026-12-31)

**Verdict then: changes needed** (web app of commit 8a8968e; 1 blocks, 4 polish). The panel itself is right: calm, readable, the same as the mockup to the pixel. The one block is in *Upload Details*: with 200 or more failed files in deep folders, the file names are not visible.

**Covered:** reading, reading stopped, checking, uploading, minimized, *Cancel all uploads?* and Esc, pauses (offline, box away, drive away, full), going on after each, stopped, *Continue*, finished, finished with failures, too large, saved under a new name, already there, only empty folders, six rows and scrolled, Details with a short list, all groups open, 420 px high, and 210 and 250 lines. Each at 390, 800 and 1280 px in Chromium and WebKit, light and dark; English at all widths, 繁體中文 at 390 and 1280, 简体中文 at 800; a folder name of 91 characters. All states but the long list also at 1680 px, English, light: measured only. Keyboard order in both engines; clicking outside the cancel dialog in Chromium.
**Not covered:** a real drag from the desktop and the browser's folder picker (made-up drops with real files), a real finger, Safari itself, real mouse clicks in WebKit (sent as events), a run of more than 10 minutes (*Keep this tab open* next to the time), an upload in *Shared with you*, 200 % text zoom, reduced motion, reduced transparency, a phone in landscape, screen reader output.
**The box's answers** for full, drive away, box away and failed were made up in the browser; uploads, comparison and folders are real.

## Measured

| What | Wanted | Found, both engines |
|---|---|---|
| Panel at 390 | 12 px left, right and above the tab bar | 12, 12, 12 |
| Panel at 800, 1280, 1680 | 360 px wide, 20 px from the corner | 360, 20, 20 |
| Header, 1280: title, name, bar | mockup: x 954, 950, 950; bar 302 x 4 | the same |
| Height | grows with its lines, list scrolls from 264 px | 63 to 245 px; six rows 327 (264 + header); 68 minimum on the phone (buttons 44 px) |
| Cancel dialog | 440 px centred; phone: sheet, full width | 440 at x 420 of 1280; 390 wide, bottom edge 844 |
| Details | list 176 px, buttons in view, 24 px from the top at most | 176; at 390 x 420 sheet from 24 to 420, buttons 350 to 400 |
| Scrolling sideways | none | none |
| Behind the panel | nothing moves | nothing. Differences only where the list itself got a new folder or the "Offline" strip came (33 px, as everywhere in the app) |
| Focus | after a drop: title; dialog: *Keep Uploading*; Esc: X; panel closed: page | as wanted |
| Tab order | minimize, X, buttons of the rows | as wanted |

## Blocks

### UP-1 Upload Details with many lines: the file name is cut off
- **Where:** all widths, both engines. **Steps:** drop a folder with 210 failing files three folders deep, *Details*.
- **Expected** (`import-spec.md` 2.5): the path wraps, so a person can see which file failed. **Actual:** from 200 lines on, the path is cut after two lines (36 of 73 px shown), at its end. Every line reads "Sorted by day and by person, second attempt/A day at the sea with the whole family and all the neighbours from our…"; "IMG_1000_original_unedited.jpeg" is nowhere. A path fits up to about 90 characters. In a migration that is exactly the case this dialog is for.
- Also: the note ends 1 px above the dividing line, 7 px are above the text.
- **Fix:** virtual rows with three lines: file name, folder, note; 70 px high. The spec now says so (2.5); it did not say before how a virtual row keeps its height. Short lists stay as they are.

![](media/R-120/up1-longpath.jpg)

## Polish

| Id | Finding | Wanted | Fix |
|---|---|---|---|
| UP-2 | After *Try Again* (full drive), *Continue* and *Retry Failed* in the row, the button disappears and the focus falls to the page (`body`). Every width, both engines, also with Enter. A screen reader loses its place | Focus on the panel's title, as after a drop | `title.current.focus({ preventScroll: true })` after the three |
| UP-3 | **Design fault.** The panel stays open in Photos. Over nearly black photos its grey text has 4.0:1 in light (#6e6e73 on 228, 228, 229). Computed for dark over white photos: 3.95:1 | 4.5:1 everywhere (section 4) | Panel background `rgba(255,255,255,.95)`, dark `rgba(44,44,46,.96)`, text buttons in dark `#64b5ff`: computed 4.58 and 4.80. Spec, `system.md` and mockup changed |
| UP-4 | Details opens with the focus on the first group: Return closes the group. On touch sizes the focus ring is cut off at the top | *Done* has the focus, as in the mockup; ring complete | `autofocus` on *Done*; `summary:focus-visible { outline-offset: -3px }` |
| UP-5 | A loose file over the limit offers *Try Again*, which can only fail again | No button | Leave it out for `error.PAYLOAD_TOO_LARGE` |

## Checked and dropped

- **The page moves when the panel is minimized:** no. The pointer was left on a folder that appeared from under the panel, and that folder rose by its normal 2 px hover effect.
- **3.95:1 in Details:** no. The measurement had hit a line scrolled out of its list. The text is #6e6e73 on white: 5.07:1.
- **In WebKit pictures the page shows through sharply behind panel and dialogs:** the test browser. It does not draw `backdrop-filter: blur()` in the simplest test page either. This also explains the same open remark in the R-125 reviews (Download dialog, previews). A look in Safari is still worth it.

## Against Apple's guidelines (apple-design)

- **Good:** progress is determinate as soon as the total is known, and a stalled run says why and what to do (`progress-indicators.md`, Best practices). Stopping explains what stays, the safe button is blue, at the end and has the focus (`alerts.md`, Buttons). State is never color alone: tick, pause and warning glyph plus words (`accessibility.md`). Nothing decorative; the count *already there* is the one thing to remember, and it is always there.
- **Found by it:** UP-1 (`lists-and-tables.md`: keep text recognizable that would be cut off) and UP-3 (`accessibility.md`: 4.5:1 up to 17 pt).

## Pictures

![](media/R-120/uploading-1280.jpg) Uploading, 1280 px.
![](media/R-120/paused-phone-dark.jpg) Paused, phone, dark, 繁體中文.
![](media/R-120/finished-1280-dark.jpg) Finished, some files too large, dark.
![](media/R-120/details-800-zh.jpg) Details, 800 px, 简体中文.
![](media/R-120/cancel-phone.jpg) Cancel all uploads?, phone.
