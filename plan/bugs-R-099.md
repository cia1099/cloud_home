# R-099 findings from the e2e run (tester)

Tests: `e2e/ui/r099.test.ts` (fake Google and AMap SDKs, no network). The place card tests are listed below; BUG-1..3 are red on purpose.

## F-1 (P3, UI) Lightbox ignores an arrow key pressed during the slide animation
Steps: Photos > By Place (or any view), open a photo, press ArrowRight, and press ArrowRight again within about 0.5 s.
Expected: the second press moves to the next photo. Actual: it is dropped; the URL keeps the first photo (`?p=...`).
Seen between Beijing and the first No Location photo in By Place. The test waits 600 ms between presses. Likely not specific to R-099; not checked in By Date.

## F-2 (P3, data) Nearby points get different city sections
Two points about 50 m apart in central Paris resolve to "Paris" and "Paris 04 Hôtel-de-Ville" from the offline place data, so one neighbourhood becomes two city sections under France (48.8561,2.3515 vs 48.8566,2.3522).
Not a code error; the offline gazetteer is fine-grained. Owner may want nearby arrondissement-like names merged. The test uses points that resolve to one name.

## B-012 still open
`e2e/ui/photos.test.ts` "Escape clears the selection after the day tick was clicked (B-012)" fails (known, failing on purpose).


Tests: `e2e/ui/r099.test.ts` (run `cd e2e/ui && bun test r099.test.ts --timeout 120000`; needs `cargo build` and `bun run build` in `ui/` first, `scripts/e2e_ui.sh` does both). Each bug has a red test that goes green when it is fixed.

## BUG-1 (medium, keyboard/a11y): focus falls to the page when Esc leaves the lightbox card's photo grid and then closes the card

Test: "lightbox place block opens the card; Esc closes its photo grid first, then the card" (last assertion).

Steps: Photos (By Date) with at least 13 photos within 100 m, open one, press `i`, activate the place name (Place block), click "See All", press Esc (grid closes, card stays), press Esc (card closes).
Expected: focus is inside the lightbox (`div.lb[role=dialog]`).
Actual: `document.activeElement` is `BODY`. The lightbox's `onKeyDown` is on the dialog element, so every key after this goes nowhere until the person clicks.

## BUG-2 (medium, keyboard/a11y): Esc stops working in the lightbox after the info panel closes with focus inside it

Test: "Esc keeps working down the lightbox layers: card, then info panel, then the lightbox".

Steps: open a photo with GPS in the lightbox, press `i`, click the place name in the Place block (card opens), Esc (card closes, ok), Esc (info panel closes, ok), Esc.
Expected: the lightbox closes.
Actual: the lightbox stays open; the Esc keydown no longer reaches the dialog. The info panel held the focused place-name button (`.mp-nmb`, new in R-099); when the panel unmounts focus goes to `BODY`.

## BUG-3 (low, keyboard/a11y): Zoom In inside the map's place card loses focus

Test: "Zoom In in the card leaves focus on the map, so the keyboard keeps working".

Steps: Photos, Map, click a cluster pin (card opens), click (or Enter on) the card's Zoom In button.
Expected: focus returns to the map region or a pin (as `closeCard` does for Close/Esc), so `+`, `-`, `Home` and arrow keys keep working.
Actual: the card unmounts, `document.activeElement` is `BODY`, map keyboard shortcuts do nothing until the map is clicked. (`zoomIn` in `MapCanvas.tsx` does not restore focus; `closeCard` does.)

## Covered and passing

Card on pin, cluster (4 photos; Zoom In zooms and closes; no Zoom In for a pin at one spot), empty point (drag does not open it); Google Directions href (no origin; Paris WGS-84, Beijing shifted); AMap href (Beijing GCJ-02 shifted, Taipei not); phone bottom sheet (full width, bottom-anchored, pin lifted above it); Esc order grid then card in the Map view; lightbox card with 13 photos, Directions, See All, jump to another photo.
Not covered: real provider SDKs and real geocoding (fake SDKs only, by design); the `geo:` link on touch devices without a provider (needs a no-provider touch context; the unit test `PlaceCard.test.tsx` covers the href).

# Split view (CHG 2026-12-10), tester run

Tests: `e2e/ui/r099.test.ts`, groups "Map split view, desktop" and "Map split view, phone" (fake Google SDK, real server, real Chromium; 1280 px wide and 390 x 844 touch). Run: `cd e2e/ui && bun test r099.test.ts --timeout 120000` (needs `cargo build` and `bun run build` in `ui/` first). Pictures: `plan/media/R-099-split/`. BUG-4 and BUG-5 were red on purpose; both are fixed (see below).

## BUG-4 (FIXED, verified 2026-12-10) (medium, keyboard): Esc does not clear the selection after a drag box

Test: "Esc clears the selection after a drag box (BUG-4 in plan/bugs-R-099.md)".

Steps: Photos > Map (desktop width), in the grid press the mouse on empty space right of a tile and drag a box over two tiles (they become selected, bar shows "2 selected"), press Esc.
Expected (design/photos-map-spec.md line 274 and 341): Esc clears the selection.
Actual: selection stays. `document.activeElement` is `DIV.content` (the page's content container, outside the split view's root), so neither the root `onKeyDown` nor the window listener (which only handles `event.target === document.body`) sees the key. Esc after a tick click or after "Select All in This Area" works (focus is inside the split view then). Cmd/Ctrl+A after the box has the same gap.

## BUG-5 (FIXED, verified 2026-12-10) (medium, phone): dragging the sheet to full empties the grid ("0 photos in this area")

Test: "the sheet at full height keeps the photos of the area (BUG-5 in plan/bugs-R-099.md)".

Steps: phone width (390 x 844), Photos > Map, wait for "7 photos in this area", drag the sheet handle up to the top (mouse drag in small steps, release at the top) so the slider reads "Fully open".
Expected (spec section 13.7, "At the full snap the map is hidden: the grid keeps the last area and does not update"): still 7 photos.
Actual: header says "0 photos in this area" with the "No photos in this area" state. At that moment `.sp-map` is 390 x 0 px and the (fake) map was moved 55 times while the sheet grew (`cameras` log, zoom 1). Dragging the sheet back down brings the 7 photos back. Opening the full snap with the keyboard (ArrowUp on the slider) keeps the 7 photos, so only the drag path loses them. Evidence: first run's screenshot showed the empty state at full snap. Not checked with a real finger or a real provider SDK (fake SDK only), so the camera moves may differ with Google's map.

## Re-test of BUG-4 and BUG-5 (2026-12-10, after the fix in 609845f)

`cargo build`, `bun run build` in `ui/`, then `cd e2e/ui && bun test r099.test.ts --timeout 120000`: 34 pass, 0 fail (211 expects). The two tests named after the bugs are green: Esc clears the selection after a drag box; the sheet at full height keeps the 7 photos of the area. Pictures regenerated in `plan/media/R-099-split/` (`phone-light-full.png` now shows "7 photos in this area" at full snap; `phone-light-pin-open.png`, `desktop-light-selected.png` viewed, only fake test data, no secrets or local paths). Still fake SDK only, no real finger.

## Notes (not bugs)

- Dragging the sheet with a mouse selects the header text (visible in a screenshot: "7 photos in this area" highlighted). A mouse drag also only follows while the pointer is over the handle until the 4 px threshold is passed (a finger is captured implicitly); the test drags in small steps from the middle of the handle.
- `Tokyo` pin (two photos at exactly one point) has no zoom-in target, so double click does nothing there; the tests zoom to the Paris cluster instead.

## Covered (split view) and passing

Desktop: side by side layout; grid = photos of the visible area, newest first; follows zoom (double click on a cluster, Show All Photos) and pan (drag, three positions); pin and cluster click scrolls the grid to the photos (Oslo below the fold, then Rome back to the top), lights only those tiles, a second click clears; grid hover lights the pin, tick/Ctrl/Shift selection shows counts on the pins, Esc clears; Select All in This Area, outside-area count with Select All adding only the area; Ctrl+A, drag box, click opens the lightbox in the grid order; Share needs exactly one photo; Move to Trash removes from grid and pins and the API, Undo restores and reselects; empty area state and Show All Photos; Bob sees only his photo.
Phone: map above sheet, no divider, half snap default, handle drag to collapsed and full, slider keys; pin tap scrolls the sheet and lights photos; Select, tap toggle, Select All in This Area, Move to Trash, Undo; dark and zh-Hant.
Not covered: Download and Add to Album buttons are only checked to be enabled (not run); the lightbox place card on the split grid; the divider drag/arrow keys (width preference); real touch gestures (long press menu); real provider SDKs.
