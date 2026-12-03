# Folder colors (R-081)

Owner request (issue #19): like Finder tags, a person can give a folder a colour to categorise and find it faster. Mockup: `design/mockups/folder-colors/index.html` (open the file directly; no server). Query switches: `?lang=en|zh-Hans|zh-Hant`, `?theme=light|dark`, `?dev=desktop|phone`, `?view=grid|list`, `?menu=1` (context menu open), `?sheet=1` (phone sheet), `?off=1`, `?fail=1`, `?long=1`. Strings: `design/glossary.md` section H.

## 1. Palette (ids are fixed)

Ids: `red`, `orange`, `yellow`, `green`, `blue`, `purple`, `gray`, plus no value (`null` in the API) meaning "None". Order in every picker: None, red, orange, yellow, green, blue, purple, gray (rainbow, then neutral).

Folder icon = a back plate (bottom colour at 78%) and a front body with a vertical gradient (top to bottom) and a 1 px edge. Tokens, per theme. "Bottom" is the graphic colour that must reach 3:1 on the surface it sits on (WCAG 1.4.11); the edge is the bottom colour darkened 25% in light, lightened in dark.

| id | Light top | Light bottom | Light edge | Dark top | Dark bottom | Dark edge |
|---|---|---|---|---|---|---|
| none (default) | #6fb1ff | #3d8ff0 | n/a (no edge) | #7cb8ff | #4a9bff | n/a |
| red | #ff7a70 | #e5483d | #ac362e | #ff8f86 | #ff5a4f | #ff9b93 |
| orange | #ffa64a | #e56a00 | #ab4f00 | #ffc069 | #ff9a1f | #ffb257 |
| yellow | #ffd24d | #c48a00 | #936700 | #ffe27a | #f5c211 | #ffd84a |
| green | #62cf72 | #26973f | #1c712f | #7fe08a | #34c759 | #6fdc8a |
| blue | #7a8fff | #3a55e0 | #2b40a8 | #8aa2ff | #5b78ff | #8ea2ff |
| purple | #c18cf0 | #8f4fd0 | #6b3b9c | #d0a0f5 | #a866e8 | #c79af0 |
| gray | #aab0bb | #7d8490 | #5e636c | #b4bac5 | #8e95a2 | #b4bac5 |

CSS names: `--fc-<id>-1` (top), `--fc-<id>-2` (bottom), `--fc-<id>-e` (edge); `none` keeps the existing `--folder-2` / `--folder` values so uncoloured folders look exactly as today. Tokens are defined in the mockup `:root` and `[data-theme=dark]`.

Contrast of the bottom colour (computed from hex): on #ffffff (light surface) red 3.94, orange 3.28, yellow 3.01, green 3.76, blue 5.91, purple 5.00, gray 3.77, none 3.29, all at least 3:1. On #1c1c1e (dark surface): red 5.53, orange 8.02, yellow 10.21, green 7.66, blue 4.52, purple 4.64, gray 5.65, none 6.01. Light yellow only just passes at 3.01:1 because the bottom is a deep gold; do not lighten it.

Notes
- "Blue" (hue about 230, deeper and more saturated) sits next to the default blue (hue about 210). They are distinguishable side by side but not at a glance, which is why colour is never the only carrier (section 5). Open question for the owner: should the default look neutral (grey-blue) so that Blue is unmistakable? Changing it alters every existing folder, so it is not done here.
- Selection stays blue (`--accent-tint-2` behind the tile, accent ring on the tick); a coloured folder in a selected tile keeps its own colour.
- Do not use red for anything but the folder colour in this feature. Destructive actions keep their own red text.

## 2. Where the colour shows

One component, `FolderIcon({color, size})`, used everywhere a folder icon appears. The shape is original (rounded back plate with a tab, front body); at 22 px and below the tab and the 1 px edge are kept, nothing else changes.

| Place | Size | Notes |
|---|---|---|
| Grid tile | 112 x 92 px in a 96 px thumbnail area | hover lifts 2 px (existing); selected tile background is the accent tint, folder keeps its colour |
| List row | 30 px icon, plus a "Color" column (dot 8 px + colour name text) | the column is hidden under 900 px; the name moves into the subtitle |
| Sidebar folders | 22 px | pinned/recent folders |
| Breadcrumb | 22 px, only on the current (last) crumb | ancestors stay text only |
| Phone list | 40 px, colour name appended to the subtitle ("12 items · Blue") | |
| Shared view, search results, move dialog, trash, upload target | same sizes as the context | trash shows the colour the folder had |
| Details panel | 120 px | |
| Drag image and drop target | the coloured icon; the drop ring stays blue | |

Shared folders: the colour is the viewer's own (per account). A folder shared with someone starts uncoloured for them. Sharing never copies the owner's colour.

## 3. Picker UX

Setting a colour is one action, instant, undoable. No dialog.

### Desktop context menu (right-click, the more button, or the Menu key)
Rows: Open, Share, separator, Rename, Move, separator, **Folder Color** (a row, not a submenu), separator, Move to Trash. The Folder Color row is a header line ("Folder Color" at the start, current colour name in bold at the end) over a row of eight swatches 26 px with 4 px gaps, spread over the 284 px menu. The name at the end follows hover and keyboard focus, so the name is always visible before choosing; at rest it shows the current colour.

Behaviour
- Click or Enter or Space applies at once, closes nothing (the menu stays open so the check mark moves); Escape closes. A toast "Color set to Red" with Undo appears for 5 s, with a polite live region.
- The menu opens with focus on its first item. Up/Down move between items; on the swatch row Left/Right (Right/Left in RTL, not needed for the three languages) move between swatches, Home/End jump to None/Gray. Enter or Space on a swatch applies it. Tab leaves the menu.
- With several folders selected the row applies to all of them; the header reads the colour if they all share one, and "Mixed" is not needed: no swatch is checked and the name area is empty. (Not drawn in the mockup; single selection only.)
- Files are not coloured: the row is absent in the file menu.

### Details panel (Folder Info)
A field titled "Folder Color" with the same swatch radio group (28 px, space-between) and the current name on the title line. The panel also lists where and modified. In the list view the same name appears in the "Color" column.

### Phone
Row more-button opens a bottom sheet (grabber, medium detent, folder icon + name as title). The sheet lists the eight options as full-width rows 52 px high: swatch 28 px, the colour name in 17 pt, a check mark at the end for the current one. Tap applies and keeps the sheet; Done closes it. Swipe down also closes. Touch targets are the whole row (at least 44 px). The sheet is also what a long-press on a folder offers under the usual actions.

### Multi-select action bar
Phone floating bar and desktop bar get no colour button (keeps the bar at six actions); colouring many folders at once is done from the context menu.

### Keyboard shortcut
None. (Finder has none for tags either; avoids clashing with browser shortcuts.)

## 4. States and flows

| State | Behaviour |
|---|---|
| Default | all folders None (default blue), the picker's None swatch is checked |
| Applying | the icon changes immediately (optimistic), the check mark moves; no spinner |
| Saved | toast "Color set to {name}" with Undo; "Color removed" for None |
| Undo | restores the previous colour (also sent to the server) |
| Save failed | the icon reverts, toast in error style "Couldn't change the color. Try again." (no apology); the picker stays open |
| Offline | swatches are disabled (`aria-disabled`, 40% opacity), a note under the picker: "You are offline. Colors can't be changed." Colouring is not queued, because it is a small change that should not surprise people later |
| Reduced motion | the pop of the menu and the lift on hover are off; colour changes cut, no cross-fade |
| Loading | skeleton folder icons are neutral grey, not coloured |
| Unknown id from the server | render as None; never crash on a future palette entry |

## 5. Accessibility

- Colour is never the only signal. The picker shows the colour name at all times (menu and panel: bold name on the header line; sheet: a label per row); swatches carry `aria-label` = the name and `title`; the checked swatch shows a check mark, and None shows a slash. The list view has a Color column with a dot and the name; the phone subtitle carries the name; grid tiles and rows have an accessible name "Folder Taxes 2025, Red" (omitted for None).
- Roles: the swatch row is `role="radiogroup"` labelled by "Folder Color", each swatch `role="radio"` with `aria-checked`. Roving tabindex (the checked one, or the first, has tabindex 0). Space and Enter apply (arrows only move focus, because applying writes to the server).
- The toast is `role="status"` (polite). The Undo button is focusable and keeps its place for 5 s; hovering or focusing it pauses the timer (frontend).
- Contrast: folder graphic at least 3:1 (section 1); swatch edges: a 1 px inset ring at 14% black, plus the 2 px surface + 2 px text-colour double ring when checked (the ring is above 14:1 against the surface, so it passes with every colour). The check mark on a swatch is white, except on yellow where it is #3a2a00 (on the yellow gradient above 6:1).
- Focus: the usual 3 px `--accent-fill` outline with 2 px offset, drawn outside the checked ring. Forced-colors mode: the checked swatch gets a 3 px `Highlight` outline.
- Target sizes: desktop swatches 26 px (above the 20 px desktop minimum, with 4 px spacing); phone rows 52 px.
- Colour-blind users: red/green and orange/yellow pairs are told apart by name, order, and the Color column; the icon is not relied on.
- Text size: sheet rows grow with the system text size; the menu row wraps its eight swatches to two rows only if the menu is narrower than 252 px (it is not at the default width).
- Dark mode: separate tokens (section 1); no filters.

## 6. API and data (backend gaps)

`/docs` does not yet have this. Assumed:
- A folder object gets `color: "red"|"orange"|"yellow"|"green"|"blue"|"purple"|"gray"|null`.
- Set with the folder update call (`PATCH` on the folder with `{ "color": "red" }`, `null` clears); the server validates against the seven ids and answers 400 for anything else.
- Per account: stored in a table keyed by (user, folder), not on the folder row, so a shared folder can have a different colour for each person and the owner's choice is not leaked. Listing endpoints (children, search, shared, trash, breadcrumb path) must return the colour for the requesting account; the breadcrumb path endpoint needs it for the current folder at least.
- Moving, renaming, trashing and restoring a folder keep its colour; deleting forever removes it; copying a folder (if it exists) copies it.
- The colour change is an SSE-worthy event for other open tabs of the same account (optional).
- Batch: a request that sets one colour on many folders would avoid N calls; otherwise the UI sends them in parallel and reverts the failed ones.

## 7. Component list for `system.md`

- **FolderIcon** `{color, size}`: states none, seven colours; light and dark tokens; neutral skeleton.
- **SwatchRadio** `{value, checked, disabled}` 26/28 px (desktop), 28 px in a 52 px row (phone): states rest, hover (scale 1.1), focus, checked, disabled.
- **ColorPicker** `{ids, value, onChange, disabled}`: header with title and name, row of swatches, optional offline note; variants `menu`, `panel`, `sheet`.
- **Context menu row "Folder Color"**, **Details field "Folder Color"**, **Bottom sheet "Folder Color"**.

Motion: menu pop 280 ms `cubic-bezier(.2,.8,.2,1)`, swatch hover 160 ms, sheet rises 280 ms; all off under `prefers-reduced-motion`.

## 8. Apple HIG review (apple-design skill)

Checked against `color.md`, `accessibility.md`, `context-menus.md`, `sheets.md`, `dark-mode.md`, `labels.md`.
- Found: the first mockup wrapped the eight swatches to two lines in the menu and panel (ragged 6 + 2) and the checked ring was clipped at the panel edge; fixed with a 284 px menu, 26 px swatches, space-between and a 3 px inset. The phone title showed the selected folder's icon on a screen about all folders, which implied a selection that does not exist; removed. Yellow was 2.15:1 on white; darkened to a 3.01:1 gold with a darker edge. Orange and green were 2.77 and 3.08; deepened to 3.28 and 3.76.
- `color.md`: "Avoid using color as the only way to distinguish items": answered by names, check mark, slash, the Color column and accessible names. "One color means one thing": red here means a folder category only; destructive actions keep their own text colour.
- `context-menus.md`: keep the menu short and put the commonly used items first; the colour row sits in the middle, after Rename and Move, before the destructive item last.
- Not verified here: VoiceOver and NVDA output (needs the real UI), and contrast of the icon on the selected-tile tint (the tile tint is at most 24% accent, so the 3:1 margin is kept for all but yellow at 3.01:1; check in the real build).
