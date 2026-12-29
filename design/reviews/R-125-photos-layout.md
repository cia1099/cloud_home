# R-125 layout review: Photos, albums, Explore, Library

**Verdict: pass** (*Download* dialog, second look, 2026-12-30, commit 08c8d2a; 0 blocks, 0 polish).

## The *Download* dialog (2026-12-30, commit a6e2970)

Working and failed, opened from the wall: right, the photos behind it do not move. Coverage, numbers and the polish DR-23 to DR-25: `R-125-drive-layout.md`. All three are fixed in commit 08c8d2a, and Esc in the dialog leaves the selection and its bar as they were.

## Look at v0.6.0-rc.2 (2026-12-29, commit 61055d5)

**Covered:** the phone's action bar with one photo selected, in an album (six actions), Favorites and Hidden (five), 360 and 390 px, three languages, 繁體中文 in dark, Chromium and WebKit; in Hidden with a favorite and with a photo that is none (the favorite in English only).
**Not covered:** a real finger, Safari itself (WebKit clicks were sent as events), 200 % text zoom.

- **PH-22 fixed.** *Unfavorite* is whole everywhere: 55.7 px of text, nothing hides it. In the album it stands out of its button by 1.7 px on each side at 360 px (button 52.3), which nobody sees: the nearest word is 10.5 px away, 15.1 at 390. Smallest gap in Chinese 10.3 px. No label has more than two lines, the bar is 64 px high in every case.

![](media/R-125/second/photos-unfavorite-fixed.jpg) 360 px: album, a favorite in Hidden, Favorites in 繁體中文.

## Closing look (2026-12-29, commit 662f316)

**Covered:** the selection bar in By Date with a whole day of an earlier year ticked (3 photos, and 120 photos), in By Place with a place ticked, and in an album with a favorite selected; *Select* and *Done* in By Date and the album. 390, 700, 800, 900, 1100, 1180, 1280, 1360, 1680 px (By Place without 900, 1180, 1360), English, 简体中文, 繁體中文, Chromium and WebKit, 繁體中文 in dark.
**Not covered:** a real finger, Safari itself (WebKit clicks were sent as events), 200 % text zoom, a very long place name (tested: "La Defense"), counts of four digits, more than six actions.

| Id | Result |
|---|---|
| PH-21 | **Fixed.** *Done* ends 20 px before the window edge (phone 16) in all 198 bars measured. Nothing lies outside, nothing overlaps, nothing scrolls sideways. When room is short only the date gets an ellipsis; the number is always whole, also with 120 photos. |
| PH-19 | **Still right** in the album: the count is whole everywhere (77 px English, 82 简体中文, 115 繁體中文; phone 69, 73, 102). |
| PH-20 | **Still right.** The first photo stays at the same place before *Select*, while selecting and after *Done*, at all nine widths: By Date 161 px on the phone, 109 from 700, 104 from 1100; album 124, 149, 144 in English and 126, 151, 146 in Chinese. |

| Where the day shortens | Count shown, needed | *Done* |
|---|---|---|
| 1100 px, English, 3 and 120 photos | 205 of 236, 205 of 247 | 1029-1080 |
| 1100 px, 繁體中文, 3 and 120 photos | 217 of 290, 217 of 310 | 1036-1080 (was 1109-1153, outside) |
| 1100 px, 简体中文, 120 photos | 259 of 277 | 1036-1080 |
| 700 px, 繁體中文, 3 and 120 photos | 282 of 290, 282 of 310 | 636-680 (was 683) |
| 1180 px, 繁體中文, 120 photos | 297 of 310 | 1116-1160 |

Chromium's numbers; WebKit differs by at most 6 px in the count and 0.2 px in *Done*, and there 简体中文 with 3 photos at 1100 px also ends in an ellipsis (1 px short). By eye: count, actions and *Done* sit on one line with even gaps, in light and dark.

![](media/R-125/second/photos-selbar-day-fixed.jpg) 1100 px: 120 photos of a day, 繁體中文 in dark, album with a favorite.

### Polish

- **PH-22** Phone, album, a favorite selected, English, both engines: the last letter of *Unfavorite* is cut. The word needs 55.7 px, its box has 53.4 and hides the rest (2.3 px). Not from round five: **the second look called this word whole, which was wrong.**
  - **Fix:** `photos.css:132`, `.photos .abtn span`: `overflow: visible` instead of `hidden`. Tried in the running app, both engines, 360 and 390 px, three languages: the word is whole and touches no neighbour; the two-line labels stay as they are. Tried with the album's six actions only, not on Favorites or Hidden.
  - ![](media/R-125/second/fault-photos-unfavorite.jpg) As built, then with the fix (390 px, 3x).

## Last look (2026-12-29, commit 5e2f279)

Verdict then: changes needed (1 block, PH-21; fixed, see above).

**Covered:** an album with a favorite selected, and By Date with a whole day of an earlier year selected; 390, 700, 800, 1100, 1180, 1280, 1310, 1360, 1680 px, three languages, Chromium and WebKit, 繁體中文 in dark.
**Not covered:** a real finger, Safari itself (WebKit clicks were sent as events), 200 % text zoom, counts of three digits, very long place names in the count.

| Id | Result |
|---|---|
| PH-19 | **Fixed** in the album, at every width, language and engine: the count is whole (77 px English, 82 简体中文, 115 繁體中文) and *Done* ends 20 px before the window edge (1029-1080 at 1100 px). Short labels below 1360 px, full ones from 1360 px, and those fit. At 800 px only icons show; their names for screen readers stay the full ones. |
| PH-20 | **Fixed.** *Select* moves no photo: 109 px before and after at 700 and 800, 104 from 1100 px, 161 on the phone. |

![](media/R-125/second/photos-selbar-fixed.jpg)

### Block then (fixed, see the closing look)

**PH-21 By Date, 1100 px: a long count pushes *Done* out of the window.** Both engines. **This comes from my own advice:** PH-19 asked for `flex: none` on the count, and I had not tried that line with a long count.
- **Steps:** 1100 px, *Select*, tick a day of an earlier year. The count then also names the day: "3 selected · Sat, Dec 14, 2024".

| 1100 px | Count | *Done* as built | *Done* with the fix |
|---|---|---|---|
| English | 227 px | 1051-1102, touches the edge and is cut by 2 px | 1029-1080 |
| 繁體中文 | 290 px | 1109-1153, **completely outside** | 1036-1080 |
| 简体中文 | fits | 1036-1080 | the same |

- At 700 px in 繁體中文 *Done* ends at 683 instead of 680 px, repaired by the same fix. All other widths fit.
- **Expected:** *Done* never leaves the bar. When room is short the day shortens, never the number (`collections-spec.md`, Selection).
- **Fix:** delete the rule `.photos .selbar .count { flex: none; }` in `photos.css`. The short labels alone keep the album right. Tried in the running app, both engines: *Done* as in the table, the number stays readable ("3 selected · Sat, Dec 1..."), album counts stay whole from 390 to 1680 px.
- Browser test: By Date, 1100 px, 繁體中文, a day of an earlier year ticked: *Done* ends inside the window.
- ![](media/R-125/second/fault-photos-selbar-day.jpg) As built, then with the fix (1100 px, 繁體中文).

## Second look (2026-12-29)

### The last faults, looked at again (commit 5a46219)

**Covered:** By Date scrolled over 4,000 px in steps of 23 px, selecting, an album and Favorites with one photo selected, Library, viewer. 390, 800, 900, 1100, 1180, 1280, 1680 px in Chromium and WebKit, the selection bar also at 1366 and 1440; light and dark, three languages.
**Not covered:** a real finger, Safari itself, 200 % text zoom, the album dialogs again (their *Cancel* was read in the code only).

| Id | Result |
|---|---|
| PH-18 | **Fixed.** 0 of 174 scroll positions cover a control of the toolbar, at all seven widths and in both engines (was about one in seven). The day header now leaves under it. |
| *Unfavorite* on the phone | One line in 57 px. (Said here to be shown whole; that was wrong, see PH-22.) |
| *Clean Up* in Library | Fixed: 28 px above (phone 22), 8 px below. |
| Phone: photos move on *Select* | Fixed: 161 px before and after. |

### Block then (fixed, see the last look)

**PH-19 Album, desktop: *Done* and the count leave the selection bar.** Older than the fixes; earlier looks used 800, 1280 and 1680 px with other photos. 1100 to about 1310 px, English, both engines.
- **Steps:** open an album, *Select*, click a photo that is a favorite. The bar then has six actions, among them *Remove from Favorites* and *Remove from Album*.

| Width | Count "1 selected" (77 px) | *More* | *Done* |
|---|---|---|---|
| 1100 | **0 px** | 1072-1155, cut by the window | 1163-1213, **outside** |
| 1180 | **0 px** | whole | 1163-1213, only its first letter shows |
| 1280 | 47 px, "1 se..." | whole | whole |

- Favorites with one photo at 1100 px shows 51 of 182 px of the count; 繁體中文 in the album 26 of 115 px, its *Done* fits.
- **Expected:** the selection bar always shows the count (one selection model, rule 8), and nothing lies outside the window.
- **Fix:** `Wall.tsx` line 537 uses the short labels on the phone only. Use them below 1360 px too: *Unfavorite*, *Remove*, *Trash* (the full text stays as `aria-label` and `title`). (This entry also asked for `flex: none` on the count. That was wrong, see PH-21.) The short labels tried in the running app: count 77 of 77 px, *Done* ends 20 px before the window edge at 1100, 1180, 1280 and 1366 px in both engines; Favorites 182 of 182.
- Add to the browser tests: album, favorite selected, 1100 px: *Done* ends inside the window and the count is not cut.
- ![](media/R-125/second/fault-photos-selbar.jpg) Above as built, below with the fix (1180 px).

Polish then (fixed):
- **PH-20** 800 and 900 px: *Select* moves the photos up by 5 px (109 to 104); give the toolbar the same height in both states, as in Drive.

### As first written

Merged app of 2026-12-29 (not rebuilt), 110 invented photos. All 17 findings are fixed; one block is new to this review.

**Covered:** By Date in Days, Months and Years, By Place, selection and its menus, viewer, albums and all album dialogs, smart album, Explore, a place page, Library with Favorites, Hidden, Duplicates, Largest Photos. The first 5,000 px of scrolling checked every 23 px for overlap. 390, 800, 1280 and 1680 px in Chromium and WebKit, light and dark, 简体中文 and 繁體中文 once per screen.
**Not covered:** a real finger on a touch screen, real mouse clicks in WebKit (screen locked, clicks were sent as events), Safari itself, 200 % text zoom, reduced transparency, 20,000 photos, HEIC, swipe and pinch.

| Id | Result |
|---|---|
| PH-1 to PH-5 | Fixed. Smart album form readable; phone viewer has five actions inside the screen; its menu is white on dark with 44 px rows; Esc closes only the menu and keeps the selection; Library rows in shape. |
| PH-6 to PH-12 | Fixed. Labels whole at 1280 (one exception on the phone, see polish), all controls inside at 800, menus follow a resize, hint 12 px above the action bar with the photos still, first tile at 16 px. |
| PH-13 | Fixed on desktop (0 px). On the phone the photos still move 4 px (65 to 69): polish. |
| PH-14 to PH-17 | Fixed. *Done* 66.6 x 44, 44 px targets, right-click menu. |

### Block found then (fixed, see above)

**PH-18 The day header slides over the toolbar while scrolling.** Older than the fixes, missed in the first look. 700 px and wider, both engines, light and dark, in every view with day headers. The phone is right.
- **Steps:** *By Date*, 1280 px, scroll to 900 px. **Expected:** the next day pushes the pinned header up and it leaves *under* the toolbar (`photos-spec.md` 4). **Actual:** it leaves *over* the toolbar and covers up to 47 of its 56 to 61 px. Title, *By Date / By Place / Map*, *Select* and *Upload Photos* are half hidden and cannot be pressed there. This is so in about one of seven scroll positions, and scrolling can stop in any of them.
- **Cause:** `.bar` (`app.css:222`) and `.stick` (`photos.css:66`) both have `z-index: 5`, and `.stick` comes later; the scrubber has 6.
- **Fix:** `.photos .bar { z-index: 7 }`. Tried in the running app: nothing covers the toolbar any more. Menus are not touched by this, they are drawn in the browser's top layer.
- Spec: `photos-spec.md` 4 now says it in words.
- ![](media/R-125/second/fault-photos-header.jpg) with the fix: ![](media/R-125/second/fault-photos-header-fixed.jpg)

### Polish

- Album page, phone, six actions: "Unfavorite" breaks inside the word ("Unfavorit/e"). `overflow-wrap: normal` and no side padding on the label; if it still does not fit, 10.5 px.
- Library: the heading *Clean Up* touches the card above (0 px). 28 px above (phone 22), 8 px below.
- Phone: entering selection moves the photos 4 px. Give the day header the same height in both states.
- *New Smart Album* and *Add to Album* have a plain text *Cancel*, all other sheets a filled one. Use the filled one.

**Pictures:** `second/photos-viewer-phone.jpg` (before: `photos-lb-phone.jpg`), `second/photos-viewer-strip.jpg` (`ls-info-800.jpg`).

## First look (2026-12-29)

**Verdict then: changes needed** (8 blocks, 9 polish). Reviewed 2026-12-29, build of `agent/manager`, 110 invented photos.

**Covered:** timeline in Days, Months, Years, scrolled; By Place; selection (Select button, ticks, press and hold), the *More* menu, Add to Album and New Album; lightbox with Info, menu, next photo, Share; albums page, card menu, *New* menu, all album dialogs, album page, Add Photos, Arrange, smart album, empty album; Explore and a place page; Library list, Favorites, Hidden, Duplicates, Largest Photos; empty and offline states. 390, 800, 1280, 1680 px in Chromium and WebKit; dark and light, three languages.
**Not covered:** swipe and pinch on a real touch screen, HEIC card, drop overlay, the duplicates confirmation, Cameras and Categories in Explore (no such test data), 20,000 photos. The map has its own file. The lightbox strip (R-124) is not built yet; what `photos-spec.md` 8.1 already changes (top bar over the info panel, photo box) is not listed.

## Blocks

### PH-1 New Smart Album and Edit Smart Album open as a black box
- **Where:** all widths, both engines, also *Save as Smart Album*. **Steps:** Albums, New, New Smart Album.
- **Expected:** the form of `collections-spec.md` 7. **Actual:** an empty dark panel with "Favorites only" in the corner; nothing can be read or reached. Five row labels each cover the whole dialog (560 x 768 px at 1280, 360-920 x 16-784).
- **Cause:** the row label has the class `lb`, and `.lb` is the lightbox (`photos.css:141`: `position: fixed; inset: 0; z-index: 55`, dark background). **Fix:** rename the row label to `.srow-lb` (`collections.css:168`, `SmartAlbumDialog`), and the lightbox root to a name nobody else uses. Same family as DR-4 (`.strip`) and PH-5 (`.lrow`).
- ![](media/R-125/photos-smart.jpg)

### PH-2 Phone lightbox: the desktop buttons are all there, *More* is off the screen
- **Where:** 390 px, both engines, every photo.
- **Expected:** back, date and name, heart, album, More (`photos-spec.md` 8). **Actual:** nine items, 440 px of content in 390: More lies at 396-440, outside. The date gets 12 px of width and becomes a column (three languages; in 繁體中文 one character per line, 102 px high). Focusing More by keyboard or script scrolls the whole viewer 223 px sideways, two photos show half each, and it stays that way.
- **Cause:** `.lb-desk { display: none }` (`photos.css:181`) loses against `.ibtn { display: grid }`, which is loaded later. **Fix:** `.lb-top .lb-desk { display: none }`; `.lb-layer { overflow: clip }` so nothing can scroll it; `.lb-top .d { white-space: nowrap; text-overflow: ellipsis }`, on the phone `dateStyle: medium`.
- ![](media/R-125/photos-lb-phone.jpg)

### PH-3 The *More* menu in the lightbox cannot be read in light appearance
- **Where:** all widths, both engines, light appearance.
- **Expected:** text at least 4.5:1. **Actual:** `#1d1d1f` on `rgba(44,44,46,.94)`: 1.2:1.
- **Cause:** `.lb .menu` sets `color: #fff`, but the rows have their own `color: var(--text)`. **Fix:** set the tokens on `.lb` and `.pv` (`--text: #fff; --text-2: rgba(255,255,255,.72); --line: rgba(255,255,255,.16); --glass-pop: rgba(44,44,46,.94)`) and drop the single rules, so that every menu, sheet and card inside is right.
- ![](media/R-125/photos-lb-menu.jpg)

### PH-4 Esc in the *More* menu clears the selection and leaves the menu open
- **Where:** two or more photos selected, all widths, both engines. **Steps:** More, Esc.
- **Expected:** Esc closes the top layer only (rule 3). **Actual:** the selection is lost, the bar goes back to normal, the menu stays, with nothing it could act on. The arrow keys do not reach the menu either.
- **Cause:** `Menu.tsx` focuses the first `button`; here that is *Share*, which is disabled, so the focus stays outside the menu. Every menu whose first row can be disabled has this (offline: album menu, card menu, Drive menus). **Fix:** focus the first row of `STOPS` (enabled), else the menu itself (`tabIndex -1`), and listen for Esc on the document in the capture phase while the menu is open.
- ![](media/R-125/photos-esc.jpg)

### PH-5 Library list is out of order
- **Where:** `/photos/library`, 390 and 800 px, both engines, three languages.
- **Expected:** glyph, name, count, arrow on one line, 54 px rows (`collections-spec.md` 8). **Actual:** 390: the arrow falls under the glyph (28-44 x 118-134) and touches the next row. 800: the arrow stands in the middle (x 320 of 660) with nothing after it, *Largest Photos* breaks into two lines beside free space.
- **Cause:** the rows use the class `lrow`, which is the file list row of Drive with its grid columns. **Fix:** own class with `display: flex; min-height: 54px`, name `flex: 1`, count, arrow.
- ![](media/R-125/photos-library.jpg)

### PH-6 Phone: the labels of the selection actions lie on top of each other
- **Where:** 390 px, album page (6 actions) and Favorites (5), both engines, also 简体中文.
- **Expected:** "labels wrap to two lines" (`collections-spec.md` 12). **Actual:** "Remove from Favorites" is 122 px wide in a button of 59 px: 45-167 lies over *Add to Album* (11-83) and *Hide* (153-178); *Remove from Album* 171-279 over *Move to Trash* 246-322.
- **Fix:** `.photos-acts .abtn { flex: 1 1 0; min-width: 0 }`, label `white-space: normal; text-align: center; line-height: 1.15; max-height: 2 lines`, bar height to content. Short labels on the phone: *Unfavorite* / 取消收藏 / 取消收藏, *Remove* / 移除 / 移除, *Trash* / 回收站 / 垃圾桶; the full text stays the accessible name.
- ![](media/R-125/photos-actions.jpg)

### PH-7 Tablet: *Upload Photos* runs out of the window
- **Where:** 800 px, both engines, English; Chinese too tight.
- **Expected:** nothing cut off. **Actual:** the button ends at 868 of 800, its text is cut. In 简体中文 the title gets 23 px and stands upright (照 above 片), the month is cut to "2026...".
- **Fix:** 700-1099 px: Upload becomes the 44 px icon button of the phone, no month in the bar (the header below names the day), title `flex: none; white-space: nowrap`.
- ![](media/R-125/photos-800.jpg)

### PH-8 The open menu ends up outside the window after a resize
- DR-6 for Photos, worse here: opened at 1280 px, at 800 px the menu is at 818-1038, invisible, and it still takes the first click and Esc. Fix with DR-6.
- ![](media/R-125/photos-resize.jpg)

## Polish

| Id | Finding | Expected, actual | Fix |
|---|---|---|---|
| PH-9 | Phone: the titles of Favorites and Hidden start at x = 0, and the amber note touches both edges | 16 px, as the day headers under them | `.photos .heading, .photos .hint-bar { margin-inline: 16px }` under 700 px ![](media/R-125/photos-fav.jpg) |
| PH-10 | The year behind the scrubber thumb reads "20" | Thumb and year side by side (`photos-spec.md` 5) | Hide the year label while the thumb is less than 14 px away from it ![](media/R-125/photos-scrub.jpg) |
| PH-11 | First press-and-hold on a phone: the hint pushes all photos down 54 px (161 to 215) under the finger | The photo under the finger stays | My earlier note allowed this; the design is corrected (`selection-spec.md` R1): on the phone the hint sits 12 px **above the action bar**, over the content, and nothing moves |
| PH-12 | Explore on a phone: the first tile starts at x = 0 under a header at 16 | 16 px, bleed only to the right when scrolling | `scroll-padding-inline: 16px` on the rail (the snap point eats the padding) |
| PH-13 | Arrange: the album title moves down 10 px (70 to 80) and the grid with it | Entering a mode moves nothing | Same header block in both states |
| PH-14 | Arrange on a phone: *Done* is squeezed into a 44 px circle | Text button | Do not apply the phone's round upload style to a button without an icon |
| PH-15 | Phone: menu rows are 36 px high | 44 px | `.menu button { min-height: 44px }` under 700 px or on touch, everywhere |
| PH-16 | Right-click on a photo opens the browser's own menu | Rule 6: same gesture, same meaning; Drive has a menu | Same rows as *More*, plus Add to Album, Favorite, Hide, Move to Trash; the photo becomes the selection first |
| PH-17 | Phone: *Clean Up All* and *Move 2 Others to Trash* sit at different edges (left, and centred) in Duplicates | One left edge | Text button with `padding-inline: 0`, aligned with the heading of the card |

Also here: DR-4 (offline strip, 84 px high), DR-8 (Share is not a sheet on the phone).
