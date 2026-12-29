# R-125 layout review: Trash and Storage (R-011)

**Verdict: pass** (second look, 2026-12-29).

## Second look (2026-12-29)

Merged app of 2026-12-29 (not rebuilt), invented data. No block remains.

**Covered:** Trash with long and Chinese names, one and several selected, row menu, right-click, Restore with Undo, Delete Forever, Empty Trash, empty Trash; Storage normal and nearly full. 390, 800, 1280 and 1680 px in Chromium and WebKit, light and dark, 简体中文 and 繁體中文 once per screen.
**Not covered:** a real finger on a touch screen, real mouse clicks in WebKit (screen locked, clicks were sent as events), Safari itself, 200 % text zoom, reduced transparency, restoring an item whose folder is gone, a missing drive.

| Id | Result |
|---|---|
| TS-1 | Fixed: "7 days left" comes first in the line and can be read in every row. |
| SH-1, SH-3 | Fixed here too: selecting moves nothing, margins 16 px. |
| TS-2 | Fixed: the folder of origin shows from 700 px up (often shortened, see polish). |
| TS-3 to TS-6 | Fixed: right-click menu, one "…" per row, ellipsis, *Empty Trash* on the title line. |
| TS-7 | Fixed: 已恢复到“…” and 已還原到「…」 (read in the text files, not seen as a toast). |
| TS-8 | Fixed differently, acceptable: "1.9 TB used" large with "of 2 TB" beside it. |
| TS-9 to TS-12 | Fixed: thousands separator, sentence with *Open Trash*, *Everything else on the drive*, back link and marked tab. |

**Ruling:** a right-click on a selected row acts on the whole selection. Accepted: Drive does the same, and so does every desktop system. A right-click on a row that is not selected acts on that row alone. Written into `system.md` 19.

### Polish

- **TS-13** From 700 px up the hidden *Restore* and *Delete Forever* keep their room, so at rest "from Lakeside Week…" and "Deleted Dec 29, 2026, 10…" are cut beside an empty strip. Lay the two buttons over the end of the row (absolute, background in the row colour) and leave out the time in the date.

**Pictures:** `second/trash-phone.jpg` (before: `ts-phone.jpg`).

## First look (2026-12-29)

**Verdict then: changes needed** (Trash: 1 block of its own, 6 polish, and SH-1 and SH-3 from the Shared review apply in full. Storage: no block, 5 polish). Reviewed 2026-12-29, build of `agent/manager`, invented data.

**Covered:** Trash with ten items (long name, folder, Chinese name), one and two selected, press and slide on the phone, *Delete Forever* for one and for two, *Empty Trash*, restore and Undo, days-left chip from today to 7 days, empty, error, loading; Storage normal and with less than 10 % free. 390, 800, 1280, 1680 px in Chromium and WebKit; light and dark, three languages.
**Not covered:** restore of an item whose folder is gone; box selection with the mouse; Storage with low space in WebKit (seen there with the real figures only); a missing drive on Storage (stubbed figures always had one; see `R-125-signin-layout.md`); real mouse clicks in WebKit (screen locked).

**Measured:** confirm dialogs 340 px, centred (470-810 of 1280, 25-365 of 390), nothing behind them moves; toast centred, Undo puts the item back every time (10 rows before and after, 8 of 8); Esc clears the selection; cards of Storage end at the same edges as the title (408-1120), bar and legend 24 px inside.

## Blocks

### TS-1 Phone: the days left are cut off
- **Where:** `/trash`, 390 px, both engines, all languages, every row.
- **Expected:** the chip "7 days left" (amber when a day or less is left) can be read in every row (`app-spec.md` 7): it is the one fact a person opens Trash for. **Actual:** the line "17.1 kB, Deleted Dec 29, 2026, 5:05 AM" and the chip need 332 px in 230. The chip starts at 304, behind the two round buttons (from 294), so nobody sees it; the date is cut in the middle of the time, without an ellipsis. ![](media/R-125/ts-phone.jpg)
- **Cause:** `.rmeta` is one line with `overflow: hidden`; the phone rule that makes room for a chip (`.rmeta:has(.chip) .rwhen`) uses class names the Trash rows do not have.
- **Fix:** under 700 px put the chip first, then the size; leave the date out (the days left say the same). `overflow: hidden; text-overflow: ellipsis` on the text, `flex: none` on the chip.

### Already listed, valid in Trash
- **SH-1** selecting a row replaces the title by the bar and lifts the list by 46-49 px (85 px on the phone) and moves it 36 px to the right. While a finger slides over the rows the list jumps under it, so other rows than the touched ones are selected.
- **SH-3** phone rows end 4 px from the screen edge (icons at 4, buttons at 386).

## Polish: Trash

| Id | Finding | Expected, actual | Fix |
|---|---|---|---|
| TS-2 | The folder an item came from is not shown | Icon, name, origin folder, size, chip (`system.md` 19, Trash row) | Show "from {folder}" after the size (from 700 px up). The API does not send the folder name: **backend gap**, `original_folder` in `GET /trash` |
| TS-3 | Right-click on a row does nothing | The row's menu, as in Drive and Shared (rule 6) | *Restore*, divider, *Delete Forever...* in the common `Menu` |
| TS-4 | Every row carries two filled buttons: 20 grey pills on ten rows, ten of them red text | Quiet rows; actions appear when wanted | One quiet `...` button in every row, always visible (28 px, 44 px on touch), with both actions; with a pointer the two buttons also appear beside it on hover and focus. Nothing is reachable by hover alone. This also gives the name 48 px more on the phone |
| TS-5 | A long name is cut hard at the edge ("...first half of the y"), no ellipsis | "..." at the end | `.rname` is a flex box, where `text-overflow` has no effect; put the text in its own `span` with the ellipsis (same in Shared) |
| TS-6 | Phone: *Empty Trash* wraps into its own line under the title (142 px header) | On the title's line | `.phead { flex-wrap: nowrap }`; the sentence goes under both |
| TS-7 | "已還原到 檔案", "已恢复到 Lakeside Weekend": a space after 到 before Chinese names | 已還原到「檔案」, 已恢复到“Lakeside Weekend” | Quotes in the text of both languages, no space |

## Polish: Storage

| Id | Finding | Expected, actual | Fix |
|---|---|---|---|
| TS-8 | "880 GB" in large type and right below it "880 GB of 2 TB used"; *Free 1.1 TB* in the legend and again "1.1 TB available" | Each figure once | "880 GB used" large, "of 2 TB" beside it as on Administration; last line only "48,213 files" |
| TS-9 | "48213 files" | 48,213, as AU-7 | Number format of the chosen language |
| TS-10 | "Less than 10% of the drive is free Empty the Trash or..." runs together, and there is nothing to press | Sentence, full stop, then the way out | Full stop in the text of each language and a link *Open Trash* |
| TS-11 | Everything on the disk that is not yours is called *Other accounts* (1.5 TB in the example), also when it is the system or other programs | Same split as Administration | *Everything else on the drive*, until `GET /usage` tells the two apart |
| TS-12 | Phone: no tab marked, no way back to Settings | As AU-11 | The same back link |

Known and valid here as well: SH-7 (toast height on the phone), PV-3 (the red button has the focus in all three dialogs), AU-2 (focus after closing), DR-12.
