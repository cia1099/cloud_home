# Photo collections: design spec (R-078)

For the frontend engineer. Read with `design/photos-spec.md` (gallery, lightbox, navigation), `design/system.md` Part 2 (tokens) and `design/glossary.md` table G + G2 (strings; same keys as `design/mockups/media/assets/i18n.js`).

**Mockup:** `design/mockups/media/collections.html` (Albums, Explore, Library pages, Drive folder switch, Settings). Open from disk or `cd design/mockups/media && python3 -m http.server 8091`. The **Review** tab on the right edge switches Screen, State (populated, loading, empty, error, offline), Overlay, language (English / 简体中文 / 繁體中文), appearance, device (Window / Phone 390 / Tablet 834) and reduced motion. URL: `?view=albums|album|album-smart|explore|cat|favorites|hidden|library|duplicates|largest|folder|settings&state=&ov=&lang=&theme=&dev=&rm=1`. `photos.html` links into it from Albums, Explore, Library and the new Duplicates / Largest sidebar items. Renderer (`assets/collections.js`) is throw-away; port the numbers here, the tokens in `assets/collections.css` and the strings.

**Thesis.** Collections are the same calm wall as Photos, organised by shortcuts. An album is a stack of prints (cover with two faint layers behind it), never a folder: the copy says so ("your files never move"). Remembered by: the stacked album cover, the heart that is the only pink in the product, and a duplicates screen that shows you every copy and never moves anything until you say so.

## 1. Routes and navigation

| Route | Screen | Sidebar / tab |
|---|---|---|
| `/photos/albums` | Album grid (manual + smart) | Albums |
| `/photos/albums/:id` | Album detail (manual or smart) | Albums |
| `/photos/explore` | Explore | Explore |
| `/photos/explore/:kind/:name` | Filtered wall; `kind` = `category` `place` `camera` `folder`; `name` url-encoded (folder: path, empty = top level) | Explore |
| `/photos/library` | Phone list of the entries below (desktop redirects to favorites) | Library tab |
| `/photos/library/favorites`, `/photos/library/hidden` | Favorites, Hidden | Library group |
| `/photos/library/duplicates`, `/photos/library/largest` | Cleanup | Library group (new, extends photos-spec section 1) |
| `/settings#photos` | Photos section of Settings (Drive mode) | Settings; also "Photos Settings" in the Photos sidebar (bottom, under Library) and a row in the phone Library list |

- Desktop sidebar Photos mode: Photos, Albums, Explore, group **Library** (Favorites, Hidden, Duplicates, Largest Photos), then a plain **Photos Settings** item. Tablet rail: same items, 10.5 px labels. Phone tab bar is unchanged (Photos, Albums, Explore, Library, Drive); Library opens the grouped list (section 8).
- Detail pages show a text back button (`.crumb`, 36 px high, 44 on phone, chevron + parent title) in the toolbar instead of a title. Albums detail and Explore detail always; Favorites, Hidden, Duplicates, Largest only on phone (they are top-level on desktop).
- Selection mode, lightbox, the "moved to Trash" toast and Show in Folder are exactly as in `photos-spec.md`; the actions below are added to them.

## 2. Album grid (`/photos/albums`)

- Toolbar 56 px: title "Albums", right: primary button **New** (plus icon + chevron, `aria-haspopup=menu`) opening a menu: *New Album…*, *New Smart Album…*. Phone: 22 px large title under the bar (28/700) and a 44 px plus icon button.
- Body sections **My Albums** and **Smart Albums** (section header 21/700, `-0.02em`; omitted when empty). Sort: API order (newest first). Album order is not user-editable (see backend gaps).
- **AlbumCard** (`.acard`): square cover radius 14, `--line` hairline + `0 1px 3px rgba(0,0,0,.08)`; two layers behind (`--stack-1`, `--stack-2`, 14 px tall, inset 8 and 16 px) signal "collection". Name 15/600, 2 lines max, `overflow-wrap:anywhere` (very long and CJK names tested); count 13 `--text-2` ("86 photos"). Grid `repeat(auto-fill, minmax(196px,1fr))`, gap 26 / 20; tablet min 164, gap 24 / 16; phone 2 columns, gap 22 / 12, padding 16.
- Cover = the album's `cover` photo else the first photo (API). Empty album: `--surface-2` tile with a 40 px photo glyph in `--text-3`. Smart album: bottom-left badge pill (26 px, white 12/600 on `rgba(0,0,0,.55)` + 12 px blur, sliders glyph, "Smart Album"); contrast of white on the worst case (white photo) is 4.7:1.
- Hover: cover lifts 2 px, `--sh-2`, `--d2 --ease`; press scales .985. A 30 px (hit area 46) round "more" button appears top-right on hover/focus (always visible when `hover:none`): Rename, Edit Smart Album… (smart only), divider, Delete Album… (destructive).
- Create: **New Album…** opens an alert-style dialog (340 px): title, one text field (placeholder "Untitled Album", 40 px, 16 px text so iOS does not zoom), Cancel / Create (Create disabled until text). Empty submit shows an inline error (`al.name_required`, `aria-invalid`, `role=alert`). From a selection, the dialog adds "{n} selected photos will be added." and the new album is created with `POST /photos/albums` then `POST …/items`. On success: navigate to the new album.
- Rename: same dialog, prefilled, `PATCH`. Delete: alert, Cancel is the default (bold), "Delete Album" red; text states that photos stay. It is the only confirmation here because an album delete cannot be restored; hide, favorite, remove from album and trash use a toast with **Undo** instead (HIG `alerts.md`: avoid alerts for common, undoable actions).
- Undo of a delete is not offered (API has none): after delete show toast "Album “X” deleted".

## 3. Album detail (`/photos/albums/:id`)

- Header block (not sticky): title 34/700 (28 phone), subtitle "86 photos · Oct 12, 2026 – Nov 3, 2026" (`--text-2` 15; dates from `taken_at`; plus " · Updates itself" for smart albums).
- Toolbar (desktop/tablet): back, spacer, **Add Photos** (tint pill, manual only), **Arrange** (plain, manual with 2+ photos), **Select**, more (Rename, [Edit Smart Album…], Delete Album…). Tablet abtn labels collapse to icons with `aria-label`/`title`. Phone: back, plus, more; Select and Arrange move into the more menu.
- Wall: the gallery justified wall of `photos-spec.md` section 2 **without date headers** (manual albums are in album order). A favorited photo shows a 16 px white heart bottom-left, a hidden one a white eye-slash bottom-right (both with a 2 px drop shadow, `aria-label` carries the state); the cover photo shows a small "Cover" chip when it is not the first.
- **Add Photos**: opens the library as a multi-select sheet (desktop: 720 px dialog over the same wall; phone: tall sheet) titled "Add Photos to “X”", primary "Add {n} Photos". Photos already in the album are dimmed and not selectable. Result toast as in section 4.
- **Selection actions** (toolbar abtns, phone floatbar): Add to Album, Favorite, Hide, **Remove from Album** (manual only), Move to Trash. Remove = `DELETE …/items`, toast "{n} photos removed from “X”" + Undo (re-POST; the photos return to the end, not to their old positions: say so in a tooltip only if QA finds it confusing).
- **Make Album Cover**: photo more menu (lightbox and selection of one) → `PUT …/cover`; toast "Album cover updated". "Use First Photo as Cover" sends `null`.
- **Arrange** (manual albums): the wall switches to a uniform square grid (6 / 5 / 3 columns, gap 8 / 8 / 4), each tile shows a grip chip top-right and its position bottom-left; toolbar shows only **Done**; a hint bar explains mouse and keyboard. Mouse/touch: drag a tile (lifts to scale 1.04 + `--sh-3`), a 4 px accent insertion bar shows the drop edge, drop reorders in place with a 0.18 s ease. Keyboard: arrow keys move focus, **Space** picks up ("Picked up IMG_2041.jpg, position 3 of 40"), arrows move it (live region "Position 4 of 40"), Space drops ("Dropped at position 4"), Escape cancels. Persist on drop with `PUT …/order` sending the ids of all loaded photos in the new order (unsent photos keep their relative order after them). Reduced motion: no lift scale, instant move.
- **Smart album detail**: no Add/Arrange/Remove; the header shows an "Edit Smart Album…" tint button and the line "Smart albums fill themselves. To change what's in this one, edit its conditions." (API returns 400 on manual item changes, so those controls are absent, not disabled).
- Empty album: `This Album Is Empty` + Add Photos. Empty smart album: "No photos match yet. The album fills as photos arrive."

## 4. Add to Album picker (from selection and lightbox)

- Entry points: selection toolbar/floatbar "Add to Album"; lightbox top bar albums icon (24 px, `aria-label` "Add to Album"); lightbox and tile more menus do not duplicate it.
- **Desktop/tablet: popover** (`.pop`, 340 wide, max 480 high, radius 16, `--glass-pop` + 30 px blur, `--sh-3`, arrow at the trigger). **Phone: bottom sheet** at 62% height (medium detent), 36 × 5 grabber, radius 20 top, Close button, swipe to dismiss.
- Rows (min 56 px, 60 on phone): 40 px cover thumb radius 9, name 15/500 single line, `"{n} photos"` 12.5. First row is **New Album…** (accent-tint tile with plus) which opens the create dialog with the selection pre-counted. Only manual albums are listed (smart albums are not valid targets); footer note says so.
- Already contains all selected photos: row dimmed, check mark, "Already added", `aria-disabled`. Backend ignores duplicates, so a partial overlap just works.
- Success: close, toast "{n} photos added to “X”" + **Show Album** (uses the `changed` count of the response; `changed = 0` → toast "Already in “X”"). Failure: stay open, inline `role=alert` row "Couldn't add to the album. Try again." (no alert dialog).

## 5. Heart and Hide

- **Heart** (favorite). Lightbox: 44 px icon button in the top bar, `aria-pressed`, label "Favorite" / "Remove from Favorites"; pressed = filled heart in `--fav` (`#e5365f` light, `#ff6482` dark; 4.2:1 on white, 6.0:1 on `#1c1c1e`) with a 0.32 s spring pop (scale .7 → 1.22 → 1, `--ease-spring`; none under reduced motion). Pink is used for nothing else. Selection: "Favorite" / "Remove from Favorites" (Favorites page) acts on the whole selection; toast "{n} photos added to Favorites" + Undo. Wall: favorited photos carry the small white heart (not pink, so it reads on any photo). Keyboard: `F` toggles in the lightbox. `POST/DELETE /photos/favorites`.
- **Hide**. Lightbox more menu → Hide; selection → Hide (Unhide on the Hidden page). Toast "{n} photos hidden" + Undo. The photo leaves the wall (animate out 0.18 s) and appears in Library > Hidden and in manual albums that already contain it (with the eye-slash mark). `POST/DELETE /photos/hidden`. **Hidden is not a lock**: the Hidden page opens a permanent amber hint bar saying so ("They aren't locked: anyone signed in to your account can open this page."). Do not add a PIN or call it private; if the owner wants one it is a separate requirement.
- Favorites and Hidden pages: the ordinary wall (day headers as in `/photos`, zoom control reused), Select button, selection actions per section 3. Favorites empty: heart tile + "No Favorites Yet / Mark a photo with the heart and it will be kept here." Hidden empty: "Nothing Hidden".

## 6. Explore (`/photos/explore`)

- Sections in this order, each hidden when empty: **Categories**, **Places**, **Cameras**, **Folders**. Section header 21/700 + a plain "See All" (desktop shows one row of 6 tiles, 150 px min; categories always all). **Phone: horizontal rails** (scroll-snap proximity, tiles 148 square; categories 232 × 145; 12 px gap, bleed to the screen edge, no "See All").
- **ExploreTile** (`.xt`): cover as background, bottom scrim `linear-gradient(180deg, transparent 45%, rgba(0,0,0,.62))`, label 15/600 white (2 lines, 1 px text-shadow) and count 12.5 `rgba(255,255,255,.88)`; white text on the scrim is at least 5.9:1 over a white photo. Radius 14; hover lifts 2 px. Categories use 16:10, the rest 1:1.
- Category names and meaning (also shown as the page hint): On This Day (same date earlier years), Screenshots, Panoramas (aspect at least 2.5:1), Animated (GIF, animated WebP), Large Photos (10 MB or more). API gives `name` = `on_this_day|screenshots|panoramas|animated|large`.
- **Folders** use rows (40 px thumb, name, path as secondary line when nested, count, chevron) in a 300 px min multi-column list. `folder_id: null` = "Top level of Drive". Hidden folders never appear (API).
- Places note under the section: "Places are worked out on your Cloud Home from GPS data. Coordinates are never sent anywhere else." (12.5 `--text-2`). Place names come from the API as `City, CC` and are shown as is (not localized; see open question).
- **Filtered page** (`/photos/explore/:kind/:name`): back "Explore", title 34/700, hint line + count, tint button **Save as Smart Album…** (opens the smart editor prefilled with this filter), then the justified wall with day headers (`GET /photos?category|camera|place|folder=`). Selection works as everywhere.
- Scanning: extended metadata fills lazily. While the backend is still reading, show the info strip "Still reading details from your photos. Cameras and places appear as they're found." (needs a backend flag, see gaps).

## 7. Smart albums and the saved filter editor

- Creation: Albums > New > **New Smart Album…**, or **Save as Smart Album…** on an Explore page. Edit: album more menu or the button in the album header → **Edit Smart Album…**. Same form for both.
- Form (`.form-dlg`): desktop modal 520 wide, max height 100% − 32, radius 20, `--bg`; phone: tall sheet (full height − 28 px, grabber). Header 52 px: Cancel (plain) · title · **Save** (plain, 600; disabled until a name and at least one condition exist and dates are valid). Body: lead sentence, **Name** field, grouped list **Conditions** (inset grouped card `--surface`, rows min 48):

| Row | Control | API field |
|---|---|---|
| Date | two native date inputs, Start and End (34 px, `aria-label`) | `from`, `to` (`YYYY-MM-DD`) |
| Camera | select, first option "Any" | `camera` |
| Place | select | `place` |
| Category | select | `category` |
| Folder | select + "Includes subfolders." | `folder` (id) |
| Favorites only | switch | `favorite: true` |

- Options come from `GET /photos/explore` (cameras, places, folders, categories). A filter value that no longer exists in Explore (for example the last photo of a camera was deleted) stays selectable as its saved text, marked in the select with no extra styling.
- Validation is live and inline: none chosen → "Choose at least one condition." (shown after the first interaction; initially only the disabled Save), end before start → "The end date is before the start date." (`role=alert`).
- **Live preview** under the list (`aria-live=polite`): "58 photos match" and a strip of six 56 px thumbs, or "No photos match yet. The album fills as photos arrive." Uses `GET /photos?<filters>&limit=6` (count is a backend gap).
- A saved smart album shows in the grid with the Smart badge and is read-only in membership.

## 8. Library list, Duplicates, Largest

**Library list** (phone tab; also `/photos/library` on tablet): inset-grouped list, row 54 px, 30 px rounded-square glyph in `--accent-fill` (white glyph), label 16, count `--text-2`, chevron `--text-3`. Groups: [Favorites, Hidden], label "Clean Up" [Duplicates, Largest Photos], [Photos Settings].

**Duplicates** (`/photos/library/duplicates`, `GET /photos/duplicates`):
- Lead "Exact copies, matched by content. Nothing is moved until you confirm." and a summary line "4 groups · 36.4 MB can be freed" (`aria-live`). Toolbar tint button **Clean Up All…** (desktop; on phone it sits under the summary).
- One card per group (`.dgroup`, `--surface`, radius 18, padding 16): heading "3 identical photos · 4.2 MB each", button **Move 2 Others to Trash…**, then `radiogroup` "Keep" of option tiles (168 min, 2 columns on phone): 4:3 thumb, name 13.5/600, folder + date 12. Default keep = the first item (API: earliest taken first, tagged **Oldest**). Selected tile has a 3 px accent ring and a filled tick (not colour alone); `role=radio`, arrow keys move, label "Keep {name}".
- **Confirmation (always, never automatic):** alert "Move 2 duplicates to Trash?" / "“IMG_2041.jpg” stays in your library. The others go to the Trash, where you can restore them for 7 days. They also leave their albums until restored." Buttons: Cancel (default) and red **Move to Trash** (stacked on phone). **Clean Up All…** shows "{g} groups. One photo is kept in each group. The {n} others go to the Trash…" using each group's current Keep choice.
- Execution: `DELETE /files/:id` per photo, 4 in parallel, the toast shows "Moving {done} of {total} to Trash…" for more than 5 photos. Result toast "{n} photos moved to Trash. {size} will be freed when the Trash is emptied." + Undo (restore with `POST /trash/:id/restore`). Partial failure → "Some photos couldn't be moved. Try again." and the remaining groups stay.
- Cap note when 200 groups come back: "Showing the 200 groups that free the most space." Empty: "No Duplicates / Every photo in your library is unique."

**Largest Photos** (`GET /photos/largest?limit=`): list rows 72 px: 56 px thumb radius 10, name 15/600 (truncate), "folder · date" 13, a 4 px size bar (relative to the largest row, `--accent-tint-2` track, `--accent-fill` bar; decorative, `aria-hidden`), size 16/600 tabular right-aligned, more button (Show in Folder, Download, Move to Trash). 12 rows at first, **Show More** adds 12 up to 50, then 200.

## 9. Drive: "Hide from Photos" per folder

- Folder **Info** (desktop: inspector column 320 px, `--bg-alt`; phone/tablet: bottom sheet, max 78%, Done button) gets a "Photos" group: a switch row **Hide from Photos** (label describes the ON state; switch only in a list row, HIG `toggles.md`), caption "Pictures in this folder and its subfolders won't appear in Photos. They stay in Drive." (12.5 `--text-2`, `aria-describedby`). `PUT /folders/:id/hide-from-photos {hidden}`; optimistic with revert and an inline `role=alert` "Couldn't change this folder. Try again." on failure.
- Folder context menu / more menu: "Hide from Photos" ↔ "Show in Photos" (verb flips with state). Toast "“Documents” is hidden from Photos" / "“Documents” shows in Photos again".
- Folder rows with the flag show an eye-slash glyph + "Hidden from Photos" (glyph + visually-hidden text on phone). A subfolder of a hidden folder shows the same marker and, in its Info, "Hidden because “Documents” is hidden." (computed from the breadcrumb path; the flag itself is per folder).
- Switch: 44 × 26 (phone 51 × 31), knob 20 / 25, on = `--accent-fill`, off = `--sw-off` with a 1.5 px `--sw-ring` (`#86868b`, 3.5:1 on white), hit area +9 px, `role=switch aria-checked`, 0.18 s knob spring.

## 10. Photos upload settings (`/settings#photos`, Drive-mode Settings page)

Section "Photos" with a card titled **Uploading from Photos**:
1. **Upload Folder**: read-only value "Photos (top level of Drive)"; caption "Pictures you upload in Photos are saved here, so they show in Drive too. The folder is created the first time you upload." Button **Show in Drive** (opens `/files/:photosFolderId`; disabled until the folder exists).
2. **Sort into Year and Month Folders**: switch; caption shows the live example "New uploads go to Photos/2026/11/IMG_2041.jpg …" (tabular figures; plain "Photos/IMG_2041.jpg" when off) and "Files already in Drive aren't moved."
Saves on toggle: a green "Saved" check next to the buttons for 3 s (`role=status`), failure shows "Couldn't save. Try again." and reverts the switch. The upload sheet in Photos (drop and Upload Photos) uses these settings and its drop text already says it goes to the Photos folder (`ph.drop_text`).

## 11. States (all screens)

| State | Treatment |
|---|---|
| Loading | Skeletons shaped like the final layout, shimmer 1.4 s linear loop (off for reduced motion): 8 album cards (square + 2 text bars), Explore 3 sections of tiles with a title bar, wall = 18-tile grid, lists = 7 rows (thumb + 2 bars). `aria-busy` region + visually-hidden status text ("Loading albums"). Never a spinner. |
| Empty | `.state` block (96 px tile radius 28, title 24/700, text 15 `--text-2` max 380, one primary button when there is an action). Albums: New Album. Album: Add Photos. Favorites, Hidden, Duplicates, Explore: no button. |
| Error | Same block with warn tile (amber) + **Try Again**; copy names the cause ("Cloud Home didn't answer…"). Dialog and sheet errors are inline, never nested alerts. |
| Offline | Amber strip under the toolbar ("You're offline. Albums can be viewed but not changed." / the Photos text elsewhere); already-loaded data stays; New, Add Photos, Arrange, menu items that write, selection actions and Clean Up are disabled (`disabled`, 40% opacity). SSE `photos.changed` refetches when back. |
| Selection | As Photos; toolbar swaps to the accent-tinted selection bar; actions per section 3. Tablet shows icons only; from 1100 to 1359 px the short labels of the phone (*Unfavorite*, *Remove*, *Trash*). *Done* never leaves the bar and the number of the count is never cut; when room is short only the day or place after it shortens, with an ellipsis (R-125 PH-19, PH-21). |
| Drag and drop | Arrange only (section 3). Dropping files onto an album page uploads to the Photos folder and adds them to that album (same drop overlay as `/photos`, text "They will be added to the Photos folder."; adding to the album is the follow-up `POST …/items` after the upload ids return). |

## 12. Responsive, accessibility, motion

- Breakpoints as everywhere (phone < 700, tablet 700–1099, desktop ≥ 1100). Phone: tab bar, bottom sheets for the picker and the Folder Info, alert dialogs centred (buttons stack when long), floatbar for selection (Add to Album, Favorite, Hide, Remove from Album, Trash; labels wrap to two lines for the longest German-style CJK or English text, tested), rails in Explore, 2-column album grid. Tablet: icons-only toolbar actions, 164 px cards. All three widths were checked for horizontal overflow in all three languages, including a 76-character album name and a CJK name.
- Targets: 44 px on phone (hit areas extended with `::after` for the 30 px more button and the switch), 36 px desktop. Focus: 3 px `--focus` ring with 2–4 px offset on every control; tiles use an inset ring. Dialogs trap focus, restore it to the trigger, Escape closes, default focus is Cancel for destructive alerts and the text field for create/rename.
- Roles: albums grid is a list of buttons; walls are `listbox` (`aria-multiselectable`) as in Photos; duplicate options are `radiogroup`/`radio`; switches `role=switch`; heart `aria-pressed`; toasts `role=status`; Arrange announces through one `aria-live=assertive` region. Colour is never the only carrier: smart = badge text, selected = ring + tick, hidden/favorite = glyph + label, switch = knob position + ring.
- Contrast (computed): heart `#e5365f` on `#fff` 4.2:1 (graphic ≥ 3), `#ff6482` on `#1c1c1e` 6.0:1; switch ring `#86868b` on `#fff` 3.5:1; `--text-2` captions as in system.md (≥ 4.6:1); white labels on image scrims ≥ 4.7:1 worst case. Reduced transparency swaps glass for solid surfaces (tokens already map); `prefers-contrast: more` darkens stacks and switch ring.
- Motion: card hover 0.35 s `--ease`, dialog/popover 0.16–0.18 s, sheet 0.35 s, heart spring 0.32 s, shimmer 1.4 s; every one is removed or made instant under `prefers-reduced-motion`.

## 13. API the design uses

`GET/POST /photos/albums`, `GET/PATCH/DELETE /photos/albums/:id`, `POST/DELETE …/items`, `PUT …/order`, `PUT …/cover`, `POST/DELETE /photos/favorites`, `POST/DELETE /photos/hidden`, `PUT /folders/:id/hide-from-photos`, `GET /photos/explore`, `/photos/duplicates`, `/photos/largest`, `GET /photos` with `album|camera|place|category|favorite|hidden=only|folder|from|to`, `DELETE /files/:id` and `POST /trash/:id/restore` (duplicates), SSE `photos.changed` `{scope, album_id}` (refetch that scope).

### Backend gaps (the design assumes these; none is in `spec/backend.md`)
1. **Photos upload settings**: no endpoint stores "sort into YYYY/MM" per account, nor returns the Photos folder id / whether it exists. Needs e.g. `GET/PATCH /me/photos-settings` `{organize_by_month, folder_id|null}`.
2. **Count for a filter**: the smart editor preview and album/category pages show a total ("58 photos match"); `GET /photos` has no total. Needs `total` (or a `GET /photos/count?…`) with the same filters.
3. **Album list fields**: `GET /photos/albums` must return per album `count` (not-trashed), `cover_file_id` (resolved) and `smart` + `filter`; per photo `favorite` and `hidden` (hidden only in manual-album and hidden views) so the wall can draw the marks.
4. **Explore scanning flag**: no way to know that extended metadata is still being read; add `pending` (count of unscanned photos) to `GET /photos/explore`.
5. **Inherited hidden state**: the folder object has only its own `hide_from_photos`; the UI derives "hidden because parent" from the path. Cleaner: `hidden_by` (folder name or null).
6. **Batch trash** for duplicates: `DELETE /files/:id` x N is fine up to 200 groups but gives no atomic undo; a `POST /files/batch-delete` would do (and is wanted by the Photos selection too).
7. **Album order** is not user-editable (API: newest first); drag reorder exists only inside an album.
8. **Place names** come as English `City, CC` from the dataset; localized names (北京 / 臺北) would need a name column.

## 14. Open questions for the owner
Open questions moved to `plan/questions/R078-designer.md` (Q-R078-designer-1 to 4).
