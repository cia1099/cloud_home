# Photos mode: design spec (R-077, and the navigation of R-078)

For the frontend engineer. Read with `design/system.md` Part 2 (tokens, type, components) and `design/glossary.md` table G (strings; same keys as `design/mockups/media/assets/i18n.js`).

**Mockup:** `design/mockups/media/photos.html` (also `index.html` there). Open it from disk or with `cd design/mockups/media && python3 -m http.server 8091`. The **Review** tab on the right edge switches state, zoom, language (English / 简体中文 / 繁體中文), appearance, device frame (Window / Phone 390 / Tablet 834), reduced motion, and simulates a live upload. URL switches: `?state=populated|loading|empty|error|offline|selecting|drop|dropreject|lightbox|info|heic|offlinelb|newpill`, `?zoom=days|months|years`, `?lang=`, `?theme=light|dark`, `?dev=phone|tablet`, `?rm=1`, `?scroll=px`. The mockup renderer (`assets/photos.js`) is throw-away; port the numbers in this file, the tokens in `assets/media.css` and the strings. 700 generated photos (deterministic), including a HEIC tile and a very long file name.

**Thesis.** Photos is the same product with the chrome pulled back: the photographs are the colour, the interface is one blue and glass. It must feel like turning a page of prints, not like a file list of images. What it is remembered by: a calm justified wall with tick-circles that appear only when you reach for them, a header that hangs a tick in the margin, and a timeline scrubber that names the month while you drag.

## 1. Navigation (R-077 switch, R-078 placement)

| Surface | Control | Detail |
|---|---|---|
| Desktop >= 1100 | Segmented control **Drive \| Photos** at the top of the sidebar, under the brand | two segments of equal width, 32 px high, 16 px icon + 13 px label (600 when selected), track `--seg-track`, selected thumb `--seg-thumb` with `--seg-thumb-sh`. `role=group` named "Mode", two `aria-pressed` buttons (a segmented control that switches a mode is a pair of toggle buttons here, because it changes the whole sidebar, not a value) |
| Tablet 700-1099 | Same control stacked vertically inside the 76 px rail | each segment 46 px high, icon over a 10.5 px label |
| Phone < 700 | A **tab** in the bottom bar | Drive mode bar: Files, **Photos**, Shared, Trash, Settings. Photos mode bar: Photos, Albums, Explore, Library, **Drive**. Five tabs in both, never a More tab. Tapping the Photos tab in Drive mode (or the Drive tab in Photos mode) swaps the bar, keeps the tapped tab current and restores the last screen of that mode |

- The choice is remembered per device: `localStorage` key `ch.mode` = `drive` | `photos`; the signed-in landing route follows it. Routes: `/photos` (the gallery), `/photos/albums`, `/photos/explore`, `/photos/library/favorites`, `/photos/library/hidden`; Drive routes are unchanged. The route is the source of truth; `ch.mode` only decides where `/` redirects. The mode belongs to the device; the last screen of Drive belongs to the account: somebody else who signs in starts at `/files` or `/photos` (`app-spec.md` 8).
- **Photos mode sidebar (desktop and rail):** Photos, Albums, Explore, then a group labelled **Library** (12.5 px, 600, `--text-2`) with Favorites and Hidden. R-078 says the three tabs sit "at the top of Photos mode": in the sidebar they are the first three items; on a phone they are the first three tabs; Library is the fourth tab and opens a list of Favorites and Hidden. Albums, Explore, Library, Favorites, Hidden, Duplicates and Largest Photos are designed in `design/collections-spec.md` (R-078); the Library group also holds Duplicates and Largest Photos, and Photos Settings sits under it. Item 1 "Photos" is the gallery of this spec.
- Trash is the same trash as Drive (R-078 rule). Photos mode has no Trash item; the "moved to Trash" toast is the only entry. Settings and Shared stay in Drive mode (phone: Settings via the Drive tab bar).
- Tab bar trade-off (HIG `tab-bars.md` says "Don't disable or hide tab bar buttons" and "avoid overflow"): each mode has its own stable five-tab bar, nothing hides or disables inside a mode, and there is no overflow; the swap happens only when the person changes mode on purpose.
- **Show in Folder** switches to Drive mode and opens `/files/:folderId?select=:fileId` (the folder with that file selected and scrolled into view). It is available for one selected photo or one open photo.

## 2. Gallery anatomy (route `/photos`)

```
desktop 1280                                     phone 390
+---------+-----------------------------------+  +------------------------------+
| brand   | Photos  November 2026   [D|M|Y] Select [Upload Photos] | Photos       Select  [^]  |
| Drive|Photos |---------------------------------| | sticky header  Today · 5 photos |
| Photos  | sticky header  Today  5 photos     | | edge-to-edge justified rows    |
| Albums  | [photo][photo][photo][photo][photo]| |                         scrubber|
| Explore | ...                         scrubber | |   ( Days  Months  Years )  pill |
| Library |                                    | | Photos Albums Explore Library Drive |
+---------+-----------------------------------+  +------------------------------+
```

| Element | Desktop | Tablet | Phone |
|---|---|---|---|
| Toolbar | 56 px, `--glass`, 20 px blur; title "Photos" 17/600, visible month in `--text-2` 13 px (`aria-hidden`, updates on scroll), zoom segmented control, Select (plain button), Upload Photos (primary) | same | 52 px; title 22/700; Select (plain, 44 px high) and an upload icon button 44 px; no zoom control here |
| Zoom control | Segmented `Days / Months / Years`, 30 px high segments, min 56 px wide, `role=radiogroup` named "Zoom" | same | floating **pill** above the tab bar, centred, `--glass-pop` + 20 px blur, `--sh-2`, 3 px padding, 38 px high segments, 64 px min width, bottom offset = tab bar + 12 px. Replaced by the action bar in selection mode |
| Content padding | 20 px left, 48 px right (room for the scrubber) | 16 left, 44 right | 0 (edge to edge); header text keeps 16 px |
| Sticky header | 48 px | 48 px | 44 px |
| Scrubber | 28 px wide rail (44 px hit area) | same | 24 px wide rail (44 px hit area), bottom 120 px |
| Upload | button "Upload Photos"; uploads go to the root `Photos` folder (R-078); drag and drop anywhere on the gallery | same | icon button |

Toolbar title and range text are hidden from assistive tech where they only repeat the header; the gallery itself is `role=listbox`, `aria-multiselectable=true`, named "Photos".

## 3. Justified-row layout (exact)

Inputs per photo: `width`, `height` (from the API, so no image has to load to lay out) and the date. Layout is computed on the client from those numbers; the scroll height of the whole stream is known as soon as the group counts are known (section 15, `GET /photos/timeline`).

| Zoom | Groups by | Target row height (desktop / tablet / phone) | Gap | Corner radius | Header height (d / t / p) | Gap between groups |
|---|---|---|---|---|---|---|
| **Days** | calendar day | 208 / 176 / 120 px | 4 / 4 / 2 px | 4 px | 48 / 48 / 44 | 12 px + 6 |
| **Months** | calendar month | 128 / 112 / 80 px | 2 px | 2 px | 44 / 44 / 40 | 8 px |
| **Years** | calendar year | 72 / 64 / 48 px | 1 px | 0 | 44 / 44 / 40 | 8 px |

Algorithm (per group, content width `W` = container width minus the paddings above):

1. Add photos to the current row while `sum(aspect) * target + gap * (n - 1) < W`; when the row reaches `W` it is complete (`aspect = width / height`).
2. A complete row is scaled so it fills `W` exactly: `h = (W - gap * (n - 1)) / sum(aspect)`. Clamp `h` to at most `1.6 * target` (a lone panorama must not become a tower).
3. The **last row of a group** keeps the target height and is left-aligned when scaling it would exceed `1.35 * target`; otherwise it is justified like the others.
4. Rows are positioned absolutely (`left`, `top`, `width`, `height` in px). Each group is a header (absolute, `top = group.y`) followed by its rows. Bottom padding after the last group: 28 px (150 px on a phone to clear the zoom pill).
5. **Virtualization:** keep the DOM to the rows that intersect `[scrollTop - 0.75 viewport, scrollTop + 1.75 viewport]` (binary search on row `y`); recycle elements by photo id (do not rebuild on every scroll event; one `requestAnimationFrame` per frame). Target: 60 fps scrolling with 20,000 photos; at most about 400 live tiles. `contain: strict` on tiles, `will-change` only on the lightbox track.
6. Recompute on width change (ResizeObserver) and on zoom change; keep the **anchor**: before the change remember the first visible photo and its offset from the viewport top, afterwards set `scrollTop` so the same photo is at the same offset (clamped to >= 0).
7. Aspect ratio for HEIC/AVIF (no decoder): same box, placeholder tile (section 11).

**Thumbnails.** Request the server thumbnail size from the displayed height: row height <= 128 px → the small size (256 px long edge), <= 256 px → 512 px; at devicePixelRatio >= 2 use the next size up. The lightbox asks for the new large size (1600 px; 2400 px when `devicePixelRatio` >= 2 and the viewport is larger than 1600 px). Placeholder behind an unloaded tile: `--ph-load` (= `--surface-2`); the image fades in over `--d1` (.18 s, instant under reduced motion). Do not start requests for tiles while the scroll speed is above about 3 viewports per second; start them when it drops (the scrubber drag counts as fast scrolling); cancel requests for tiles that left the window. A failed thumbnail shows the neutral image tile used for HEIC without the "HEIC" word and keeps its box.

## 4. Sticky day / month / year headers

- One **sticky overlay** `.stick` at the top of the scroll area shows the header of the group that contains the top edge; it is not `position: sticky` because tiles are absolutely positioned and virtualized. The real in-flow header of the current group is hidden (`visibility: hidden`) while the overlay is up, so nothing doubles. When the next header is closer than the header height, the overlay is translated up by the difference (the "push" effect) and leaves **under** the toolbar, which has the higher layer (R-125, PH-18). The overlay is hidden at scroll position 0.
- Surface: `--hdr-glass` (light `rgba(251,251,253,.88)`, dark `rgba(0,0,0,.86)`), 20 px blur, bottom hairline `--line`. Glass is allowed here because it is a floating functional layer over content (HIG `materials.md`).
- Content: tick (24 px circle, hit area 44), title 17/600, count 13 px `--hdr-text-2` ("5 photos", "5 张照片", "5 張照片"). The tick is hidden at rest; it appears on header hover, keyboard focus, or while any selection exists, and the title slides 34 px inline-end to make room (`--d1`). That is how the title stays aligned with the photos' left edge at rest.
- Tick states (it is a `role=checkbox`): empty (2 px `--text-2` ring), mixed (accent fill + minus glyph, some photos of the group selected), checked (accent fill + check). Click toggles the whole group (all selected then clear, otherwise select all). Accessible name "Select all photos from {label}".
- **Labels** (use `Intl.DateTimeFormat` with the UI locale `en`, `zh-Hans-CN`, `zh-Hant-TW`):

| Zoom | en | 简体中文 | 繁體中文 |
|---|---|---|---|
| Days, today / yesterday | Today / Yesterday (`Intl.RelativeTimeFormat` numeric auto, first letter capitalised) | 今天 / 昨天 | 今天 / 昨天 |
| Days, this year | Tue, Nov 24 | 11月24日周二 | 11月24日 週二 |
| Days, other year | Tue, Nov 24, 2025 | 2025年11月24日周二 | 2025年11月24日 週二 |
| Months | November 2026 | 2026年11月 | 2026年11月 |
| Years | 2026 | 2026年 (use `Intl` `year: numeric` + the locale's suffix) | 2026年 |

Exact strings come from `Intl`; the mockup shows what Chrome produces. Count uses `ph.count_one/_other`.

## 5. Timeline scrubber

- Position: inline-end edge of the gallery; rail 28 px wide (24 px phone), vertical extent = gallery height minus 56 px top and 12 px bottom (phone: minus 8 px top and 120 px bottom). Hit area is 44 px wide for pointer and touch. It overlays the content; the 48 px desktop right padding keeps tiles clear of it, on the phone it overlays photos so labels sit on a pill.
- Marks: **year labels** (11/600 tabular, pill background `--hdr-glass`, text `--text`; never closer than 22 px to the previous label) at the position of the first group of each year; **month dots** (4 px, `--text-3`) at the first group of each month (not shown in Years zoom; never closer than 9 px). Position of a mark = `min(1, group.y / (totalHeight - viewportHeight)) * (railHeight - 8) + 4`.
- Thumb: 20 x 6 px pill `--accent-fill` with a 2 px `--bg` outline at the current scroll fraction (same formula); while dragging it is 20 x 10 px.
- **Bubble** while dragging: 36 px high pill `--glass-pop` + blur + `--sh-2`, 15/600, text = month and year of the group at the thumb ("November 2026", "2026年11月"), 36 px to the inline-start of the rail, vertically centred on the thumb. Fades in/out with `--d1`.
- Visibility: desktop: fades in (`--d2`) when the pointer is over the gallery or the rail has focus, and after any scroll for 1.4 s; touch: only while scrolling (1.4 s after the last scroll event) and while dragging; never visible when the whole stream fits the viewport.
- Dragging sets `scrollTop` directly (no animation); content below the viewport that has not loaded shows skeleton tiles (section 11) until its page arrives. Releasing keeps the position.
- Keyboard and AT: the rail is `role=slider`, `aria-orientation=vertical`, `aria-label` "Timeline", `aria-valuetext` = month and year, focusable; Arrow Up/Down move 4 % of the stream, Page Up/Down 12 %, Home/End jump to the newest/oldest. Screen readers get `aria-valuetext` changes only on commit (debounce 300 ms), not on every pixel.

## 6. Zoom levels

- **Days** (default) shows every day with its own header; **Months** a month at a time with smaller tiles; **Years** is the overview wall (about 7 to 12 tiles per desktop row). Choosing a level keeps the anchor (section 3.6). The change is a relayout with a 150 ms cross-fade of the tile layer (`--ease`); no animation under reduced motion.
- Controls: segmented control (desktop and tablet, toolbar) or pill (phone); **pinch** on touch (pinch in = closer level: Years → Months → Days; pinch out the other way; one step per gesture, threshold scale change 0.25, haptics not available on web); `Ctrl`/`Cmd` + mouse wheel (one step per 120 delta units, debounced 250 ms); keys `+` / `=` closer, `-` further when the gallery is focused. The choice is remembered per device (`ch.photos.zoom`).
- URL: `?zoom=months` is optional and not required; it is a preference.

## 7. Selection and the action bar

**Model.** Selection is a set of photo ids (not of rows; virtualization must not lose it) plus a flag `manual` that is on after the person taps **Select** with nothing selected yet.

| Input | Result |
|---|---|
| Pointer: hover a photo | tick circle appears top-start (24 px circle, 6 px inset, hit area 44 px: 10 px invisible extension), top scrim `linear-gradient(180deg, rgba(0,0,0,.28), transparent 38%)` so the tick reads on a bright photo |
| Click the tick | toggles that photo; with Shift: range from the last toggled photo (flat stream order) |
| Click the photo, nothing selected | opens the lightbox |
| Click a photo while something is selected | toggles it (Shift = range) |
| Touch: tap | opens the lightbox (nothing selected) or toggles (selection active) |
| Touch: touch-and-hold 450 ms (movement < 8 px) | starts selection with that photo; the OS context menu is suppressed on the tile (`-webkit-touch-callout: none`) |
| Toolbar **Select** (all sizes) | enters selection mode with nothing selected (ticks visible on every tile, title "Select"); Done leaves it |
| Header tick | the whole day, month or year (section 4) |
| Keyboard | arrows move focus; Space toggles; Shift+arrows extend; Cmd/Ctrl+A selects the loaded groups only (selecting the whole stream is a P2, see open question 4); Esc clears |
| Drag-to-select (touch: after the long press, drag across tiles; pointer: rubber band) | P2, not drawn |

**Visual state of a selected tile.** Scale .88 (`--d1`, `--ease`; static under reduced motion), radius 10 px, 24 px tick filled `--accent-fill` with a white 2 px ring and a white check (white on `#0a84ff` 3.65:1, graphic >= 3:1; `#0071e3` in light has 4.70:1). Unselected tick in selection mode: `rgba(0,0,0,.5)` disc with a white 2 px ring (ring against the disc 3.95:1 even over a white photo). Selection never changes layout; only the scaled tile shrinks inside its box.

**Action bar.**
- Desktop and tablet: the toolbar is replaced (accent tint over `--bg`, no blur): close button (deselect, 36 px), "{n} selected" 17/600 (live region, polite), then text-and-icon actions 36 px high (`.abtn`): **Download**, **Share**, **Show in Folder**, **Move to Trash** (destructive colour `--err`). Share and Show in Folder are **disabled** (opacity .45, not hidden) unless exactly one photo is selected, so the buttons keep their positions (differs from Drive, where Share is hidden: in Photos the set is only four actions and stable positions win).
- Phone: toolbar shows "{n} selected" and **Done**; the actions float above the tab bar in a glass bar (left/right 12 px, 6 px padding, 22 px radius, `--glass-pop`, `--sh-3`) with four 52 px-high buttons (22 px icon over an 11 px label): Share, Download, Show in Folder, Move to Trash. The zoom pill is hidden while it is up.
- **Download:** one photo = direct file download; several = the batch download (ZIP) of R-010 with the same dialog; sizes come from `size_bytes`. **Share:** the existing share dialog for one image file (R-011). **Move to Trash:** no confirmation; toast "{n} photos moved to Trash" with **Undo** (4.5 s, `role=status`, bottom centre; above the zoom pill on phone); the tiles leave and the rows reflow. **Show in Folder:** section 1.
- Esc, or Done, clears the selection and the mode.

## 8. Lightbox (opens over the gallery)

**Update 2026-12-06 (R-087, R-089).** On desktop and tablet the lightbox is the same layer as the file preview (`app-spec.md` 13.4): margin, blurred dimmed backdrop, a click on the backdrop closes it, a drag that starts inside never does; phone stays edge to edge (swipe down closes). Empty-space clicks in the gallery clear the selection (`app-spec.md` 13.3). Long-press on touch opens the photo's menu whose first row is *Select* (one meaning everywhere); this replaces the long-press-starts-selection row in section 7 pending the owner's answer (audit question 2).

Route `/photos/:id` (the photo id; closing returns to `/photos` at the same scroll and focuses the tile). It is the existing preview layer (`.pv`, section 19 of system.md) with a photo stream, **not** the folder gallery: the previous/next photo is the previous/next photo **of the view it was opened from, in that view's order** (the library newest first across days, months and folders; an album in album order), loaded in pages as needed (preload the next and the previous two; 10 at most decoded). The **strip** along the bottom shows the same photos in the same order (section 8.1).

| Part | Desktop and tablet | Phone |
|---|---|---|
| Surface | `#000` full stage, fades in `--d2` | same |
| Top bar | 72 px min, gradient `rgba(0,0,0,.68)` to transparent; close (X, 44 px); **date taken** 15/600 white (full date, `dateStyle: full`) over **file name** 13 px `rgba(255,255,255,.72)` (ellipsis, full name in `title`); right: Info, Share, Download, Show in Folder, Move to Trash (icon buttons 44 px, labels as `aria-label` and `title`) | close is a back chevron; date + name; one **More** button whose menu holds Show in Folder |
| Strip | 84 px along the bottom, section 8.1 | 64 px above the bottom bar |
| Bottom bar | none | four 56 x 52 px icon buttons on a bottom gradient: Share, Download, Info, Move to Trash (red `#ff8a7a`, 8.4:1 on black); safe-area padding 28 px |
| Arrows | two 48 px glass-dark circles, 16 px from the edges (the next arrow shifts left by the info panel width), appear on hover/focus (`--d1`), hidden at the stream ends | none (swipe) |
| Image | `contain`, never cropped, never upscaled beyond 1:1 of the large thumbnail; max box = stage minus 80 px each side, **16 px while the stage is narrower than 600 px** (Info open on a tablet or a phone held sideways; the arrows then lie over the photo); vertical: section 8.1 | full width |
| Info | 320 px right panel (`rgba(34,34,36,.88)` + 24 px blur, left hairline), the image area shrinks by 320 px; contents: Date taken (+ source line "From the camera's data" / "From the file's modified date" / "From the upload date" from `taken_source`), Name, Folder (path), Dimensions (`w × h · n.n MP`), Size; opens with a 24 px slide + fade (`--d2`) | bottom sheet (up to 62 % high, 20 px top radius, grabber 36 x 5 px) rising 40 px, over the strip and the bottom bar; closes with its own X (44 px, top end, `preview.close`), Esc, or a tap on the photo above it |

**Gestures (touch).** The image track follows the finger 1:1 horizontally. Release: commit to the neighbour when `|dx| > 25 %` of the width **or** velocity `> 0.5 px/ms`; the track then travels the remaining distance in 350 ms (`--ease`); otherwise it springs back in 350 ms (`--ease-spring`). At the first or last photo the drag has 25 % resistance. A vertical drag (axis decided after 8 px of movement) moves the photo down and scales it to 0.75 at 400 px while the backdrop fades; release past 120 px closes with the gallery tile as the landing spot, otherwise it springs back. Pinch/double-tap zoom is a P2 (not drawn); when added, a zoomed photo disables horizontal swipe until it is back at fit.

**Keyboard.** Left / Right previous / next, Esc closes (closes the info panel first), `I` toggles info, Delete or Backspace moves to Trash (toast with Undo; the stream moves to the next photo, or the previous at the end), Home / End are not used. The keys do the same with focus in the strip. Focus is trapped in the dialog, starts on the layer, and returns to the gallery tile on close.

**Trash from the lightbox** removes the photo and shows the next one without closing, with the same Undo toast.

**HEIC / AVIF (no decoder yet):** a centred card in place of the image: 72 px tile with the image glyph, title "This photo can't be shown yet" 22/700, text "HEIC pictures aren't supported in the browser. Download {name} to open it on your device.", primary button **Download ({size})**. The Info panel and the rest of the bar work as usual. In the gallery the same photo is a neutral tile with the image glyph and the word "HEIC" (12/600 `--text-2`).

**Offline:** an already loaded photo keeps showing; one that is not cached shows its thumbnail if cached with the status pill "Offline. The full-size photo isn't available." (13 px on `rgba(34,34,36,.88)`, bottom centre).

**Loading:** show the already cached gallery thumbnail immediately, scaled to the large box, and cross-fade the large image over it (`--d1`) when it has decoded (`img.decode()`); no spinner unless it takes longer than 800 ms (then a 24 px spinner at the centre). A failed large image shows the thumbnail and the error pill "Can't load the full-size photo" (add to glossary if the backend gives no larger size).

### 8.1 Strip (R-124)

Mockup: `design/mockups/media/lightbox-strip.html` (open from disk; click, scroll, arrow keys, `i`, Delete; the *Review* bar at the top changes view and language).

**What it holds.** Exactly the photos of the view the lightbox was opened from, in the order that view shows them:

| Opened from | Strip |
|---|---|
| Timeline (Days, Months, Years) | the library, newest first |
| Album | the album, in album order |
| Smart album, camera, On This Day and other filtered views, Favorites, Hidden | that view's photos, newest first |
| By Place | section by section as on screen, No Location last |
| Map | the photos of the grid's area, in grid order |

Newest first means left = newer, the same direction as the arrows and the swipe. A photo opened from the place card stays in the current strip if it belongs to it; otherwise the lightbox moves to the library and the strip with it. **One photo: no strip**, and the lightbox keeps its layout without one (photo box: stage minus 130 px, phone 190 px).

**Sizes.** The strip lies on the stage's plain black, never over the photo, so it needs no gradient or blur. Three layouts, chosen by the space available:

| | Desktop and tablet (width >= 700, height >= 500) | Phone (width < 700, height >= 500) | Short (height < 500, any width: a phone held sideways) |
|---|---|---|---|
| Layer | margins as in `app-spec.md` 13.4 | edge to edge | edge to edge |
| Controls | top bar 72 px | top bar 72 px, bottom bar 88 px | top bar 56 px with the desktop buttons; **no** bottom bar |
| Strip | bottom 0, height **84** | bottom 88 (on the bar), height **64** | bottom 0, height **56** |
| Picture, gap | 56 px square, 8 px | 48 px, 8 px | 44 px, 8 px |
| Photo box, vertical | 72 px above, 84 + 12 px below: **stage minus 168** | 72 above, 152 + 8 below: **stage minus 232** | 56 above, 56 + 8 below: **stage minus 120** |
| Info | panel 320 px on the right | sheet | panel 320 px on the right |

- Pictures: centred in the strip's height, `object-fit: cover`, radius 8, `thumbnailUrl(id, 256)`. Padding at the two ends: 16 px, or the safe-area inset if larger. No scrollbar. A 24 px fade (mask) on a side that has more photos; no fade at an end.
- The photo is centred in its box, not in the stage. Arrows centre on the photo: `top: calc(50% - 12px)`, short `calc(50% - 4px)`.
- **Current photo:** full opacity and a 2 px white ring with a 2 px black gap (`box-shadow: 0 0 0 2px #000, 0 0 0 4px #fff`), no change of size. The others have opacity .55, .85 on hover, 1 on keyboard focus. Every picture has a 1 px inner hairline `rgba(255,255,255,.3)`, so a black photo does not vanish on the black strip. The ring always borders black, so it is 21:1 over any photo, also a white or a black one. The Drive strip and the public folder strip use this same ring instead of the scaled picture (in Drive the ring's outer side is `#0b0b0d`, 19.6:1).
- **Info open.** Desktop, tablet and short: the strip ends where the panel begins (`right: 320px`, moving with the stage in `--d2`) and centres the current photo again. The top bar stays **above** the panel (whose content starts and scrolls below it), so Info, Trash and More remain in reach while it is open. Phone: the sheet lies over the strip and the bottom bar; both are `inert` until it closes. The strip still follows if the photo changes meanwhile.
- **Place card** (`photos-map-spec.md` 12.6): on desktop it ends 14 px above the strip, `max-height: calc(100% - 56px - 84px - 14px)` (short: 56 in place of 84), and scrolls inside. On phone it is a sheet over everything.
- **Status pill:** 12 px above the strip: bottom 96, phone 164, short 68. Without a strip: 24, phone 96. Toasts (Undo) while the lightbox is open sit at the same height, not over the strip or the bottom bar; with the pill showing too, the toast goes above it.

**Choosing a photo.** A click or tap opens that photo at once (no slide through the ones between) and centres it. Pressing the current photo only centres it. The strip has no selection, no menu and no dragging: it is a way to move, not a list to work on (long-press shows nothing; `-webkit-touch-callout: none`).

**Scrolling it.**
- A finger or a trackpad scrolls it sideways natively, with momentum. A mouse wheel (vertical) over the strip scrolls it sideways too. **Scrolling never changes the photo.**
- The strip is a sibling of the stage, not inside it, with `overflow-x: auto; touch-action: pan-x; overscroll-behavior: contain`. A drag that starts on the strip therefore never swipes the photo, never closes the viewer and never goes back a page; a vertical drag on it does nothing. A drag that starts on the photo never scrolls the strip. While a photo is dragged down it passes behind the strip.
- **It centres the current photo** when the lightbox opens (already in place on the first frame), whenever the open photo changes for any reason (click, arrow, key, swipe once it has landed, place card, Trash, Hide, removed elsewhere), and when its width changes. It does **not** return by itself after the person has scrolled it away; the next change of photo brings it back. A change that arrives from elsewhere while a finger is on the strip waits until the finger lifts.
- Centring is a smooth scroll (`--d2`, `--ease`) if the distance is at most one strip width, otherwise a jump. A new target replaces a running one, so holding an arrow key does not queue movement.
- **Ends:** it stops at the first and the last photo; no wrap, no empty space. Near an end the current photo moves out of the centre towards the edge. A row shorter than the strip is centred.

**Loading (thousands of photos).** The number of photos per day (or place section) is known from the timeline, so every photo has a fixed slot (64 px, phone 56, short 52) from the start, and the scroll length is right before anything is loaded.
- A slot whose photo is not loaded is a flat square `rgba(255,255,255,.12)`: no shimmer, not a button, hidden from screen readers. It turns into the picture in place (`--d1` fade); nothing shifts.
- Only the slots in view plus one strip width on each side are in the page (75 at most on the widest layer). Pictures for these slots only.
- Request the days of those slots when the open photo changes, and 150 ms after scrolling stops; flying past days does not request them. Neighbours of the open photo come first.
- If a loaded day has more or fewer photos than announced, or photos arrive or leave to the left, correct `scrollLeft` by the same amount so the pictures in view stay still.
- Target: 20,000 photos open as fast as 20, and the strip scrolls at 60 fps.

**When a photo leaves the view** (Trash, Hide, favourite removed in Favorites, removed from this album, removed elsewhere): the lightbox moves to the next photo, or the previous one at the end, as before. Its slot closes without animation and the next photo stands in its place, so the strip does not jump. When one photo is left the strip goes away and the photo takes the room; when none is left the lightbox closes. **Undo** puts the picture back in its slot and keeps the photo that is open now. A photo that stays in the view (hidden inside a manual album) stays in the strip.

**No picture.** A photo without a decodable picture, or whose small picture fails to load, is a `rgba(255,255,255,.12)` square with the image glyph (22 px, `rgba(255,255,255,.72)`, 9.1:1). It is a normal button and opens the card described under HEIC / AVIF.

**Offline.** Loaded photos stay usable (small picture from the cache, otherwise the glyph square). Slots that were not loaded stay flat and load when the connection returns. The strip shows no message; the pill speaks for the open photo.

**Keyboard and screen reader.**
- Tab order: top bar, previous, next, **strip (one stop: the current photo)**, phone bottom bar, info panel, place card. In the strip Left / Right change the photo as everywhere else and focus moves with the current picture; opening a photo by click does the same. Elsewhere focus stays where it is. The focus trap must skip `tabindex="-1"`. If the current picture is scrolled away, Tab into the strip brings it back.
- Focus ring: 3 px `#64b5ff` just outside the white ring (`outline-offset: 4px`, picture raised above its neighbours; short layout: `outline-offset: 0`).
- Markup: `role="list"` named `lb.strip`; each photo a `role="listitem"` with `aria-posinset` / `aria-setsize` (position in the whole view, not in the rendered part) **around** a `<button>` named "{file name}, {long date}" with `aria-current="true"` on the open one. The role must not sit on the button itself (the Drive strip does this today; a screen reader then no longer says it is a button).
- The date and name in the top bar are `aria-live="polite"` and carry a visually hidden `preview.n_of_m`. The strip itself announces nothing.

**Reduce Motion.** Centring jumps; ring, opacity and picture fades are off. Finger and wheel scrolling stay.

## 9. States

| State | What the person sees |
|---|---|
| **Loading** | skeleton with the same footprint as the real layout at the current zoom: three or four group headers (18 px tall, 120 / 180 px wide blocks, 6 px radius) and justified rows of `--surface-2` blocks with varying aspect ratios; shimmer 1.4 s (`--surface-3` highlight), `aria-busy=true` on the list and a visually hidden "Loading photos" status. Scrubber and Select are not shown. Under reduced motion the shimmer is off (flat blocks) |
| **Empty** | centred state: 96 px tile (blue tint, image glyph), "No Photos Yet", "Pictures from all of your folders appear here. Upload photos, or add pictures to any folder.", one primary button **Upload Photos**; the toolbar shows only the title and Upload |
| **Error** | amber state tile with an alert glyph, "Can't Load Photos", "Cloud Home didn't answer. Check that the drive is connected, then try again.", **Try Again** (re-runs the request; goes to Loading then Populated) |
| **Offline** | amber strip under the toolbar "You're offline. Showing the photos already loaded." (13/500, `--warn` on `--warn-bg`, 6.20:1); the cached part of the stream stays scrollable; Upload is disabled; skeleton tiles for pages that are not cached; the lightbox uses the offline pill |
| **Populated** | section 2 to 8 |
| **Drag over** | a dashed overlay 12 px inside the gallery (2 px `--accent-fill`, 24 px radius, `--accent-tint` fill, 6 px blur behind), 44 px upload glyph that bobs 6 px (1.6 s alternate), "Drop photos to upload" 21/600, "They will be added to the Photos folder." Non-image files in the drag: a warning chip in the overlay "Only pictures can be added in Photos. Other files were skipped." (images upload, the rest are ignored; the Drive file browser is the place for other files). Overlay is removed on leave, drop or Esc (count `dragenter` / `dragleave` as in app-spec section 4); the upload panel of R-008 shows the progress |
| **Live upload** | an image uploaded elsewhere (SSE `file.created` with an image MIME type, or the Photos upload) appears at the top. If the gallery is at the top (`scrollTop < 40`) the tile is inserted and the rows below slide in `--d2`, with a 1 s accent ring on the new tile (`--accent-fill`, 4 px, fading). If the person has scrolled away the layout does **not** move; a pill at the top centre appears ("1 new photo", `--glass-pop`, accent text, up arrow) and, when pressed, scrolls to the top and inserts. A deleted/trashed photo (SSE) disappears and the rows reflow; the same if it is open in the lightbox (the lightbox moves to the neighbour and shows "This photo was removed" for 3 s) |
| **Partial / filtered by hide** | photos in a folder hidden from Photos (R-078) never appear; no UI element is needed beyond the folder switch (Drive) |

## 10. Tokens

All app tokens apply (system.md section 14). Added in `media.css`:

| Token | Light | Dark | Use and contrast |
|---|---|---|---|
| `--seg-track` / `--seg-thumb` | rgba(120,120,128,.16) / #fff | rgba(118,118,128,.28) / #636366 | mode switch and zoom segmented control; selected label `--text` on thumb 16.1:1 (light), 5.2:1 (dark) |
| `--hdr-glass` | rgba(251,251,253,.88) | rgba(0,0,0,.86) | sticky header; worst case over a black (light) or white (dark) photo gives #dddddf / #242424 |
| `--hdr-text-2` | #55555a | #c7c7cc | count text on the header: 5.46:1 over the worst light case (the ordinary `--text-2` #6e6e73 would be 3.74:1, so it is not used there), 9.2:1 dark |
| `--tick-bg` / `--tick-ring` | rgba(0,0,0,.5) / #fff | same | tick over any photo: ring vs disc 3.95:1 on a white photo |
| `--ph-load` | `--surface-2` | `--surface-2` | thumbnail placeholder |
| Lightbox | `#000`, text `#fff`, secondary `rgba(255,255,255,.72)` (>= 6.5:1 on the glass panel), accent `#64b5ff` (7.3:1), panel `rgba(34,34,36,.88)` | same (the lightbox is dark in both themes) | |

Type in this feature: header title 17/600 (-0.02em), count 13/400, toolbar title 17/600 (22/700 phone), bubble 15/600, scrubber labels 11/600 tabular (the smallest text; 11 px is the project minimum), lightbox date 15/600, name 13/400, info rows 15/400 with 12.5/500 labels. Chinese text uses the `lang`-selected font and `line-height` 1.6 in paragraphs; header text stays single line with ellipsis.

## 11. Motion

| What | Duration / curve | Reduced motion |
|---|---|---|
| Tick fade, selected scale, header title slide | `--d1` (.18 s) `--ease` | instant (selected tile still scaled: it is state, not animation) |
| Scrubber show / hide, thumbnail fade-in | `--d2` / `--d1` | instant |
| Zoom relayout cross-fade | 150 ms `--ease` | none |
| New-photo insert (rows slide) | `--d2` `--ease`; ring fade 1 s | none; the ring stays 1 s as a static highlight |
| Lightbox open | opacity `--d2` (the shared-element grow from the tile is a P2) | instant |
| Swipe commit / spring back | 350 ms `--ease` / `--ease-spring` | commit and back are instant; finger tracking still works |
| Strip centring | `--d2` `--ease` within one width, else a jump | always a jump |
| Info panel | 24 px slide + fade `--d2` (sheet 40 px) | fade only, instant |
| Skeleton shimmer | 1.4 s loop | off (flat) |
| Drop overlay icon bob | 1.6 s alternate | off |
| Toast / pill | slide 10 px `--d2` | fade only |

`prefers-reduced-transparency`: `--glass`, `--glass-pop`, `--hdr-glass` become opaque `--bg`/`--surface`, blur off. `prefers-contrast: more`: `--text-2`/`--hdr-text-2` darken, hairlines 40 %. Nothing animates on scroll.

## 12. Accessibility

- Gallery is a `listbox` of `option`s (`aria-selected`), roving tabindex (one tile has `tabindex=0`); tile name "{file name}, {long date}". The tick is a button named "Select {file name}" with `tabindex=-1` (keyboard users use Space on the tile); the header tick is a checkbox. Focus ring 3 px `--focus` inset -3 px on tiles (inside, so the neighbouring tile does not clip it).
- Keyboard map: Arrow keys move focus by tile (Up/Down choose the tile in the adjacent row with the nearest centre), Home/End first/last, Page Up/Down by a viewport, Enter opens, Space toggles, Shift+Arrow/Space extends, Esc clears, `+` / `-` zoom, Tab leaves the gallery (toolbar -> gallery -> scrubber). Focus survives virtualization: the focused tile is kept in the window.
- Live regions: "{n} selected" (polite), toasts (`role=status`), new-photo pill (`role=status`), "Loading photos". The scrubber announces month and year on commit only.
- Targets: 44 px minimum on touch and coarse pointers (ticks, scrubber, tab bar, zoom pill, lightbox buttons); 36 px on desktop for toolbar controls; the tick is 24 px visually with a 44 px hit area.
- Color is never the only signal: selection = scale + tick glyph + count; offline = icon + sentence; destructive = icon + word.
- Text 200 %: the toolbar wraps its title and range; the zoom control stays visible (tablet/desktop: the range text is dropped first). Tab labels may wrap to two lines.

## 13. Strings and languages

Table G of `design/glossary.md`. Rules: plural with `Intl.PluralRules` (English `one`/`other`; Chinese has one form); numbers with `toLocaleString` for the UI locale; dates as in section 4. Longest strings checked in the mockup at 390 px in all three languages: `ph.empty_text`, `ph.error_text`, `lb.heic_text` (with a 130-character file name), `ph.drop_reject`, `ph.show_in_folder` in the phone action bar (labels may wrap to two lines at 11 px, the bar grows to 64 px), the file name "Autumn walk with a very long descriptive file name …" in the lightbox top bar (ellipsis) and info panel (wraps with `overflow-wrap: anywhere`). Chinese strings are not shorter than English in the action bar (在資料夾中顯示, 移至垃圾桶).

## 14. Responsive summary

| | Desktop >= 1100 | Tablet 700-1099 | Phone < 700 |
|---|---|---|---|
| Shell | 248 px sidebar with mode switch | 76 px rail with stacked mode switch | 5-tab bar, mode via tab |
| Row target (Days / Months / Years) | 208 / 128 / 72 | 176 / 112 / 64 | 120 / 80 / 48 |
| Zoom control | toolbar | toolbar | floating pill |
| Selection actions | toolbar | toolbar | floating glass bar |
| Lightbox actions | top bar | top bar | bottom bar + More (held sideways: top bar, section 8.1) |
| Lightbox strip | 84 px, pictures 56 px | same | 64 px, pictures 48 px; sideways 56 / 44 |
| Info | right panel | right panel | bottom sheet |
| Scrubber | 28 px, hover/scroll | same | 24 px, scroll/drag |

## 15. Data and backend assumptions (gaps if `/docs` lacks them)

`GET /photos` per R-077 provides `id`, `name`, folder path, `width`, `height`, `taken_at`, `size_bytes`, cursor pagination. The design also needs, and R-077 does not yet list:

1. **A timeline index**: `GET /photos/timeline` returning day buckets for the whole library, `[{ "date": "2026-11-28", "count": 5 }]` (about 365 rows per year, a few KB) so the client can compute the **total scroll height**, the scrubber marks, the header counts and "jump far" **without loading the pages in between**; then load photos for the visible range with `from`/`to` (R-077 already has these filters) and fetch the page by date. Without it the scrubber can only jump within what has been loaded. Respect the same `folder` filter and the hidden-folder rule.
2. **`taken_source`** (`exif` | `modified` | `uploaded`) per photo for the Info panel (nice to have; the panel hides the source line if absent).
3. **`mime_type`** per photo (to tell HEIC/AVIF without a decoder), and a **large thumbnail size** (1600 px, optionally 2400 px) on the existing thumbnail endpoint (R-077 says "add a larger size").
4. **`total`** count (optional; not displayed in this design).
5. **Dominant colour** per photo (optional `color`, 6 hex digits) to tint the placeholder; the design works without it (`--surface-2`).
6. **SSE** events for image create, delete/trash and restore (R-077 "Live"); the event carries the photo id and, for created, the item so the client need not refetch.
7. **Upload destination**: an upload made in Photos goes to the root `Photos` folder (R-078); the UI needs its folder id (`GET /files` root listing is enough).
8. **Show in Folder** needs the parent folder id (`folder_id`) in each photo item, not only the path text.

## 16. Done-when checklist for the frontend

- Layout numbers of section 3 reproduced; resizing a window to 390, 834 and 1280 px keeps the anchor and no horizontal scroll.
- 2,000 and 20,000 generated photos: scroll at 60 fps, live tiles <= 400, no layout shift while thumbnails load.
- Selection survives scrolling out of the virtual window; Shift range works across group boundaries; day tick shows mixed state.
- Lightbox swipe thresholds (25 % or 0.5 px/ms, vertical 120 px), keyboard, trash with Undo, HEIC card, offline pill.
- Strip (section 8.1) at 1280, 834, 390 and 844 x 390 px: right photos and order from an album, the timeline and a filtered view; scrolling it changes nothing; swiping on it neither changes nor closes the photo; Trash and Undo do not make it jump; 20,000 photos keep at most 75 slots in the page.
- Light and dark, English / 简体中文 / 繁體中文, `prefers-reduced-motion` (no shimmer, no bob, no slide), `prefers-reduced-transparency`, keyboard-only walkthrough.

## 17. Open questions for the owner

Open questions moved to `plan/questions/R077-designer.md` (Q-R077-designer-1, 2). Settled: the mode names "Drive | Photos" and the phone tab (R-077, R-078).
