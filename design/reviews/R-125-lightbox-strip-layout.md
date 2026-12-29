# R-125 layout review: strip in the Photos viewer (R-124)

**Verdict: pass** (second look, 2026-12-29).

## Second look (2026-12-29)

**Confirmed on the build of commit 5a46219.** One look per width at 390, 800, 900, 1100, 1180, 1280 and 1680 px, Chromium and WebKit, light and dark: open a photo, next photo, Info open. Strip 84 px with 56 px pictures (phone 64 and 48); every picture in view loaded; the open photo is 0 px off the middle, except near the first photo, where the strip rests against its start as specified; with Info open the strip ends at the panel and centres again. Trash and Undo were not repeated.


Merged app of 2026-12-29 (not rebuilt), 110 invented photos. All ten findings are fixed.

**Covered:** open from the timeline and from albums, arrows, Info panel, place card, Trash three times in a row with Undo, last photo removed, 844 x 390. 390, 800, 1280 and 1680 px in Chromium and WebKit, light and dark, 简体中文 and 繁體中文 once per screen.
**Not covered:** a real finger on a touch screen, real mouse clicks in WebKit (screen locked, clicks were sent as events), Safari itself, 200 % text zoom, reduced transparency, momentum and swipe on the strip, 20,000 photos.

| Id | Result |
|---|---|
| LS-1 | Fixed: after Undo the keyboard stays in the viewer; arrows and Esc work in both engines. |
| LS-2 | Fixed: no arrows over the photo on the phone. |
| LS-3, LS-4 | Fixed: no shadow, close button at the right edge (338-382). |
| LS-5 | Fixed: with Info open the photo is 384 px in a stage of 416 at 800, 688 px at 1280. |
| LS-6, LS-7 | Fixed: link colour `#64b5ff` on dark. |
| LS-8 | Fixed: the open photo stays in the middle (0 px off after three rounds of Trash and Undo). |
| LS-9, LS-10 | Fixed: after the last photo the viewer closes and no selection is left; place card buttons 44 x 44. |

**Pictures:** `second/photos-viewer-strip.jpg` (before: `ls-info-800.jpg`), `second/photos-viewer-phone.jpg` (`photos-lb-phone.jpg`).

## First look (2026-12-29)

**Verdict then: changes needed** (2 blocks, 8 polish). The strip itself is right: every size of `photos-spec.md` 8.1 is met to the pixel in both engines. The two blocks lie beside it. Reviewed 2026-12-29, build of `agent/manager`, 110 invented photos.

**Covered:** opened from the timeline, By Place, a place page, an album (14 and 3 photos), Favorites (4); first, middle and last photo; Info panel and place card open; click, arrow keys, scrolling away and back, hover, ring, focus ring; Trash four times in a row, Undo, one photo left, none left; resize from 1280 to 390 to 844 x 390 with the viewer open. 390 x 780, 844 x 390, 800, 1280, 1680 px in Chromium and WebKit; light and dark, English and 繁體中文.
**Not covered:** a finger on a real screen (momentum, swipe on the strip), 20,000 photos, HEIC square, offline slots, strip opened from the map grid. WebKit's mouse is unreliable on this machine, so there clicks were sent as events and keys. WebKit pictures lack the blur behind the layer; look at it once in Safari. PH-2 and PH-3 are being fixed and not repeated.

**Measured (expected = actual):** strip 84 / 64 / 56 px, picture 56 / 48 / 44, gap 8, photo box 72 above and 96 below (phone 72 and 160, short 56 and 64), open photo in the middle to 0 px, ends 16 px, fade only on the side that has more, short rows centred, strip ends at the info panel and centres again, 71 slots at most in the page. Order equals the grid in every view tried. Scrolling never changed the photo.

## Blocks

### LS-1 After Undo the keyboard is dead
- **Where:** all widths, both engines, every view. **Steps:** Move to Trash, *Undo* in the toast, then right arrow or Esc.
- **Expected:** the viewer goes on working; Esc closes the top layer (rule 3). **Actual:** nothing happens: neither the arrows, `i`, Delete nor Esc. The focus is on `body` until the person clicks into the viewer.
- **Cause:** the toast is outside the viewer, whose keys listen only inside `.lb`; pressing *Undo* removes the focused button. The effect that rescues the focus (`Lightbox.tsx`) runs only on a change of `info`, `card` or photo, and Undo keeps the photo. **Fix:** while the viewer is the top layer, when a focused toast button goes away, give the focus back to where it was before the toast, else to `.lb`. Do it in the toast component, so that every dialog and preview gets it.

### LS-2 Phone: a stray "previous" arrow lies on the photo
- **Where:** 390 px, both engines, every photo except the first. **Steps:** touch the photo once.
- **Expected:** no arrows on the phone (`photos-spec.md` 8). **Actual:** a 48 px round button at 16-64 x 354-402, only on the left side; it stays. It is also a Tab stop.
- **Cause:** `.prev { display: grid }` (`collections.css:187`, the preview of the smart album form) beats `.lb-arrow { display: none }` on `.lb-arrow.prev`. **Fix:** rename the smart album class to `.srow-prev`. Same family as DR-4, PH-1, PH-5: general class names in a page's own style sheet. Please search all style sheets for bare one-word classes once.
- ![](media/R-125/ls-arrow.jpg)

## Polish

| Id | Finding | Expected, actual | Fix |
|---|---|---|---|
| LS-3 | Phone: the right side of a wide photo is darkened | The photo is shown as it is. The next photo waits right beside it and its shadow (`0 10px 60px rgba(0,0,0,.5)`) falls 60 px into the open one; visible in the picture above | Remove `box-shadow` from `.lb-box`: on black it does nothing else |
| LS-4 | Phone: *Close* of the info sheet is on the left and touches *Date taken* | Right, like every sheet. Button 20-64 x 310-354, label from 347 | `.ibtn { display: inline-grid }` is loaded later than `.lb-x { display: flex }`, so `margin-left: auto` does nothing: write `.lb-info .lb-x` ![](media/R-125/ls-info-phone.jpg) |
| LS-5 | Tablet with Info open: the photo shrinks from 576 to 256 px, in a stage of 416 | The photo is the content. The design was wrong: 80 px on each side is too much here | Corrected in `photos-spec.md` 8: side margin 16 px while the stage is narrower than 600 px, the arrows lie over the photo ![](media/R-125/ls-info-800.jpg) |
| LS-6 | Info panel: the next photo shines through its right half | A quiet panel | `.lb-stage { overflow: clip }` |
| LS-7 | Info panel in light appearance: *Apple Maps* is `#0066cc` on about `#1f2a37`, 2.6:1; in the place card beside it the same button is right | 4.5:1 | Solved by the tokens of PH-3 (`--accent: #64b5ff` belongs in that list); check it after that fix |
| LS-8 | The strip rests 1 to 7 px off the middle after a photo of a new day is trashed (Chromium) | "The next photo stands in its place" | Centre once more without a glide when the photo changed because one left |
| LS-9 | Album emptied from the viewer: the page shows "0 photos" and still "1 selected" with all actions | A photo that left the view leaves the selection | Drop ids that are no longer in the view from the selection |
| LS-10 | Phone in landscape (844 x 390): the close button of the place card is 32 px | 44 px on touch (`photos-map-spec.md` 12.2) | Size it with `pointer: coarse`, not with the width |

Safari with its default setting (Tab skips buttons) leaves the viewer from the strip on the phone width and from the info panel: handle Tab always, move the focus by hand and never let the browser choose. Same code as the trap in `Lightbox.tsx`; low priority.
