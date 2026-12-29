# One selection model in every mode (R-105)

Rule: `.claude/agents/designer.md` rule 8 (owner, 2026-12-11). This spec states the exact gestures per view, audits `ui/src` against them (section 8) and carries the R-099 owner answers (section 9). It extends `design/marquee-spec.md` (R-098) and `design/photos-map-spec.md` (R-099); where they differ, this file wins. No new mockup is needed: no visual changes except the list-view gutter (section 3.2) and the two small controls in section 9; the box itself keeps the R-098 style.

Views covered: **A** Drive list, **B** Drive icon, **C** Photos By Date, **D** Photos By Place, **E** Map split grid. The Drive rules also hold for Shared with you and Trash (rule 6), and for album pages (same Photos code).

## 1. The common core (identical in A to E)

| Input | Result |
|---|---|
| Click / tap an item (desktop) | Selects it alone (replaces the selection). |
| Double-click, Enter | Opens it. |
| Cmd (macOS) / Ctrl click | Adds or removes that one item; the anchor moves to it. |
| Shift click | Selects the range from the anchor to the item in reading order, added to the selection. |
| Click on a round tick | Same as Cmd/Ctrl click (a visible, 44 px hit target; the only mouse path that needs no modifier). |
| Click on empty space | Clears the selection. Press and release within 4 px; a drag is never a click. |
| Esc | Clears the selection. While a box is being dragged, the first Esc only cancels the box (selection back to what it was at press), the second clears. Esc works wherever focus is inside the view, and in Photos and the Map split also when focus is nowhere (see gap G9). |
| Cmd/Ctrl+A | Selects all items **of the container** (section 7 for Photos). |
| Arrows, Shift+Arrows, Space | Move focus; extend range; toggle the focused item. |
| Right-click | On an item: its menu (selects it first when it was not selected). On empty space: the area menu (Drive) or nothing (Photos). |
| Selection bar | Shows the count ("{n} selected"), announced politely once per gesture (never per frame), with the actions of that view and a clear button. |
| Touch: press and hold (450 ms, moves under 8 px) | Selects that item, enters selecting mode. A short pulse of the tick (`--d1`) and, where the browser allows, `navigator.vibrate(8)` confirm it. |
| Touch: slide after the hold | Selects the items the finger passes, see 5. |
| Touch: tap | Opens when nothing is selected; adds or removes the item while selecting. Selecting mode ends when the last item is deselected, or on "Done"/clear. |
| Touch: tap on empty space | Clears the selection and leaves selecting mode. |

Modifier note: Shift click and Cmd/Ctrl click are never swallowed by a double-click opening an item (the second click of a modified double-click only changes selection).

## 2. Selection box (desktop: mouse and pen, never touch)

Common to all views:

- **Slop 4 px.** Before that the press is a click. After it the box is drawn and the click that follows is swallowed.
- **Style** as `marquee-spec.md` section 3 (fill `rgba(0,113,227,.12)` / dark `rgba(10,132,255,.20)`, 1 px `--accent-fill`, radius 2, `aria-hidden`, fades out in `--d1`, instant under reduced motion). The cursor stays the normal arrow.
- **Hit test.** An item is touched when the box intersects its box (thumbnail and name together in Drive; the photo rectangle in Photos). Geometry is computed from the layout model in scroll-content coordinates, not from the DOM, because rows are virtualized; the box therefore works on rows that are not rendered.
- **Modifier read once at press.** None: the box replaces the selection. Shift or Cmd/Ctrl: toggles against the selection held at press (as R-098). Alt: nothing.
- **Pointer capture** on the scroller, `user-select: none` while dragging, text inputs and the scrollbar never start a box.
- **Auto-scroll.** Edge zone 48 px (at most 20 % of the view height) inside the top and bottom edge; speed ramps linearly from 0 to 20 px per frame at 48 px beyond the edge; driven by `requestAnimationFrame`, runs while the pointer is held still, stops at release, Esc, cancel, blur or the end of the content. Items scrolled into the box are selected on the same frame. Vertical only (no view scrolls horizontally). Not reduced by Reduced Motion: it answers the pointer, it is not an animation.
- **Stream views (Photos, Map grid).** Days that are not loaded yet contribute nothing; when they load while the box is still held, the box is re-evaluated against the new layout so they are selected too. The box never extends past the last row. A sticky day header is not a tile and is never selected by the box.
- **Layers.** No box while a menu, dialog, lightbox or place card is open (their backdrop owns the click, rule 3).

### 2.1 Where the box may start, per view

| View | Start zone | Does not start on | A press-and-drag on an item |
|---|---|---|---|
| A Drive list | The gutter (12 px each side of the rows, section 3.2) and the empty area below the last row. | A row, the column header, a button, the scrollbar. | Moves the files into folders (R-085): the row is `draggable`. Unchanged. |
| B Drive icon | Gaps between tiles and the area below the last row (as R-098). | A tile, a button, the scrollbar. | Moves the item (R-085). Unchanged. |
| C, D Photos | **Anywhere**, also on a photo. | The scrubber strip (28 px at the inline end), a day header's tick or any button, the scrollbar. | Nothing else exists (photos are `draggable=false`), so a drag on a photo is the box. |
| E Map split grid | Anywhere in the grid (as built). | A tick, a button, the scrollbar. The map and its controls are another pane: no box there. | The box. |

On a photo, a press that moves under 4 px and is released is a normal click (selects). A press on a photo that is already selected still starts a box; it does not drag the selection anywhere.

## 3. Drive

### 3.1 Icon view (B)

Unchanged from `marquee-spec.md`. One fix: the box start zone must always exist (the grid already has 24 px side padding and the area below the rows); keep at least 24 px below the last row also when the folder is full.

### 3.2 List view (A): the box is new

- **Start zone.** Today the rows touch both edges of the scroller, so the only empty space is below the list and it disappears when the list is longer than the window. Inset the rows: `.lrow` and `.lhead` get `margin-inline: 12px` (its hover and selected fill gets a 8 px radius, as the Finder-like rounding of iCloud lists), and the scroller gets `padding-bottom: 48px`. The 12 px gutters and the bottom pad are the box's start zone, so it can always start. The hairline separators stay inside the rows.
- **Hit test.** A row is touched when the box overlaps its 56 px height; the horizontal extent is ignored because rows span the full width (a box dragged in the gutter still reaches rows). Only the vertical extent from press point to pointer matters, which makes the box a rubber band along the left or right margin; draw it with its true two-dimensional rectangle anyway so it looks like the other modes.
- **Row drag vs box.** Decided by the press target only: on a row (any cell, also on the name) the drag moves files and shows the R-085 drag image and folder highlights; in the gutter or below the rows it is a box. A press on the name of a selected row followed by a click without movement renames after 600 ms as today; that timer is cancelled by any movement over 4 px.
- **Sticky header** `.lhead` is outside the start zone and is never selected; the auto-scroll top edge zone starts below it (36 px), so the first row is reachable.
- **Selected look** unchanged (`--accent-tint-2` row).
- **Touch**: no gutter is needed; press-and-hold on a row selects it, slide selects rows (section 5). The gutter shrinks to 0 on phone widths (rows are full width at 390 px, 44 px targets kept).

## 4. Photos (C, D)

- **Start anywhere.** The box starts also on a photo (table 2.1). Day headers stay clickable: the header's round tick selects the whole day (select all of it; if all are selected, deselects it), exactly the `toggleGroup` behavior built. The tick of a day inside By Place is the section's tick (a place section), same behavior.
- **No "Select all N" for the library.** Not as a button, not in the selection bar, not by gesture (owner, Q-R077-designer-2 option 2). Cmd/Ctrl+A: see 7 and Q-R105-designer-1.
- **The scrubber** is outside the box zone and keeps its own drag. The box never starts in its 28 px strip, so the two never compete.
- **Zoom gestures** (Ctrl/Cmd+wheel, pinch) are unchanged and cancel a pending box.
- **Shift click across days** selects the range in the stream order of the current mode; in By Place that is section order, then newest first.
- **Click on empty space** clears: the gaps between photos, below the last row, and the space left of/right of a short last row count as empty.

## 5. Touch: press and hold, then slide

Same in B, A (touch), C, D, E. It follows iPhone Photos and Google Photos.

1. **Hold** 450 ms on an item with movement under 8 px: the item is selected, selecting mode starts (ticks appear, taps now toggle). Until the hold completes, a move scrolls normally (`touch-action: pan-y` stays).
2. **Slide.** After the hold, the gesture belongs to selection: the view stops scrolling under the finger (call `preventDefault` on `touchmove` in a non-passive listener, or switch `touch-action: none` at hold, then restore it at release; the scroller uses pointer capture). Items under the finger are selected as it passes; the selected set is the **reading-order range from the held item to the item under the finger** (so sliding back shrinks it, like Shift click). If the held item was already selected, the slide **deselects** the range instead (Google Photos convention); a tap-hold on a selected item therefore never surprises.
3. **Auto-scroll.** Finger within 56 px of the top or bottom edge of the view (below the sticky header; above the bottom tab bar or the sheet handle) scrolls the view with the speed ramp of 2 (20 px/frame at 56 px beyond). On the Map split on phone the grid lives in a sheet: the sheet's drag handle and detent gestures are disabled while a slide is active, and the edge zones are those of the grid.
4. **Release** keeps the selection and stays in selecting mode. A second hold-and-slide adds to it (never replaces).
5. **No drag-to-move on touch.** A hold selects; moving files on touch is by the selection bar's Move action. The one exception: Drive keeps its area menu on a long press on empty space (R-084).
6. **Cancel.** `pointercancel` (system gesture, call, rotation) restores the selection held at the hold; a second finger (pinch) cancels the slide.
7. **Discoverability.** The gesture is not announced anywhere visible, so the equivalent path is always present: the *Select* button (Drive toolbar "…", Photos header, Map grid header on phone) and the round ticks. On first use of selecting mode (once per device, remembered) the selection bar shows a one-line hint "Slide across photos to select more" / "Slide across items…" for 4 s with a dismiss; it is a hint, not a tutorial. The hint is placed as in R1 (section 12): it never pushes the content. The tick selects on a single tap in list **and** grid, also when nothing is selected yet (44 px touch area); only a tap beside it opens the item.
8. **Screen readers and switch control.** Slide is a pointer shortcut only; VoiceOver users select with the Select button and double-tap per item, keyboard users with Space and Shift+Arrows. No state is available only through slide.

## 6. Map split grid (E)

As built in R-099, plus the pieces below.

- **Box** anywhere in the grid (already built). **Touch** hold-and-slide as section 5 (today the hold only selects).
- **Select all in this area** (`split.select_area`; on phone `split.select_all`): adds every photo of the visible area to the selection; it never takes photos outside the area away. It is the only "select all" of this mode and means "all that you can see in the grid".
- **A click on the map never clears the selection** (R-099 owner answer ii, built): a click on the map opens the place card, a click on a pin or cluster scrolls and highlights the grid, Cmd/Ctrl/Shift click on a pin toggles that pin's photos. Panning, zooming and a click on empty ocean change nothing. The only things that clear the selection are: Esc, a click on empty space **in the grid**, the clear button of the selection bar, and the actions that consume it (trash, add to album).
- **Esc order.** Selection first, then the open place card, then the layers above (R-087 order).
- **The map never moves by itself while selecting**: no auto-fit on selection or on box; the area list changes only because the person moved the map.
- **Selected photos outside the area** (section 9, answer ii).

## 7. Cmd/Ctrl+A per view

| View | Cmd/Ctrl+A |
|---|---|
| A, B | Selects all items of the folder (as built, loaded in full). |
| C, D | Selects **the day (or place section) of the focused photo** only, the same as pressing its day tick. Never the whole library. If nothing is focused, the first visible day. Proposed default; see Q-R105-designer-1. |
| E | Selects all photos in the visible area (= *Select all in this area*). |

## 8. Gaps between the current code and this spec

Severity: **H** the requirement fails, **M** inconsistent with the model, **L** polish. IDs are for the frontend engineer's checklist and the tester's cases.

| Id | View | Gap (code) | Fix | Sev |
|---|---|---|---|---|
| G1 | A | `useMarquee` is `enabled: view === 'grid'` (`files/Collection.tsx`), so list view has no box. List rows reach both scroller edges, so `isBlank` is only true below the last row, and never when the list overflows. | Enable the marquee in list view with a list geometry (rows of 56 px, header 36 px, full-width hit test, section 3.2); inset rows 12 px; `padding-bottom: 48px` on `.scroller`. Generalize `tilesIn` into a layout-agnostic hit test (a `hitTest(box) => index[]` supplied by the view) so the list, grid and Photos share one hook. | H |
| G2 | C, D | `photos/Gallery.tsx` has no box: only `emptyPress` for the empty click. | Add the box hook with start on a photo too (2.1), geometry from `layout.rows` (virtualized), skip header buttons and the scrubber strip. Reuse `files/marquee.ts` (`boxOf`, `applyMarquee`, `edgeSpeed`, `MARQUEE_SLOP`). `Wall.tsx` passes `setSelected`; announce the count once on release. | H |
| G3 | C, D, E | Touch: `press` selects the first item on hold (`onBegin`) but there is no slide; the pointer handlers end the press on movement over 8 px. | Add the slide (section 5): after the hold the pointer stays captured, selection = reading-order range from the held item, deselect mode when the held item was selected, auto-scroll at 56 px, restore touch-action at release. One shared hook for Photos and `maps/AreaGrid.tsx`. | H |
| G4 | A, B | Touch: no hold-to-select on an item in Drive (the long press only opens the area menu on blank space; selecting is by the tick button). | Press and hold on a row or tile selects it and starts selecting mode (taps then toggle: already built, `coarse` branch). Slide per section 5. Keep the area menu on blank hold. | H |
| G5 | E | `AreaBar` shows the "outside" note as plain text beside *Select all in this area*. | Section 9 answer ii: make it a button that fits the map to the selection. | H |
| G6 | E | Opening Photos on the Map: the map switch is per device (`useMaps` `ENABLED_KEY`), which stores only whether maps are on, not the last view. | Section 9 answer i: remember the view value `map` with position and zoom like By Date / By Place; when no provider or the device lacks maps, open By Date. | H |
| G7 | C, D | `Gallery.tsx` Cmd/Ctrl+A calls `onSelectLoaded` (selects every loaded photo of the library). Violates "no Select all N". | Select the focused photo's day or section (7). Remove `selectLoaded` from `Wall.tsx`. | M |
| G8 | A, B | `useMarquee` toggles on Shift as well as Cmd/Ctrl, while the click rule has Shift = range. Marquee-spec records this. | No change; keep, noted so tests do not treat it as a bug. | L |
| G9 | C, D | Esc in Photos is handled only by `Gallery.onKeyDown` (focus inside the tiles); `FilesPage` has a window-level Esc but `Wall.tsx` has none. After clicking a toolbar button the key does nothing. | A window-level Esc (ignored in inputs and when a layer or menu is open) clears the selection and leaves selecting mode, as `MapSplit` already does. | M |
| G10 | A | Rename-by-click-on-name timer and the box: not defined. | Section 3.2: the timer is cancelled by movement over 4 px. | L |
| G11 | E | `AreaGrid` repeats the marquee code in the component (own gesture, `update`, `tick`, `finish`) instead of the shared hook. | Replace by the shared hook of G1 to G3, so the four modes cannot drift. | M |
| G12 | all | No first-use hint for press-and-slide. | Section 5.7 hint (`sel.hint_slide`, new string, glossary row below). | M |
| G13 | E (phone) | The grid sits in a draggable sheet; a slide may fight the sheet's drag handle. | Disable the sheet's drag handle while a slide is active (5.3). | M |

Everything else in the table of section 1 was found present: click, double-click, Cmd/Ctrl, Shift range, tick toggle, click-on-empty clears (A, B, C/D, E; in E it is the grid only), count in the selection bar, keyboard Space / Shift+Arrows in all five.

Tests (tester): per view at 1280 px and 390 px, click, double-click, Cmd, Shift, empty click, Esc, box that scrolls (start at top, hold below the bottom edge), box cancelled by Esc, list view row drag still moves files while a box from the gutter selects, Photos box starting on a photo, day tick, no whole-library select-all, touch hold + slide + slide back, hold on a selected item then slide deselects, tap toggles while selecting, Map: click on the map leaves the selection, "outside" button fits the map. Chromium and WebKit; light and dark; EN and 中文 for the count string.

## 9. R-099 owner answers (2026-12-11)

Both are recorded in `plan/questions/R099-designer.md` (Q-R099-designer-2 and -8) and the SPEC R-099 row.

**(i) The Map is remembered.** The View control (By Date, By Place, Map) is saved per device, including `map`. Reopening Photos on the Map restores the last center and zoom (stored with the choice; if the viewport differs by more than a screen width, e.g. a different device in the same browser, fit to the area instead of an off-screen center). If maps are not available on the device (no provider configured, the person switched maps off, the provider script fails to load, offline), Photos opens on the grid of the last grid mode (By Date by default) and, once, the empty Map choice is shown with its normal "Maps are off" explanation when the person picks it. No provider is contacted until Photos opens on the Map; the privacy sentence of R-099 was shown when maps were first turned on, so remembering the view adds no new contact beyond what the person chose.

**(ii) A map click never clears the selection; "selected outside this area" becomes a button.**

- In the grid header's note (`AreaBar`, `sp-note`) the text becomes a single text button: "{n} selected outside this area. Show them" / 有 {n} 张已选照片在此区域之外 · 显示 / 有 {n} 張已選取的照片在此區域之外，顯示. One press **zooms and moves the map to fit all selected photos** (the same fit used by *Fit all*, with the same padding and the 600 ms ease of `--ease`, instant under reduced motion), and the area list and grid then update because the area changed. Only this button, *Fit all* and the person's own pan or zoom move the map.
- The map never moves by itself while selecting: selecting, box and slide do not auto-fit, pins only highlight.
- When nothing is outside the area the button is absent (the note then only offers *Select all in this area*). The button is a 44 px touch target on phone, a text button (28 px) on desktop, with a focus ring.
- A click on the map never clears: see section 6. Esc and the bar's clear button do.
- Glossary rows (add to `design/glossary.md` table by the engineer, or I do it when the strings are final): `split.outside_fit` EN "Show them" / 简体 "显示" / 繁體 "顯示"; `sel.hint_slide` EN "Slide across photos to select more" / 简体 "滑过照片即可继续选择" / 繁體 "滑過照片即可繼續選取". Longest string: the 繁體 note ("有 99 張已選取的照片在此區域之外，顯示") is 20 full-width characters, about 300 px at 15 px, wrapping to two lines on a 340 px grid header: the note must allow two lines (`min-height`, not `height`).

## 10. Review against the HIG (apple-design)

Read: `gestures.md`, `collections.md`, `focus-and-selection.md`, `drag-and-drop.md`, `accessibility.md`-derived rules of the skill.

- **Custom gesture must be discoverable and supplement, not replace** (`gestures.md › Custom gestures`: "Use shortcut gestures to supplement standard gestures, not replace them"). Press-and-slide and the box are shortcuts. Found: the first version had no visible equivalent for the slide and no hint. Changed: Select button and ticks are mandatory paths (5.7, 5.8), a one-time hint (G12).
- **Defaults of a collection** (`collections.md`: "people can tap to select, touch and hold to edit, and swipe to scroll"). Found: Drive touch had no hold-to-select and a hold on empty space opens a menu; kept the blank-space hold only (G4), the hold on an item now selects, which fits the default.
- **Auto-scroll while dragging only when needed** (`drag-and-drop.md › Scroll the contents…`: "if they continue the drag operation outside of the container, automatic scrolling is no longer necessary"). Found: the box auto-scroll continues far outside. Changed: it already caps at 48 px beyond the edge in speed, but it stops when the pointer leaves the window (blur/cancel) and does not run on touch outside the view.
- **Accessibility lens.** Targets: ticks 44 px on touch; the new gutter (12 px) is only a pointer start zone, never the only way. Box border contrast 4.70:1 light, 6.0:1 dark (3:1 needed). Reduced motion: the box fade and the map fit become instant; auto-scroll is kept because it is input-driven. Nothing is conveyed by color alone: selected items also carry the check tick and `aria-selected`.
- **Craft.** One model, one hook: the biggest risk is four implementations drifting (G11), so the spec asks for one shared hook. A point of view: the only novelty is the slide, kept invisible until it helps.

## 11. Backend gaps

None. Remembering the Map view is per device (browser storage); if the owner wants it per account it needs a settings field (Q-R105-designer-2).

## 12. Review of the built R-105 against rule 8 (2026-12-11, from `plan/media/R-105`)

Checked from nine screenshots (desktop list, auto-scroll, Photos light and dark; phone Drive list and icons, Photos hold and slide). Not checked: Map split grid (no screenshot), WebKit, the videos. What matches: box starts in the gutter or on a photo as the table says, border and tint visible in light and dark, count in the bar (`7 selected`), day tick shows the partial state (minus), selected rows tinted with a filled check, hint pill is dismissible, phone bars keep 44 px targets.

| Id | Where | Gap seen | Fix | Sev |
|---|---|---|---|---|
| R1 | Phone Photos, hint | The hint pill sits over the header and covers the first control row ("ace" of a segment shows beside it); it overlaps content instead of owning a place. | Place it 8 px under the selection bar, above all content, centred. **Corrected 2026-12-29 (R-125, PH-11):** pushing the content down moves the photos 54 px under a finger that is still holding one. On the phone the hint sits 12 px above the action bar, over the content; nothing moves. The same in Drive and in the map sheet (DR-19); opening a menu closes the hint. | M |
| R2 | Phone Drive list | File names, dates and sizes are missing in the held list (icons only, a small dot beside each icon). Either the screenshot caught a column loading state or the phone list drops its text while selecting. | Tester to confirm; the name must always show (G: rows keep name and meta on 390 px). | H if real |
| R3 | Phone, both | The floating action bar covers the last visible rows and a day header (Mon, Sep 15) with no end padding, so a row under it cannot be tapped or slid across. | Add scroller bottom padding equal to the bar plus tab bar height; auto-scroll zone (56 px) must start above the bar, not under it. | M |
| R4 | Desktop Photos, scrubber | The scrubber's top label is clipped ("20") and overlaps the blue current marker; unselected photo ticks are 28 px hollow circles that hide the photo corner in selecting mode (accepted by the spec, noted). | Give the scrubber labels 4 px clearance from the marker, never truncate; no change to ticks. | L |
| R5 | Desktop Drive list | While the box scrolls (auto-scroll screenshot) the box edge is drawn from the scroll origin and the sticky header is covered by the tint, so the top of the box is not visible; the header row is the only cue. | Clip the box to the scroller below the sticky header; keep the header opaque. | L |
| R6 | Phone Drive icons | Selection ring is a white inner card inside a blue outline on a tinted tile (three layers); heavier than the list's single tint. | One treatment: tint plus 2 px ring, no white inner fill (as the Photos tick). | L |
| R7 | Phone Photos | Photos are not moved by dragging, so the first hold selects (good); but a Photos day tick between rows partly collides with the photo row above (header 16 px close to the photos). | Keep 8 px of space between a photo row and the next day header. | L |

Rule 8 itself holds for the views seen: click, box, count, day tick, hold-and-slide hint. Open for the tester: the Map grid and Cmd/Ctrl-click, Shift range, Esc and empty-click, which a still image cannot show.
