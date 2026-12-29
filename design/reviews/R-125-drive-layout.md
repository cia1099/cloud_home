# R-125 layout review: Drive

**Verdict: pass** (*Download* dialog, second look, 2026-12-30 on the build of commit 08c8d2a; 0 blocks, 0 polish).

## The *Download* dialog, second look (2026-12-30, commit 08c8d2a)

Only the dialog, on a plain-http address, with the archive slowed down and broken off by a proxy.

**Covered:** My Files at 1280 and 390 px in English (light and dark), 简体中文 (light), 繁體中文 (dark), and at 320 px in English and 繁體中文. Photos By Date at 1280 px in English and 390 px in 繁體中文 (dark); the map at 1280 px in 简体中文 (dark) and 390 px in English. Each time: choose tar.gz, start with Enter, *Preparing…*, amount, failure, second try, Esc. Chromium and WebKit; both measure the same.
**Not covered:** a real finger, Safari itself, 200 % text zoom, a screen reader, 800 and 1680 px, *Cancel* and a click outside while it works (only Esc). A start with the mouse only in Chromium.

| Id | Result |
|---|---|
| DR-23 | **Fixed.** One line; the amount takes the place of *Preparing…* and nothing moves. The dialog grows once: English 291 to 325 px at 1280 (buttons 17 px down), 312 to 346 on the phone (buttons stay); Chinese 293 to 330 and 315 to 351. The screen reader's line still says *Preparing…*. |
| DR-24 | **Fixed.** The focus goes to *Cancel* at the start and to *Download* after a failure; there Enter tries again. After the keyboard the ring is 3 px, 2 px off, whole, and 5 px clear of the button beside it. After a mouse press no ring shows, as it should. |
| DR-25 | **Fixed.** The format is locked while it works: the radio buttons fade, the words stay readable. tar.gz is still chosen after a failure. |
| Esc | Closes the dialog while it works. Selection, count and bar are the same before and after, to the pixel, in My Files, Photos and the map; nothing is saved, no toast, the focus is back on the button that opened it. |

After a failure the dialog grows once more, for the text of the error: 18 to 21 px at 1280, 21 to 37 on the phone. Accepted: the words need the room, and on the phone the buttons stay.

![](media/R-125/second/download-fixed.jpg) 1280 px, after the keyboard: preparing, receiving, failed.

## The *Download* dialog while it works and when it fails (2026-12-30, commit a6e2970)

Only the dialog was looked at, on a plain-http address (no save picker), with the archive slowed down and then broken off by a proxy.

**Covered:** My Files: choose, *Preparing…*, amount received, failed, second try, Esc while it works, finished. 1280 and 390 px in English (light and dark), 简体中文 (light), 繁體中文 (dark); 320 px in English and 繁體中文. Photos wall and map: working, failed, Cancel, at 1280 px in English and 390 px in 繁體中文 (dark). Chromium and WebKit; both measure the same.
**Not covered:** a real finger, Safari itself (WebKit clicks were sent as events), 200 % text zoom. Also not: 800 and 1680 px, a real full disk, a screen reader, *Shared with you* and public links (their dialog closes at once, by design).

| | Result |
|---|---|
| Size | English, 1280 px: 291 px high, then 325 (*Preparing…*), 359 (amount), 343 (failed). It grows from its middle, 17 px up and down each time (18 in Chinese). On the phone it grows upwards only, 34 px each time (37 in Chinese), and *Cancel* and *Download* stay where they are (774 to 824). Calm enough, no fault. |
| Long texts | Nothing is cut and nothing scrolls. The error takes two lines at 1280 px; at 390 and 320 px three in English, two in Chinese. |
| Error text | 5.3:1 light, 6.2:1 dark, measured over a plain page. |
| Rows | 44 px on touch, 41 with a mouse. |
| Behaviour | Esc closes it while it works and nothing was saved; the focus returns to the button that opened it. *Cancel* closes it after a failure. After a failure *Download* works again (tried); the format is kept (read from the code). |

### Polish

- **DR-23** *Preparing…* and "360 kB received" stand on two lines, 34 px apart, and *Preparing…* is no longer true once data arrives. The second line moves the desktop buttons a second time, 34 px in all, so *Cancel* leaves the pointer that was on its middle. **Fix:** one line; the amount takes the place of the visible *Preparing…*. The state is still announced once, the changing amount never. Not tried. **Spec written** (`app-spec.md` 6).
- **DR-24** Starting disables the focused *Download* button, and the focus falls to the page; after a failure it stays there. In Chromium the next Tab leaves the page, the one after reaches the format. In WebKit three Tabs did not reach the dialog again, but WebKit skips buttons by default, so that proves little. Esc works in both. **Fix:** on start focus *Cancel*, after a failure focus *Download*. Not tried.
- **DR-25** While it works the format can still be changed, without effect. **Fix:** `<fieldset disabled={busy}>`. Read from the code, not tried.

![](media/R-125/second/download-working-phone.jpg) 390 px: working and failed, English in Chromium, 繁體中文 in WebKit.

## Closing look (2026-12-29, commit 662f316)

**Covered:** a folder three levels deep with a long name; search closed, open, with a word, and Esc twice; 700, 750, 799, 800, 1100, 1280, 1680 px, three languages, Chromium and WebKit, 繁體中文 in dark.
**Not covered:** a real finger, Safari itself (WebKit clicks were sent as events), 200 % text zoom. 390 px: only measured with the search closed; there the search is not a field in the toolbar.

- **DR-22 fixed.** From 700 to 799 px name and glyph are hidden while the search is open; between the back button and the field is plain empty space. At 700 px the name's place is 134-155 px, the field 167-367 (with a word 215-415). After Esc twice the name is back at its old place (134-319). At 800 px the name shows, with an ellipsis (134-255, field from 267). Nothing overlaps or scrolls sideways. (English at 1280 px, field open: the name's box runs 6 px past the breadcrumb, but that is its own 8 px padding; the ellipsis is whole.)
- **Ruling:** just below 800 px the hidden name leaves about 120 px empty while one searches. Accepted: it looks calm, the back button stays, and one more breakpoint is not worth it.

![](media/R-125/second/drive-search-700-fixed.jpg) 700 px: closed, open, with a word.

## Last look (2026-12-29, commit 5e2f279)

**Covered:** a folder three levels deep, search closed, open, with a word, and Esc twice; 390, 700, 800, 900, 1100, 1180, 1280, 1680 px, Chromium and WebKit, the languages in turn, light.
**Not covered:** a real finger, Safari itself (WebKit clicks were sent as events), 200 % text zoom.

| Id | Result |
|---|---|
| DR-20 | **Fixed.** With search open the name always ends inside the breadcrumb, with an ellipsis: 96 px at 800, 82 at 900, 83 at 1100, 138 at 1180, 116 at 1280, whole at 1680. |
| DR-21 | **Fixed.** The first Esc empties the field, the second closes it, and every size returns. |

**Ruling, 700 px with search open: acceptable.** The name has 0 px with the field empty and 25 px ("K...") with a word typed. That lasts only while one searches; the back button stays, and closing the search gives the name its 141 px again. Search needs the room more at that moment.
- **DR-22** (polish) What is left there is half a folder glyph, cut by the search field, which looks like a mistake. From 700 to 799 px hide it together with the name while the search is open: `.bar:has(.search:focus-within, .search .x) .crumbs .cur { visibility: hidden; }`. Not tried in the app. (Fixed, see the closing look.)

## Second look (2026-12-29)

### The last faults, looked at again (commit 5a46219)

**Covered:** My Files, a folder one level and three levels deep, a long Chinese name; toolbar, folder menu, search open and with a word, list tick, selection, row menu. 390, 800, 900, 1100, 1180, 1280, 1680 px in Chromium and WebKit; light and dark, three languages. The tick was touched with a real touch event in Chromium at 390 px.
**Not covered:** a real finger, Safari itself, 200 % text zoom, renaming in a phone tile, uploads and the Undo toast in WebKit (functions, for the tester).

| Id | Result |
|---|---|
| DR-1 | **Fixed.** Room for the name at the third level: 192 px at 390 (was 60), 260 at 800, 246 at 900 (96), 222 at 1100 (0), 326 at 1180 (28), 170 at 1280 (96), 334 at 1680. It always ends inside the breadcrumb, with an ellipsis. The "..." menu opens under its button and lists the folders above: all three at 1100 and 1180, the two middle ones at 1280. |
| DR-18 | **Fixed.** The tick is a button "Select {name}", drawn 22 px, touch area 44 x 44; one tap selects one item and opens nothing; a tap on the name still opens. |
| DR-19 | **Fixed.** Rows stay at 145, 201, 257 px before, during and after selecting; the hint floats at 590-638, 12 px above the action bar at 650, and goes when a menu opens; the menu sits 6 px under its button, whole. |
| Polish | "..." and *Name* have 44 px touch areas, search field 44 px. |

Nothing beside the changed parts broke: no two controls of the toolbar overlap with the search closed, the bar is 56 px high (phone 57) with and without a selection, nothing scrolls sideways.

Polish then (fixed):
- **DR-20** 900 and 1100 px, third level, search open: the name keeps its 140 px and runs 14 and 38 px out of the breadcrumb, so its end is cut without an ellipsis. `.bar:has(.search:focus-within, .search .x) .crumbs .cur { min-width: 0 }` below 1280 px.
- **DR-21** Esc in the search field empties it, but the empty field stays open (200 px) until one clicks elsewhere. Esc in an empty field should close it.

![](media/R-125/second/drive-crumb-fixed.jpg)
![](media/R-125/second/drive-phone-fixed.jpg)

### As first written

Merged app of 2026-12-29 (not rebuilt), invented data. Three blocks remain: one is the rest of DR-1, two are older faults the first look missed.

**Covered:** grid, list, all menus (sort, Upload, folder, file, empty space), Share, New Folder, Rename, Move, folder colour, search, selection, a folder with many files, move to Trash and Undo, upload panel, offline strip, drop overlay, resize with a menu open. 390, 800, 1280 and 1680 px in Chromium and WebKit, light and dark, 简体中文 and 繁體中文 once per screen.
**Not covered:** a real finger on a touch screen, real mouse clicks in WebKit (screen locked, clicks were sent as events), Safari itself, 200 % text zoom, reduced transparency, a real drag of items.

### First findings

| Id | Result |
|---|---|
| DR-1 | **Not fully fixed, still blocks.** Good at 800, 1024 and 1680 px; not on the phone and not from 1100 to 1280 px. See below. |
| DR-2 to DR-9 | Fixed. Phone grid has 3 columns (tiles 116.7 px), strip 33 px, menus sit above or below their button and follow a resize, selecting does not move the rows from 700 px up, sheets stand at the bottom edge, Cmd/Ctrl+A selects all 22 items. |
| DR-10 | Fixed as asked (one row). My advice was wrong: the view toggle in that row takes the room of the folder name. Design corrected, see DR-1. |
| DR-11 to DR-17 | Fixed. Rename field 392 of 436 px at 1280 and 226 of 270 at 800; glyph in the clear button centred. |

### Blocks found then (all fixed, see above)

**DR-1 (rest) The name of the open folder is still cut or missing.** Both engines.

| Width | Room for the name | Seen |
|---|---|---|
| 390 | 60 px | "Lakes…", "Many…", even "Empty folder" (98 px) is cut |
| 900 | 96 px | "Kitchen a…" |
| 1100, third level | **0 px**: the breadcrumb ends at 420, the name starts at 472 | the open folder is not on the screen |
| 1180, third level | 28 of 96 px | "Kitc", cut through a letter |
| 1280, third level | 96 px, its parent 72 px | "Co… > Kitchen a…" |

- **Expected:** the current folder can always be read (`system.md` 19 Breadcrumb; HIG `toolbars.md`: "A title helps people confirm their location as they navigate your app").
- **Fix, phone (< 700):** move the grid/list toggle out of the bar into the search row: search field, 8 px, toggle 88 px; the row scrolls away with the list. Bar: back chevron, name, sort, `+`. Drop the folder glyph before the name. Tried in the running app: 192 px for the name.
- **Fix, 700 to 1279:** search is the 36 px icon button that opens the field over the toolbar (as built for 700 to 899, now up to 1279), and the breadcrumb is back chevron plus current folder. From 1100 px the existing "…" menu (50 px, lists all folders above) stays between them, so no jump to a higher folder is lost. Tried: 256 px for the name at 1100 and 336 at 1180 without the menu, so about 205 and 285 with it; at 900 px 96 becomes 235.
- **Fix, from 1280:** field and full path stay, but the parent folds into "…" as soon as it would get less than 80 px, and the name keeps `min-width: 140px` inside the visible part. Nothing may be cut by the end of `.crumbs`: check that `.cur` ends before `.crumbs` does.
- Spec corrected: `system.md` 19 (Toolbar, Breadcrumb), `app-spec.md` 3.
- ![](media/R-125/second/fault-drive-crumb.jpg)

**DR-18 Touch, list view: a tap on the round tick opens the item instead of selecting it.** New here, older than the fixes. 390 and 800 px, both engines.
- **Steps:** list view, nothing selected, tap the empty circle of a folder. **Actual:** the folder opens, 0 selected. In the grid the same circle selects.
- **Expected:** the tick is the visible way to select (`selection-spec.md` 5.7); the same gesture means the same everywhere (rules 6 and 8).
- **Cause:** the list tick is a plain `<span className="cb">` (`Collection.tsx`, about line 371) and the row handler opens on every tap while nothing is selected (about line 275). The grid tick is a button with its own handler (about line 325).
- **Fix:** make the list tick the same button: `onClick` toggles and calls `stopPropagation`, also on touch and with an empty selection; touch area 44 x 44 px, drawn circle unchanged; accessible name "Select {name}". Then check that a tap on icon or name still opens.

**DR-19 Phone: the first selection pushes the list down, and a menu opened then misses its button.** 390 px, both engines.
- **Steps:** select the first item. **Actual:** the line "Slide across items…" makes the bar 50 px taller, every row drops 50 px (first tile 123 to 173) and jumps back after about 4.5 s. The "…" menu opened meanwhile is placed for the old position: the row's button is elsewhere and *Move to Trash* is cut in half.
- **Expected:** nothing moves while selecting (layout rule 4; `selection-spec.md` R1, already right in Photos).
- **Fix:** remove `.bar:has(> .sel-hint) { flex-wrap: wrap }` and `.bar > .sel-hint { position: static; flex: 1 1 100% }` (`app.css:457-458`) and use the rule Photos has (`photos.css:131`) for both: `position: fixed`, 12 px above the action bar, centred. Close the hint when a menu opens.
- ![](media/R-125/second/fault-drive-phone-menu.jpg)

### Polish

- "…" is 32 x 32 px in the phone list, and 28 x 28 on a selected small tile. List: 44 x 44 px touch area, same drawing. Small tile: leave it out while selecting, the action bar has the same actions (DR-3).
- *Name* in the list header is 53 x 18 px: make the touch area 44 px high.
- Renaming in a phone grid tile leaves 105 px for the text: open the rename in the bottom sheet that New Folder uses.
- Search field on the phone is 34 px high: 36 px drawn, 44 px touch area.

**Not a layout matter, for the manager:** at 800 px three uploads at once into a folder that already holds the same names ended with "Upload failed" and "Cloud Home had a problem". In WebKit the *Undo* toast after Move to Trash was not found at 390, 800 and 1680 px but was at 1280 and always in Chromium; this may be the test's sent click. Worth a check by the tester.

**Pictures:** `second/drive-phone-list.jpg` (before: `drive-phone-list.jpg`), `second/drive-phone-grid.jpg` (`drive-phone-grid.jpg`), `second/drive-crumb-1280.jpg` (`drive-crumb.jpg`).

## First look (2026-12-29)

**Verdict then: changes needed** (9 blocks, 8 polish). Reviewed 2026-12-29, build of `agent/manager`, invented data.

**Covered:** My Files grid and list, three levels deep, empty folder, missing folder, search (results, none), sort menu, row menu (folder, file), area menu, Upload menu, New Folder, Rename, Move, Share (link, people, result, copied), Download, colour sheet, selection of one and three items, scrolled to the end, move to Trash, upload panel (running, finished, failed), drop overlay, offline strip, window made narrower with a menu open. 390, 800, 1280, 1680 px in Chromium and WebKit; dark (grid 简体中文, list English), 繁體中文 list. Positions compared before, while open and after.
**Not covered:** a real drag of items (only the overlay for files), minimised upload panel, reduced transparency, 200 % text zoom, real touch devices.

Both engines behave the same unless stated. Pictures: `media/R-125/`.

## Blocks

### DR-1 The breadcrumb hides the name of the folder you are in
- **Where:** 800 px every subfolder, 1280 px from level two; both engines. **Steps:** open *Files > Family documents and insurance papers > Contracts... > Kitchen appliances...*.
- **Expected:** the current folder is always readable and shortens with an ellipsis (`system.md` 19 Breadcrumb; `app-spec.md` 13.1 "the breadcrumb is the element that shortens (ellipsis), never the buttons").
- **Actual:** at 800 px `.crumbs` is 64 px wide (96-160) and shows only "Files >", also one level deep. At 1280 px an ancestor is cut in the middle of a letter with no ellipsis and the current name lies outside the box; at level two the current name is "Rec..." while the ancestor keeps its full width.
- **Cause:** `.crumb-part { flex: none }`: ancestors never shrink, `overflow: hidden` cuts what comes last, which is the current folder.
- **Fix:** current folder first: `.crumbs .cur { flex: 0 1 auto; min-width: min(100%, 140px) }`; ancestors `flex: 0 1 auto; min-width: 0` with ellipsis on the link. When the path still does not fit, fold the middle ancestors into one "..." button with a menu; below 1100 px show back chevron + current folder (the phone form). At 700-899 px give the breadcrumb room: search becomes a 36 px icon button that opens the field, *New Folder* shows its icon only.
- ![](media/R-125/drive-crumb.jpg)

### DR-2 Phone list: the "..." buttons fall into the next row and cannot be pressed
- **Where:** 390 px list, both engines, three languages. **Steps:** switch to list view.
- **Expected:** no Color column under 900 px, the colour name moves into the subtitle (`folder-colors-spec.md`, table "List row"); row 60 px with its own more button.
- **Actual:** the *Color* header and dots are shown, cut at the edge ("Gre", "Blu"). They take the third grid cell, so the more button wraps to a second line: Archive's row is 171-227, its button 221-253, on top of the next row, which receives the tap. The last row leaves a lone "..." below the list.
- **Cause:** `.col-color { display: flex }` (R-081 block) comes after the phone rule `.col-color { display: none }` in `app.css` and wins.
- **Fix:** move the phone and tablet rules behind the R-081 block, or hide the column with `@media (max-width: 899px) { .lhead .col-color, .lrow .col-color { display: none } }`.
- ![](media/R-125/drive-phone-list.jpg)

### DR-3 Phone grid shows one item per row
- **Where:** 390 px, both engines.
- **Expected:** tiles of at least 104 px, so three columns at 390 px (`system.md` 16).
- **Actual:** one column of 366 x 196 px tiles; three folders fill the screen, 17 items are 3,600 px high.
- **Cause:** `gridColumns(width, 168, 16, 24)` in `files/model.ts` is used at every width.
- **Fix:** under 700 px call it with `minTile 104, gap 8, padding 12` (two columns under 380 px), thumbnail 4:3, name 13 px. On these small tiles drop the "..." button (long press and the tick remain); tick 22 px at 10 px, as in the mockup.
- ![](media/R-125/drive-phone-grid.jpg) (left: built, right: mockup)

### DR-4 The offline and "Reconnecting" strip is 84 px high
- **Where:** every screen, all widths, both engines. **Steps:** go offline.
- **Expected:** a thin strip, one line, about 33 px (`.strip` padding 7 px).
- **Actual:** 84 px (72 on phone); the whole page jumps down by that much.
- **Cause:** two components share the class `.strip`: the shell strip and the thumbnail strip of the preview (`.strip { height: 84px; overflow-x: auto }`).
- **Fix:** rename the thumbnail strip (`.pv-strip`) including its use in the `:has(.strip)` rules and in `SmartAlbumDialog`.
- ![](media/R-125/drive-strip.jpg)

### DR-5 A menu near the bottom opens under the pointer, on "Move to Trash"
- **Where:** row menu of the lower rows and tiles, 800-1680 px, both engines. **Steps:** press "..." on a row in the lower half.
- **Expected:** the menu sits next to its button (rule 4 of the layout review).
- **Actual:** the menu is pushed up until it fits and then covers its own button and row. The pointer rests on a command without having moved: *Rename* in one case, *Move to Trash* (red) in another. A double click runs it.
- **Cause:** `Menu.tsx` only clamps `y`. **Fix:** the anchor becomes the rectangle of the button. Open below; if there is no room, open above (`bottom = top of button - 6`); if neither fits, beside it. Only then clamp. Never overlap the button. For right click keep the pointer position, but flip upwards instead of sliding.
- ![](media/R-125/drive-menu-pointer.jpg)

### DR-6 Menus stay behind when the window changes
- **Where:** all menus, both engines. **Steps:** 1280 px, open *Sort by*, make the window 800 px.
- **Actual:** the menu stays at 780-1000, 200 of its 220 px outside the window. **Expected:** fully inside the window, at its button.
- **Fix:** in `Menu.tsx`, place again on `resize` from the current rectangle of the button, or close.
- ![](media/R-125/drive-resize.jpg)

### DR-7 Selecting one item moves the whole page at 800 px
- **Where:** 800 px, English, both engines. **Steps:** click an item, or press its "...".
- **Expected:** the selection bar replaces the toolbar contents (`system.md` 19); nothing behind moves.
- **Actual:** the bar wraps, *Deselect* falls to a second line, the bar grows from 56 to 89 px and every row moves down 33 px, also when a menu opens.
- **Fix:** at 700-1099 px the bar never wraps (`flex-wrap: nowrap`): actions become icon buttons with a tooltip and `aria-label`, count and *Deselect* keep their text.
- ![](media/R-125/drive-selbar-800.jpg)

### DR-8 On the phone, dialogs float in the middle instead of rising from the bottom
- **Where:** Move, Share, Download, and every other `Dialog` without the `sheet` prop, 390 px.
- **Expected:** "bottom sheet with grabber on phone" for all but alerts (`system.md` 19 Dialog; `app-spec.md` 13.2; `shared-folder-spec.md` 2).
- **Actual:** cards 354 px wide, centred, small buttons at the bottom right; only *Folder Color* is a sheet, so two styles alternate.
- **Fix:** in `Dialog.tsx` make it the default under 700 px for everything that is not `alert`; `.dialog-form` and `.row-end` get the sheet padding, buttons share the full width (50 px high). Remove the `sheet` prop.
- ![](media/R-125/drive-phone-dialog.jpg)

### DR-9 Cmd/Ctrl+A paints the whole window blue
- **Where:** 390-1680 px, both engines. **Steps:** click empty space in a folder, press Cmd/Ctrl+A.
- **Expected:** all items of the folder are selected (`selection-spec.md` 7).
- **Actual:** no item is selected; the browser marks the text of sidebar, toolbar and buttons.
- **Fix:** handle the shortcut at page level when no field is focused (like `N` in `FilesPage`), and set `user-select: none` on `.side`, `.bar`, `.tabs`.
- ![](media/R-125/drive-cmda.jpg)

## Polish

| Id | Finding | Expected, actual | Fix |
|---|---|---|---|
| DR-10 | Phone toolbar has three rows, 135 px | Mockup: one 52 px row (title, view toggle, `+`), search as a row at the top of the list. Built: title, then four controls on the left with an empty right half, then search | Title, view toggle, sort and Upload in one row; search scrolls with the list |
| DR-11 | Tablet list shortens names at 118 px ("Family docum...") | `folder-colors-spec.md`: no Color column under 900 px. Built: Color 96 + date 170 + size 100 | Hide Color below 900 px (same rule as DR-2): the name gains 108 px |
| DR-12 | *Administration* does not fit the 76 px rail | Label 75 px in a 60 px item, touches both edges (0-75). The mockup has the same fault: **design corrected**, `system.md` 26 now asks for the short label *Admin* in the rail | New key `nav.admin_short` in the rail and `aria-label` with the full name |
| DR-13 | The rail has no line before the System group | `system.md` 26: "becomes a 1 px `--line` rule in the 76 px rail". Built: `.navgroup { display: none }` | Font size 0, height 1 px, 40 px wide, margin 6 px 0 |
| DR-14 | Rename field ignores its column | List 1280 px: field 186 px (208 WebKit) in a 436 px cell, so a long name shows only its end | `.rename { flex: 1 }` inside `.lrow .nm`. ![](media/R-125/drive-small.jpg) |
| DR-15 | The clear "x" in the search field sits in the corner of its circle | Circle 22 px at 967, glyph 12 px at 977 (should be 972): `.search .ic { left: 10px; top: 9px }` also hits the x | `.search > .ic` |
| DR-16 | Phone selection bar: five actions in an uneven 3 + 2, 84 px high | One row, as in Photos (icon above an 11 px label) | Reuse the Photos layout of `.selbar .acts`. On the phone "..." should not also show this bar behind the menu. ![](media/R-125/drive-phone-sel.jpg) |
| DR-17 | Small finish: no hairlines between list rows; ticks in dark mode are solid white discs on every tile; the arrow of the *Link expires* field touches the border (Chromium) | Hairlines: `selection-spec.md` 3.2. The rule `.lrow + .lrow` never matches, rows are wrapped in `.vrow` | `.vrow + .vrow > .lrow::before`; dark `.tick` like `.more` (`rgba(44,44,46,.9)`, light ring); `select.input { appearance: none }` with an own chevron 14 px from the edge. ![](media/R-125/drive-dark-ticks.jpg) ![](media/R-125/drive-select.jpg) |

Known and not repeated here: the Upload menu (R-125 (b)), measured at 1062-1282 of 1280 px in Chromium and 1288-1508 in WebKit, also outside at 800 px (636-856) and 1680 px (WebKit 1688-1908).

For the manager (function, not layout): several uploads into one folder at the same moment, with equal names, sometimes ended in "Cloud Home had a problem". Worth a test by the tester.
