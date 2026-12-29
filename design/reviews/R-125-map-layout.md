# R-125 layout review: Photos map (R-099, R-105)

**Verdict: pass** (merged build, commit a6e2970, and the *Download* dialog, commit 08c8d2a, both 2026-12-30; 0 blocks, 0 polish).

## The merged build (2026-12-30, commit a6e2970)

**Covered:** split view with a mouse and a remembered width of 320 px, at its narrowest: 1280 px in English and 简体中文, 800 px in 繁體中文 (dark); plain, one photo, all selected. The phone sheet between its three snaps, frame by frame, with and without reduced motion. The *Download* dialog (`R-125-drive-layout.md`; its polish DR-23 to DR-25 is fixed in commit 08c8d2a, and Esc in it leaves the selection as it was). Chromium and WebKit.
**Not covered:** a real finger, Safari itself (WebKit clicks were sent as events), 200 % text zoom. Also not: 1680 px, real map pictures.

| Id | Result |
|---|---|
| MP-14 | **Holds.** Map and photos are hidden 0 to 17 ms after the sheet rests (341 to 371 ms after the key). Going back to half the map is there at once. With reduced motion both happen in the same frame. |
| MP-16 | **Holds.** A remembered 320 opens at 400 px and stays there at the divider's end. "1 selected" is on one line, 16 px clear of *Select All* (简体中文 46, 繁體中文 16). |
| MP-17 | **Holds.** The photos start at the same height plain, with one and with all selected: 108 px at 1280, 113 at 800. |
| *Download* rows | 44 px on touch, 41 with a mouse, text in the middle: the polish below is done. |

## Sixth round (2026-12-29, commit d7e23d2)

**Covered:** the split view with a remembered width of 320 px, narrowest, 420 px and dragged; plain, one photo, all selected. Mouse at 1280 px in three languages, 1180 and 800 px in English; touch at 1180 px in English and 繁體中文. The phone sheet between all three snaps, frame by frame and stopped halfway, with and without reduced motion. The *Download* dialog at 390 px on touch in three languages and at 1280 px with a mouse. Chromium and WebKit, 繁體中文 in dark.
**Not covered:** a real finger, Safari itself (WebKit clicks were sent as events), 200 % text zoom, real map pictures, 1680 px.

| Id | Result |
|---|---|
| MP-16 | **Fixed.** A remembered 320 opens at 400 px, and nothing makes the pane narrower. With a mouse the count is always clear of what follows: "1 selected" on one line with 24 px of air (简体中文 54, 繁體中文 24). With all selected, English and 繁體中文 take two lines at 400 px, at least 9 px clear. |
| MP-17 | **Fixed.** The photos start 52 px under the pane's top edge with a mouse, 53 on touch, whether nothing, one or all are selected, in every language and width measured. |
| MP-15 | **Fixed.** The divider says 400 at its end, and the pane follows a drag from the first 10 px (410). At 800 px only 4 px of travel are left (400 to 404); that is all the room there is. |
| MP-14 | **Fixed.** Map and photos stay until the sheet rests and are hidden 0 to 17 ms after it (sheet at rest after 344 to 367 ms). With reduced motion sheet and hiding come together, in the next frame. |
| *Download* rows | **Fixed.** 44 px on touch, 41 with a mouse. |

By eye: the header reads calmly at 400 px in all three languages, and the sheet now glides over a map that stays.

![](media/R-125/second/map-count-fixed.jpg) 400 px. Above with a mouse, below on touch: one and all selected, English, then 繁體中文.

### Polish

- *Download* rows on touch: the text sits 1.5 px above the middle (10 px above it, 13 below). `padding-block: 12px` on touch in place of the minimum height centres it (45 px). Hardly visible; not tried, not worth a build of its own.

## Look at v0.6.0-rc.2 (2026-12-29, commit 61055d5): what was found

Verdict then: changes needed (1 block, MP-16, and 3 polish; all fixed, see above). Everything that changed in this build is right. The block is older: it is in the split view with a mouse, and my earlier looks missed it because they never selected a photo with the grid pane at its narrowest.

**Covered:** the phone map with the sheet collapsed, *Select All* and *Show All Photos*, 390 x 844, 390 x 667, 360 x 740 px (the last one in Chromium only); the sheet's motion, frame by frame and stopped halfway, normal and with reduced motion, dragged with touch events; the split view with touch at 1180, 1024, 1366 and 800 px and with a mouse at 1180 and 1280 px, grid pane default, narrowest and widest, one photo and all selected, a photo outside the area, the place card. Three languages, light and dark, Chromium and WebKit. The rows of the *Download* dialog.
**Not covered:** a real finger, Safari itself (most WebKit clicks were sent as events), 200 % text zoom, real map pictures (a stand-in for Google's program), 1680 px, a tablet turned while photos are selected.

### Block

#### MP-16 Split view with a mouse: the count lies on top of *Select All*
- **Where:** 1180 and 1280 px, both engines, grid pane narrower than about 365 px (it can go down to 320). **Steps:** drag the divider to the right, or focus it and press End; select a photo.
- **Expected:** the count is always readable (rule 8). **Actual:** in English "1 selected" gets 6 px of room and its text runs 42 px into *Select All*. In 繁體中文 the count breaks into four lines, and the header grows from 52 to 93 px, so the photos drop by 41.
- **The spec was wrong:** it allowed 320 px, and five actions, *Select All* and a count do not fit there.
- **Fix:** `GRID_MIN = 400` in `splitWidth.ts`, for mouse and touch; then `min-width: 400px` in `split.css` can go. It fits the narrowest split view, too (720 px: map 320, grid 400). Tried in the running app with `min-width: 400px`, both engines, three languages: "1 selected" on one line with 24 px of air, "33 selected" 15, no overlap. **Spec changed** (13.1).
- Browser test: mouse, divider to its end, one photo selected: the count's text ends before *Select All* begins.
- ![](media/R-125/second/fault-map-count.jpg) Above as built (320 px), below with the fix.

### What was asked

| | Result |
|---|---|
| MP-13 | **Fixed.** After *Show All Photos* no pin lies under the chip, in any of the five cases: the lowest pin's middle is 209 to 261 px above the map's edge (192 asked), chip 520-564 of 676. Selecting itself moves no pin. Until *Show All Photos* is pressed a pin may lie under the chip, as ruled. |
| Sheet motion | **Right.** 0.35 s with `--ease-io`: it starts and lands softly, at most 45 px between two frames, at rest after 345 to 364 ms. The bottom edge stays at 788, map buttons and chip travel with the sheet. It follows a drag exactly and glides on from where it is let go. With reduced motion it is there in the next frame. See MP-14 for what the motion now shows. |
| Split view on touch | **Right.** No button under 44 px (map buttons, chip, header, card). The header is 53 px, selecting or not, so no photo moves. Five icons of 44 px side by side without a gap read well, because each glyph has 13 px of air around it. "1 selected" on two lines at 400 px is fine: 42 px in 52, calm, nothing cut; from 420 px on it is one line. |
| With a mouse | Unchanged: 28, 32 and 36 px buttons, 52 px header. |
| Choice rows | 12 px, the same in both engines; they match the cards and fields beside them. |

![](media/R-125/second/map-split-touch.jpg) Touch, 400 px: plain, one selected, 繁體中文.

### Polish

- **MP-14** Phone: the content goes before the sheet moves. From half to full the map turns blank at once, and an empty area stands above the rising sheet; from half to collapsed the photos vanish and an empty sheet slides down. Nobody saw it while the sheet jumped. **Fix:** `.sp.narrow .sp-map, .sp-sheet-body { transition: visibility var(--d2) }`, and `none` with reduced motion: both then stay until the sheet rests and are hidden afterwards, as now. Tried, both engines.
  - ![](media/R-125/second/map-sheet-motion.jpg) Halfway: to full as built and with the fix, to collapsed as built and with the fix.
- **MP-15** Touch, grid pane at its narrowest: it shows 400 px but the app remembers 320, so the first 80 px of a drag on the divider do nothing, and the divider says 320 to a screen reader. Gone with the fix of MP-16.
- **MP-17** With a mouse the header shrinks from 52 to 45 px on the first selection and the photos rise by 7. `.sp.wide .sp-sel .sp-hd { min-height: 52px }`, as on touch. Tried together with MP-16: 52 and 53 px.
- Seen besides: the rows of the *Download* dialog are 41 px high on the phone; 44 px on touch.

## Closing look (2026-12-29, commit 662f316)

**Covered:** the phone map on opening, after zooming out and *Show All Photos*, with the sheet at half and collapsed, and with *Select All*; 390 x 844 and 390 x 667 px, then 1280 px; three sets of invented places, two of them spread so far from north to south that they fill the height; Chromium and WebKit, three languages for one set, 繁體中文 in dark. A stand-in for Google's program.
**Not covered:** a real finger, Safari itself (WebKit clicks were sent as events), 200 % text zoom, real map pictures, the full sheet, 800 and 1680 px (only the phone's padding changed).

- **MP-12 fixed.** With nothing selected, no pin lies under the chip on opening or after *Show All Photos*, in any set, language or engine. Tightest case at 844 px: lowest pin ends at 348, chip 363-407. With 64 px at the bottom that pin would have reached about 372. No pin lies under the map buttons or outside the map.

![](media/R-125/second/map-chip.jpg) Left: opened. Right: MP-13.

### Polish

- **MP-13** Phone, sheet collapsed, photos selected, both engines: the chip moves up above the action bar (520-564) and can cover a pin (535-579), also after *Show All Photos*, because the 112 px do not count the action bar. Rare: it needs a pin low at the start side. **Fix:** in that state give `setBottomChip` 192 px instead of 112 (action bar 64 + gaps 16 more), and fit again only on *Show All Photos*, so that selecting never moves the map. Not tried: this needs a new build. Written into `photos-map-spec.md` 13.7.

## Last look (2026-12-29, commit 5e2f279)

**Covered:** the phone sheet collapsed, with *Select All*, and opened to half, in English and 简体中文; 800 and 1280 px with *Select All*; Chromium and WebKit, light.
**Not covered:** a real finger, Safari itself (WebKit clicks were sent as events), 200 % text zoom. A pin under the chip did not occur in the test data; the ruling rests on the engineer's report and the code.

- **MP-11 fixed.** Collapsed: no hint, chip at 456-500, action bar at 538-602, nothing overlaps. At half height the hint stands at 596-644, above the action bar at 650.

**Ruling, the chip "n photos have no location" over a pin: not a block.** A control that floats over a movable map may cover a pin after one has moved the map; moving it again frees the pin. But the map should not *open* like that, or after *Show All Photos*:
- **MP-12** (polish) `controller.ts` fits the pins with 64 px on all four sides. The chip reaches 76 px up from the bottom edge, and a pin is 56 px high, so a pin can land under it. While the chip shows, use 112 px at the bottom (76 + half a pin + 8). Written into `photos-map-spec.md` 13.7. Not tried in the app. (Fixed, see the closing look.)

## Second look (2026-12-29)

Merged app of 2026-12-29 (not rebuilt), 102 invented photos, a stand-in for Google's program. No block remains.

**Covered:** split view and phone sheet (collapsed, half, full), one and more photos selected, place card, an area without photos, offline, map not available, double-click into the viewer. 390, 800, 1280 and 1680 px in Chromium and WebKit, light and dark, 简体中文 and 繁體中文 once per screen.
**Not covered:** a real finger on a touch screen, real mouse clicks in WebKit (screen locked, clicks were sent as events), Safari itself, 200 % text zoom, reduced transparency, real map pictures of Google or AMap, dragging the sheet with a finger, pins in a very dense place (covered by the engineers' own test only).

| Id | Result |
|---|---|
| MP-1 | Fixed: selecting moves nothing on the phone. Sheet stays at 408-724, header 61 px, the actions float at 650-714. |
| MP-2 | Fixed: place card 120 px, name on one line. |
| MP-3 | Fixed: no pin covers another in the test data. |
| MP-4 | Fixed with 79 px instead of 92, see the rulings. |
| MP-5, MP-6 | Fixed: chip 44 px; *Show All Photos* 138.5 x 44 px inside the half sheet. |
| MP-7, MP-8 | Fixed: one offline strip. |

**The phone's collapsed sheet, looked at again (commit 5a46219): right as built.** Sheet 612-724; grabber and header together are one drag area of 79 px over the full width (612-691), almost twice the 44 px minimum. A touch drag that starts in the middle of the header, or on the count, opens the sheet (612 to 408) and closes it again; the arrow keys on the grabber do the same. While selecting, the action bar floats at 538-602, 10 px above the sheet, the map buttons move up, the count stays in the header. Checked in Chromium and WebKit (dragging in Chromium only), light and dark, English and 简体中文.
- **MP-11** (polish, fixed since) *Select All* with the sheet collapsed: the hint "Slide across photos to select more" covers the end of "38 photos have no location", and there is no photo in view to slide across. Show the hint only at half or full sheet.

**Rulings** (written into `photos-map-spec.md` 13.5 and 13.7)
1. Phone, collapsed sheet while selecting: the action bar floats above the sheet and the map buttons move up. Accepted: sheet 612-724, bar 538-602, map buttons 376-516, nothing overlaps, and the count stays visible.
2. Drag area 79 px high instead of 92. Accepted: that is the real height of grabber and header, over the full width; well above 44 px.
3. From 700 px up the actions stay as icons in the header. Accepted, with the short label of MP-9.

### Polish

- **MP-9** 800 to 1280 px: the first selection makes the header grow from 52 to 79 px and the photos drop 27 px, because *Select All in This Area* takes a second line. Use the short *Select All* in the row while selecting (it fits in 404 px); a second line only for "{n} outside this area".
- **MP-10** Phone: the card "The map can't be shown" is cut at top and bottom by the segments and the sheet. 40 px picture and 16 px gaps while the sheet is half open.

**Pictures:** `second/map-phone-select.jpg` (before: `mp-select.jpg`).

## First look (2026-12-29)

**Verdict then: changes needed** (2 blocks, 6 polish). On tablet and desktop the split view is one of the best screens of the app and matches the mockup. On the phone the sheet is too small for what it carries: selecting and opening a place both push the photos out of it. Reviewed 2026-12-29, build of `agent/manager`, 102 invented photos, 65 with a place.

**Covered:** first turn-on, map with pins, place card on a pin and on an empty point, address found and not found, right-click menu, one and two photos selected, *More*, divider dragged, sheet full and collapsed, an area without photos, offline, map key refused, window resized with the card open. 390, 800, 1280, 1680 px in Chromium and WebKit (selection, states and sheet positions in Chromium at 390, 800, 1280); light and dark, three languages.
**Not covered:** the real map picture: a small stand-in for Google's program was used, without a key and without network, so tiles, Google's own marks, panning, dark tiles and how pins move after a resize were not judged; AMap; the loading state; dragging the sheet with a real finger; real mouse clicks in WebKit (screen locked).

**Measured (expected = actual):** grid pane 420 px, map 611 px at 1280; divider 1 px, drag stops at 60 %; header 52 px; zoom group 36 px buttons, 14 px from the corner, phone 44 px above the sheet; pins 56 px; sheet collapsed 112 px, half, full; card fits the pane; menus inside the window; opening card or menu moves neither map nor toolbar; Esc closes the card.

## Blocks

### MP-1 Phone: selecting a photo pushes the photos away from the finger
- **Where:** sheet half open, 390 px, all languages. **Steps:** press and hold a photo, or *Select* and tap one.
- **Expected:** the photo stays where it was touched, sliding on selects its neighbours (rule 8); at most two rows of controls (`photos-map-spec.md` 13.5). **Actual:** the header grows from 61 to 203 px (hint, count, four actions, *Select All in This Area*). The held photo jumps from 557 to 707, and the finger now rests on the row with the Trash button. 110 px remain for photos: one day title and half a row. ![](media/R-125/mp-select.jpg)
- **Fix:** keep the header at 61 px while selecting: close, count and *Select All* in the place of the normal header. Put the actions (and the hint above them) in the floating bar over the tab bar that Photos, Drive and Trash use on the phone; the sheet then does not move at all. **Spec changed** (13.5, 13.7): the collapsed sheet no longer grows to 204 px.

### MP-2 Phone: the place card squeezes the name into a column of 101 px
- **Where:** half and collapsed sheet, 390 px. **Steps:** tap a pin.
- **Expected:** one compact row of about 108 px with a readable name (13.6). **Actual:** *Directions*, *Zoom In* and close take 249 px of the width, so "Paris 04 Hôtel-de-Ville" and its address break into three lines each: 144 px high, 232 px when no address was found, and then no photo of the place is visible. ![](media/R-125/mp-card.jpg)
- **Fix:** name and address in one line each with an ellipsis across the width beside the close button, the two actions in a second line: 16 + 22 + 18 + 8 + 44 + 12 = 120 px in every case. *Try Again* takes the place of the address. The whole name stays readable: in the full sheet it wraps, and it is the card's accessible name. **Spec changed** (13.6): two lines, 120 px.

## Polish

| Id | Finding | Expected, actual | Fix |
|---|---|---|---|
| MP-3 | Pins of neighbouring places cover each other: 12 photos under 10, the number reads "1", and the middle of the pin cannot be pressed (390 to 1280 px) | Every pin can be read and pressed ![](media/R-125/mp-pins.jpg) | After grouping by cells, merge two groups whose pins (56 px + badge) overlap; repeat until none do. Rule added to section 3 |
| MP-4 | Phone: 66 px of empty sheet between grabber and "65 photos in this area" | The handle is 92 px high to touch, not to look at | Header text 40 px from the top edge; the grabber's touch area overlaps the header |
| MP-5 | Phone: chip "37 photos have no location" is 36 px high; *Try Again* 26-58 x 24 px (800 px, touch tablets too) | 44 px touch area | `min-height: 44px` under `pointer: coarse` |
| MP-6 | *Show All Photos* in an empty area is plain black text; on the phone it lies below the edge of the half sheet | A button one can see; the way out visible without scrolling | Tinted button (`.btn` inside `.state`); smaller tile (56 px) and 16 px gaps in the sheet |
| MP-7 | Offline says so twice, 84 px plus 34 to 68 px | One strip | Map sentence only, in the common strip (DR-4) |
| MP-8 | Two photos selected, *More*, Esc: selection gone, menu left alone in the top left corner of the window | Esc closes the menu | Same cause as PH-4 |

Known and valid here as well: PH-15 (menu rows 36 px on the phone), DR-12.

**What is good:** pin and photos light each other up at a glance; the first turn-on says in one sentence who sees what; when the key is refused the photos stay usable next to the message.

**Spec corrected besides:** the table in 13.5 still said that a click opens the photo; since the owner's rule of 2026-12-11 a click selects and a double-click opens, as built.
