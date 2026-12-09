# Marquee selection in icon view (R-098): short spec

**Mockup:** `design/mockups/app/marquee.html` (working: drag, Shift / Cmd / Ctrl, edge auto-scroll, Esc, live count; `?lang=en|zh-Hans|zh-Hant&theme=light|dark`). Throw-away code; port the numbers below.

**Scope.** Icon (grid) view of My Files. By rule 6 of the interaction rules (same gesture everywhere) the same code also serves the icon views of Shared with you and Trash. List view is unchanged (Shift / Cmd / Ctrl click). Photos uses its own justified wall and is not part of this requirement (open question 1).

## 1. Gesture

| Part | Rule |
|---|---|
| Start | `pointerdown`, primary button, `pointerType` mouse or pen, on empty space of the file area: gaps between tiles, the area below the last row. Not on a tile, not on a rename field or other text input, not on the scrollbar, not with the secondary button (that opens the area menu), not on touch. |
| Threshold | The marquee starts after the pointer has moved **4 px** from the press point. Before that nothing is drawn, so a plain click on empty space still clears the selection (R-086). |
| Hit test | A tile is touched when the rectangle intersects the tile's box (thumbnail and name together). The test uses scroll-content coordinates, so it stays correct while the view scrolls. |
| Live | The selection updates on every pointer move and every auto-scroll frame; the selection bar and the count follow. Tiles show the normal selected look at once (no extra animation). |
| Release | The selection stays. The `click` that follows the drag is swallowed, so it can never count as "click on empty space" (R-086). |
| Esc | While dragging: stop, restore the selection held at press, swallow the next click; the first Esc only cancels the drag, a second Esc clears the selection as before. Also cancelled by `pointercancel` and window blur. |
| Capture | Use pointer capture on the file area so the drag keeps working outside the window or over the toolbar. Set `user-select: none` on the grid during the drag so no text gets selected. Rename fields are never affected. |

**Modifiers (read once, at press).**

| Modifier | Result |
|---|---|
| none | The rectangle replaces the selection (an empty rectangle selects nothing). |
| Shift, or Cmd (macOS) / Ctrl (Windows, Linux) | Toggles against the selection held at press: tiles in the rectangle that were selected become unselected, others become selected, tiles outside the rectangle keep their state. Releasing the key mid-drag changes nothing. |
| Alt | No meaning. |

## 2. Auto-scroll

- Edge zone: **48 px** (at most 20 % of the file area's height) inside the top and bottom edge of the scrolling area. The pointer may leave the area; the speed keeps growing up to 48 px outside it.
- Speed ramps linearly from 0 at the inner edge of the zone to **20 px per frame (about 1200 px/s)** at 48 px beyond the edge. Drive it from `requestAnimationFrame`; it also runs while the pointer is held still, and stops at release, Esc, cancel, blur or when the end of the content is reached.
- Tiles scrolled into the rectangle are selected on the same frame. The rectangle is clipped to the content area (it never extends past the last row or the grid's edges).
- Horizontal scrolling does not exist in icon view. Reduced motion does not change it: this is a response to the pointer, not an animation.

## 3. Style (tokens of `design/system.md`)

| | Light | Dark |
|---|---|---|
| Fill | `rgba(0,113,227,.12)` | `rgba(10,132,255,.20)` |
| Border | 1 px `#0071e3` (`--accent-fill`) | 1 px `#0a84ff` (`--accent-fill`) |
| Radius | 2 px (a precise rectangle, not a card) | 2 px |

Drawn above the tiles in an `aria-hidden` layer, `pointer-events: none`, no shadow, no blur. It appears instantly and fades out in `--d1` (.18 s, instant under reduced motion). Border against the page: 4.70:1 light (`#0071e3` on `#fbfbfd`), 6.0:1 dark (`#0a84ff` on `#000`), above the 3:1 needed for a graphic. Tiles under the rectangle show the selected look (`--accent-tint-2` + 3 px `--accent-fill` ring), so the result is readable without the rectangle. Cursor stays the default arrow. In forced-colors mode the border is 2 px `Highlight`, fill transparent. The tokens are named `--mq-fill` and `--mq-line` in the app CSS.

## 4. Accessibility

- The rectangle is a pointer shortcut; the keyboard and screen-reader paths are unchanged: arrow keys move, Space toggles, Shift+Arrow extends, Cmd/Ctrl+A selects all. Touch keeps long-press to select and tap to toggle; a swipe still scrolls.
- Announce the count only **once, when the drag ends** (and once after Esc restores the old selection), in the existing polite live region with the same string as the selection bar ("{n} selected", glossary table E). Never announce while dragging: it would read a new number on every frame.
- The marquee layer is `aria-hidden`. The grid keeps `role=listbox` with `aria-multiselectable` and each tile's `aria-selected`.

## 5. Conflicts with other requirements

| Requirement | How it is kept apart |
|---|---|
| **R-085** drag into folders | Decided by where the press lands. On a tile (also on a selected tile) the drag moves items, as today; on empty space it is a marquee. The two never share a start. An internal drag never shows the upload overlay; a marquee draws no overlay either. |
| **R-086** click on empty space deselects | A press and release within 4 px is a click and clears the selection. After a real marquee the click is swallowed. A drag that starts on empty space and ends elsewhere never counts as a click (same swallow). |
| OS file drop | Files dragged in from the OS use HTML5 drag events, not pointer events, so the dashed upload overlay and upload are unaffected; no marquee starts from them. |
| Rename and text | Presses in a rename field or text input never start a marquee. |
| R-087 preview layer | Not involved: no marquee while a layer is open; the layer's backdrop owns its clicks. |

## 6. Tests the design expects (for the tester)

Marquee with and without Shift and Ctrl/Cmd; across an auto-scroll (start at the top, drag below the bottom edge, hold; tiles beyond the first screen are selected); Esc restores; 3 px movement is a click that clears; a drag from a tile still moves; an OS file drop still uploads; no marquee on touch; Chromium and WebKit at desktop width, light and dark.

## 7. Open questions for the owner (defaults used)

1. Should Photos get the same box selection? **Default: no**, it is outside R-098; Photos has little empty space and its tick circles are the selection path. Rule 6 argues for it later.
2. Should the modifier be re-read during the drag, as Finder does? **Default: no**, read once at press, which is simpler and predictable.
