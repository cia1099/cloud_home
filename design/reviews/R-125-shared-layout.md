# R-125 layout review: Shared

**Verdict: pass** (second look, 2026-12-29).

## Second look (2026-12-29)

Merged app of 2026-12-29 (not rebuilt), invented data. No block remains.

**Covered:** both tabs, selection of one and two rows and clearing it, Stop Sharing, Copy Link and copying by hand, Download with the format dialog, empty states. 390, 800, 1280 and 1680 px in Chromium and WebKit, light and dark, 简体中文 and 繁體中文 once per screen.
**Not covered:** a real finger on a touch screen, real mouse clicks in WebKit (screen locked, clicks were sent as events), Safari itself, 200 % text zoom, reduced transparency, an expired share, loading and error states.

| Id | Result |
|---|---|
| SH-1 | Fixed. The bar is 56 px in every state; only its contents change, rows stay where they are. |
| SH-2 to SH-4 | Fixed. Three-line rows on the phone with *Expires Jan 5* and the counter, 16 px margins, title and icons on one edge (334 at 1280, 100 at 800). |
| SH-5 to SH-10 | Fixed. Person readable, dot after the name, toast 12 px above the tab bar or the actions, tabs 48 px, text about archives, one-line link field with *Close*. |

### Polish

- Phone, third line: "928 kB · Shared Dec 29, 2026, 10:36 …" is cut inside the time. Show the date without the time below 700 px; the time stays in the tooltip.

## First look (2026-12-29)

**Verdict then: changes needed** (3 blocks, 7 polish). Reviewed 2026-12-29, build of `agent/manager`, invented data.

**Covered:** both tabs with rows, selection of one and two rows and clearing it, Stop Sharing alert, Copy Link with its toast, copying by hand when the browser refuses, Download of a row and of a selection with a folder (format dialog), both empty states. 390, 800, 1280, 1680 px in Chromium and WebKit; dark (简体中文, 繁體中文), light in three languages. The Share dialog is in `R-125-drive-layout.md` (DR-8, DR-17).
**Not covered:** the amber "skipped" notice after a mixed download, an expired share (red chip), loading and error states.

## Blocks

### SH-1 Selecting a row throws the list upwards and sideways
- **Where:** both tabs, all widths, both engines (the same code draws Trash, see `R-125-trash-storage-layout.md`). **Steps:** click a row; press Esc.
- **Expected:** the selection bar replaces the bar, nothing behind it moves (layout rule 4; `system.md` 19 Toolbar).
- **Actual:** the page title (80 px, 115 on the phone) is replaced by a bar of 56 px. Rows jump up 24 px, on the phone 58 px, and back on clearing. At the same time the tick column pushes icon and text 36 px to the right (32 phone). The second click of a double click can land on the next row. The title and the tabs are gone while selecting.
- **Fix:** give this page the 56 px `.bar` of Drive in all states (title in it on scroll), with the large title and the tabs inside the scrolling page below. Selecting swaps only the contents of the bar. Reserve the tick column always: the tick lies over the icon place on hover and while selecting, as in Drive, so the text never moves.
- ![](media/R-125/shared-jump.jpg)

### SH-2 Phone: "Opened 0 times" is cut in the middle of a word
- **Where:** Shared by You, 390 px, every row, three languages, both engines.
- **Expected:** nothing cut off; what does not fit goes to a second line, as in Shared with You.
- **Actual:** "Ope", "已被打開"; the chip *Expires Jan 5, 2027, 12:10 AM* ends at 252, the counter runs to 356 but its box ends at 284 (`.rmeta { overflow: hidden }`, no ellipsis).
- **Fix:** on the phone the chip shows the date only (*Expires Jan 5*) and the counter stands on its own line under it, 13 px; the row is 76 px high and has room for three lines.
- ![](media/R-125/shared-phone.jpg)

### SH-3 Phone: rows touch the edge of the screen
- **Where:** 390 px, both tabs and Trash.
- **Expected:** page padding 16 px (`system.md` 16), content aligned with the title.
- **Actual:** icon starts at 4 px, last button ends at 386 px, the title at 12 px: three different edges.
- **Fix:** phone: `.phead { padding-inline: 16px }`, `.rrow { padding-inline: 16px }`, hairline from the text to 16 px before the edge.

## Polish

| Id | Finding | Expected, actual | Fix |
|---|---|---|---|
| SH-4 | Desktop and tablet: rows are 12 px further in than the title and the tabs | One left edge. Title 334, icon 346 (1280 px); tabs end 1194, buttons 1182 | Rows keep the inner 12 px but the list is 12 px wider on each side (`margin-inline: -12px`), as the selected fill needs it |
| SH-5 | 800 px: a row with an expiry chip shortens the person to "F..." | The person is the most important fact. `.rfrom` 34 px of 66 | Below 1100 px drop *Shared {date}* first when a chip is shown (the phone rule already does) ![](media/R-125/shared-800.jpg) |
| SH-6 | The blue "new" dot pushes the name 16 px to the right, off the line below | Name and facts start at the same x | Dot in the gap left of the icon, or after the name |
| SH-7 | Phone toast floats 80 px above the tab bar, over a row, also with nothing selected | "Above the tab bar" (`system.md` 19 Toast): 12 px | `bottom: tab bar + 12px`; the extra 80 px only while the floating actions are shown ![](media/R-125/shared-toast.jpg) |
| SH-8 | Phone tabs are 36 px high | 44 px targets (`system.md` 19) | `.seg button { min-height: 44px }` under 700 px, here and for the language switch |
| SH-9 | Download of several items with one folder says "1 item will be packed into one archive" | `shared-folder-spec.md` 2: the summary line is `sf.each_own` as soon as several items are selected | Pass the number of selected items, not the number of folders |
| SH-10 | *Copy Manually* differs from the design | `system.md` 28: one-line field, hint **under** it, button *Close*. Built: three-line monospace box, hint above, *Done* | Follow section 28 |

Also here: DR-8 (the Download dialog is not a sheet on the phone), DR-12 and DR-13 (rail).
