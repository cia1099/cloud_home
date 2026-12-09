# Bugs found in R-099 (place card)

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
