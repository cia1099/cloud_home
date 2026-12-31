# R-121 layout review: Google Photos import

**Verdict: pass** (fourth look, 2027-01-01, merge ee61257; UP-8 and UP-9 fixed here too, 0 open).

## Fourth look: the list in the summary (2027-01-01)

The summary with 250 failed and 210 other files, by keyboard, 390 and 1280 px, light and dark, three languages, Chromium and WebKit: 5 px between the ring of the list and the text, group header 44 px high with every pointer, nothing else moved. Numbers and picture: `R-120-upload-layout.md`, fourth look. **Not covered:** 800 and 1680 px, a real export.

## Third look: GP-10 (2026-12-31)

**Verdict then: pass** (merge b811ee6; 0 open).

**Covered:** the start sheet from counting to ready, 60 photos with Google's data, at 390 x 844, 800 x 900 and 1280 x 800, light, all three languages, Chromium and WebKit; the height was read in every frame. **Not covered:** the summary, dark, a real export.

- **GP-10: fixed.** The place of the sentence is 48 px in 简体中文 and 繁體中文 (one line of 24 while counting, two lines of 24 afterwards) and 42 px in English (21 and 42), the same before and after in all 18 cases.
- The sheet itself still changes once, when rows at 0 go (here 543 to 393 px at 1280): accepted in the second look.
- The list in the summary is the one of *Upload Details*: UP-8 and UP-9 of R-120 apply there too.

## Second look (2026-12-31)

**Verdict then: pass** (merge 805dc28; 0 blocks, 1 new polish).

GP-1 to GP-9 are fixed; GP-4 leaves 6 px in Chinese (GP-10).

**Covered:** Settings row with an ordinary folder, a folder without pictures, and in Chromium the real folder picker; start sheet counting, ready, second run, parts missing; summary with failures and with only a file over the limit; *Retry Failed*; Return and Esc. 390 x 844, 390 x 560, 800 and 1280 px, Chromium and WebKit, light and dark, all three languages (not every combination). **Not covered again:** running, paused, stopped. Server errors were made up.

| Id | Result | Measured, both engines |
|---|---|---|
| GP-1 | Fixed | A folder of ordinary pictures opens the sheet with *No data* and "Photos 2"; Esc: nothing sent, no panel. Without pictures: 0 and *Import* off. After Esc the focus is on *Choose Folder…* |
| GP-2 | Fixed | 6 photos without Google's data, 3 of them failed: *Without Google's data* 3 |
| GP-3 | Fixed | Grabber centred in the start sheet, the summary and *Upload Details* |
| GP-4 | Fixed in English | 1280: 547.5 px before and after; phone 577 and 577. Chinese: GP-10 |
| GP-5 | Fixed | Dark bars `#48484a`, clearly visible |
| GP-6 | Fixed | *Done* has the focus; Return closes and stays in Photos |
| GP-7 | Fixed | Only a file over the limit: no *Retry Failed*, neither in the row nor in the summary |
| GP-8 | Fixed | Fills as in the spec, `--well` in dark `rgba(120,120,128,.12)` |
| GP-9 | Fixed | "請保持分頁開啟" 87 px, "请保持标签页打开" 99 px, was 203 with the time; the whole line was not produced by a real long run |

**The rest of the height change: accepted.** Rows at 0 disappear and *Already there* appears when the numbers arrive: 547 to 441 px, or to 628 px, at 1280. The buttons move by up to 53 px, once. On the phone the sheet stands on the bottom edge and they do not move at all. A click aimed at *Cancel* cannot hit *Import*: they only move up or down, and *Import* is off until then. Showing rows with 0, or an empty place for *Already there*, would cost more calm than it saves. Written into the spec (3.3).

### New polish

| Id | Finding | Wanted |
|---|---|---|
| GP-10 | Chinese: the sheet still grows by 6 px when the sentence replaces the counting line (537 to 543 at 1280), *Cancel* moves 3 px. The two lines are 24 px high each, the reserved ones 21 | Same height: `.import-lead { min-height: 48px }` for `:lang(zh)` |

UP-6 and UP-7 of R-120 apply to the summary too; it uses the same list.

## First look (2026-12-31)

**Verdict then: changes needed** (build of 15:20; 1 blocks, 8 polish). The import looks and behaves like the mockup: sheet, panel, stop dialog and summary are clear, fit every window tried, and move nothing behind them. The one block: in Settings, choosing a folder that is not an export uploads its pictures at once, without asking.

**Covered:** Settings row; reading, counting, start sheet normal, second run (everything there), parts missing, no data, not enough space, zip files; importing, paused (offline), albums, stopped, *Continue*, finished, finished with failures (server error, too large, album), next to other uploads; *Stop the import?*; summary short, all groups open, with failures, with 230 failures. 390 x 844, 390 x 560, 800 x 900 and 1280 x 800, Chromium and WebKit. Light: English at 390 and 1280, 简体中文 at 800. Dark: 繁體中文 at 390 and 1280, English at 800 (sheets) and 1280 (panel, summary). Return, Esc and tab order in both engines; clicking outside the start sheet in Chromium; the sheet while the window shrinks to 700 x 500.
**Not covered:** 1680 px; a real Takeout export; a real drag from the desktop (made-up drops with real files; the folder picker of Settings was real); a real finger, Safari itself, real mouse clicks in WebKit (sent as events); the pauses for box, drive and full disk (checked for the shared panel in R-120); By Place as the drop target; 200 % text, reduced motion, reduced transparency, landscape phone, screen reader output.
**Made up in the browser:** free space, the size limit, server errors and, for the big numbers, the file sizes. Reading, comparing, uploads, albums and favorites are real.

## Measured

| What | Wanted | Found, both engines |
|---|---|---|
| Sheet and summary, 800 and 1280 | 440 px, centred | 440, centred |
| Sheet, phone | full width, at most to 24 px from the top | 390 wide; tallest (*Parts missing*, English) 770 of 844; second run with a notice 811 |
| 390 x 560 | list scrolls, buttons in view | sheet from 24 to 560, buttons 490 to 540 |
| 700 x 500 | same | sheet 20 to 480, buttons 420 to 456 |
| Panel | phone 12 px left, right, above the tabs; else 360 px, 20 px from the corner | the same; 133 to 194 px high, 266 with two more uploads |
| Behind the layers | nothing moves | nothing; only the "Offline" strip pushes the page down 33 px, as everywhere |
| Scrolling sideways | none | none |
| Settings row | in the card, 44 px button on the phone, hidden on touch only | 59.9 px high at 1280, button 36; phone 44; hidden on touch only |
| Focus: sheet, stop dialog | *Import* when ready; *Keep Importing* | as wanted; Return imports, Return keeps importing |
| Focus after Esc | the button that opened it; after a drop the page; after *Import* the panel's title | as wanted |
| Import ends while the panel is minimized | the panel opens, the summary does not | 63 (phone 68) to 157 (174) px high, no dialog |
| Tab order in the panel | title, minimize, X, buttons of the rows | as wanted |

## Blocks

### GP-1 Settings: a folder that is not an export is uploaded without asking
- **Where:** 1280 px, both engines. **Steps:** Settings › Photos › Import from Google Photos › *Choose Folder…*, choose a folder of ordinary pictures.
- **Actual:** no sheet. After 2.5 s the panel says "Upload complete, 2 uploaded" and a toast "Only pictures can be added in Photos". One wrong click in the picker (Documents, the whole Pictures folder) sends everything in it, and it must be found and deleted by hand.
- **Expected:** the row promises an import, and an import always shows its sheet first (`import-spec.md` 3.3; interaction rule 4, "show what will happen"). The spec only spoke of drops; it is now explicit (3.1).
- **Fix:** a folder chosen in Settings always opens the start sheet. If it is not recognised, treat it as an export without Google's data: the state *No data* exists, with counts, *Cancel* and *Import*; no new text. A folder without pictures or videos gives 0 and a disabled *Import*. Drops onto Photos stay as they are.

![](media/R-121/gp1-wrong-folder.jpg)

## Polish

| Id | Finding | Measured | Wanted | Fix |
|---|---|---|---|---|
| GP-2 | The summary says something untrue. *Without Google's data*, "Imported with the date in the photo or of the file", also counts files that failed or were already there | 230 failed, *Photos* 0, *Without Google's data* 230 | Only files this run imported (3.6) | Filter the list by the files that arrived |
| GP-3 | Phone: the grabber stands at the left edge in the start sheet, the summary and *Upload Details*; correct in the zip and stop dialogs | x 20 to 56 | x 177 to 213, centred | The sheets with `.body` are flex columns, where `justify-self` does nothing: add `align-self: center` to `.dialog::before` |
| GP-4 | The sheet grows when the numbers arrive, and the buttons move under the pointer | 1280: 472 to 548 px, *Cancel* 38 px lower; phone: 502 to 577 | Rows keep their place (3.3) | Show the second lines of *Videos* and *To upload* from the start and keep two lines for the sentence |
| GP-5 | Dark: the grey bars for the missing numbers can hardly be seen | `--track` `#2c2c2e` on about `#363638` | `--meter-track` `#48484a` (`system.md` 29) | `.facts .wait { background: var(--meter-track) }` |
| GP-6 | The summary opens with the focus on *Show in Drive*: Return leaves Photos for Drive. Without videos it is on the first group, at 390 x 560 in Chromium on the scroll area | every width, both engines | *Done* | As UP-4 in `ImportSummary` too. Listed because it is another component than *Upload Details* |
| GP-7 | *Retry Failed* is offered when the only failure is a file over the limit; it fails again at once, in the row and in the summary | "1 failed" before and after | No button; keep it if something else failed too | As UP-5, for imports |
| GP-8 | **Design fault.** Grey 13 px text in dialogs is too weak over very dark photos (light) and white photos (dark) | note 3.84:1; second lines 4.14:1 | 4.5:1 (section 4) | `.dialog` gets the fill of UP-3, `rgba(255,255,255,.95)`, dark `rgba(44,44,46,.96)`; `--well` in dark `rgba(120,120,128,.12)`. Computed 4.54 and 4.57. Spec, `system.md` and mockup changed |
| GP-9 | **Design fault.** Phone, Chinese: "剩餘 38 分鐘 · 請保持這個分頁開啟" is cut off, the warning loses its end | 203 px in about 196 | whole line | New strings, 177 and 190 px: `upload.keep_open` 请保持标签页打开 / 請保持分頁開啟. Glossary and mockup changed |

![](media/R-121/gp3-gp5-counting.jpg) GP-3 and GP-5.

## Decisions on the engineer's choices

1. **A file over the limit counts as failed: accepted.** One list, one reason, and the sum in the summary still adds up. The red line is in the row from the start of the run. Condition: GP-7. Written into 3.3.
2. **The row in the upload folder card, above the map card: accepted.** It says where photos go and how they get there; the map is another subject. Written into 3.1.
3. **A folder that is not an export starts an ordinary upload: not accepted** for Settings, see GP-1. It stays right for a drop onto Photos.

## Checked and dropped

- **"To Photos" stays "Photos" in Chinese (至「Photos」):** it is the real name of the folder in Drive, as Settings shows it and as ordinary Photos uploads say.
- **Focus falls to the page after *Continue*:** UP-2, being fixed. After Esc in WebKit the focus went to the title only because the test sent the click as an event; with the keyboard it returns to the button.
- **With other uploads running the dialog is *Cancel all uploads?*:** right, it stops them all; alone, or when the others are done, it is *Stop the import?*.
- **The page shows through sharply in WebKit pictures:** the test browser does not draw the blur (R-120).

## Against Apple's guidelines (apple-design)

- **Good:** progress is a real share of a known total and a pause says why (`progress-indicators.md`, Best practices). Stopping says what stays and what is lost, and the safe button has the focus (`alerts.md`, Buttons). Long lists are closed until wanted (`disclosure-controls.md`). Failures are glyph, color and words (`accessibility.md`). It is a quiet utility on purpose; *already there* is the thing to remember.
- **Found by it:** GP-8 (`accessibility.md`: 4.5:1 for text up to 17 pt), GP-5, and GP-1 by its principle *Agency*: people must be able to recover from a wrong choice.

## Pictures

![](media/R-121/start-1280.jpg) Start sheet, 1280 px.
![](media/R-121/start-phone-dark.jpg) Start sheet, phone, dark, 繁體中文.
![](media/R-121/running-1280.jpg) Importing, 1280 px.
![](media/R-121/running-phone-dark.jpg) Importing, phone, dark, 繁體中文.
![](media/R-121/summary-1280-dark.jpg) Summary, 1280 px, dark.
![](media/R-121/summary-phone.jpg) Summary, phone.
