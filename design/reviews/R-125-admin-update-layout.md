# R-125 layout review: Administration and System Update (R-092, R-103, R-117, R-118)

**Verdict: pass** (last look, 2026-12-29 on the build of commit 5e2f279; 0 blocks, 0 polish).

## Last look (2026-12-29, commit 5e2f279)

**Covered:** Rejected and Deleted with its menu, pairing, reset link; the phone in three languages, 800 px in 简体中文, 1280 px in English; Chromium and WebKit, 简体中文 in dark.
**Not covered:** a real finger, Safari itself (WebKit clicks were sent as events), 200 % text zoom; the *Undo* toast in WebKit; the *Update window* select, read in the code only (44 px).

| Id | Result |
|---|---|
| AU-17 | **Fixed.** The name has 270 px: "Grandma" is whole, a name of 37 characters stands on two lines, whole. *Restore* 44 px high under it, "..." beside it, its menu 6 px below and inside the window. 800 and 1280 px as before. |
| AU-18 | **Fixed.** Both texts start at the same place: 80 px on the phone, 164 at 800, 362 at 1280. |
| AU-19 | **Fixed.** *Undo* is 61 x 44 px and the toast keeps its size (318 x 52), measured in Chromium. |
| AU-20 | **Fixed.** After *Create Link* the focus is on *Copy Link*, three languages, both engines. |

![](media/R-125/second/admin-gone-fixed.jpg)

## Second look (2026-12-29)

Build of commit 5a46219 (not rebuilt), invented data. All 16 findings are fixed. One block remains, a leftover of AU-6: the names of deleted members on the phone.

**Covered:** password gate and wrong password, the whole Administration page, member menus and all member dialogs, reset link, pairing, New Accounts with Undo, low space, administration off, not from home, offline, load error; System Update in eight states, install and password dialogs, unlocked settings. 390, 800, 1280, 1680 px in Chromium and WebKit (WebKit: four update states; special states at 390 and 1280); light and dark, three languages.
**Not covered:** a real finger on a touch screen, real mouse clicks in WebKit (clicks were sent as events), Safari itself, 200 % text zoom, a real update (the states, the pending, rejected and deleted members and the chat apps are stubbed answers).

| Id | Result |
|---|---|
| AU-1 | **Fixed.** Badge 24 px, 4 px outside the bottom right corner of the 72 px tile (phone 211-235 over 159-231, 1280: 484-508 over 432-504), fully visible. |
| AU-2 | **Fixed.** After Esc the focus is back on the member's menu button, *Pair an Administrator* or the chosen row, in both engines and all widths. |
| AU-3 | Fixed: Storage, New Accounts, Waiting for Approval, Members, Rejected and Deleted, Chat Apps. |
| AU-4, AU-5 | Fixed: 16 px on both sides, bars of one group start in one column (404, 808, 1008 px); no bar for a member without files. |
| AU-6 | Fixed for people waiting: the whole name, on the phone in two lines. |
| AU-7, AU-13 | Fixed: "48,213 files" in all languages; "Transfers are running: 3 uploads...". |
| AU-8 to AU-10 | Fixed: menu 12-378 on the phone, 12 px margin; link and switches 44 px; *Unlock* as wide as the field (358 px). |
| AU-11 | Fixed: Settings marked, "Settings" back link 44 px high on both pages. |
| AU-12 | Fixed: select 170 px at the end of the row, from 800 px up. |
| AU-14 to AU-16 | Fixed: one offline strip; name and *Remove Chat Link* close together; *Copy* on the text edge. |

Nothing behind a menu or dialog moves; no page scrolls sideways.

### Block then (fixed, see the last look)

**AU-17 Phone: the name of a deleted member is cut to two letters.** 390 px, both engines. This answers the open question: it is a fault, not a matter of extreme names.
- **Expected:** one can read whose account *Restore* brings back and *Erase Files Permanently* empties. **Actual:** name, *Deleted*, *Restore* and "..." share one line. In English 40 px are left for the name: "Grandma" (70 px) reads "Gr...". A grandma and a grandpa cannot be told apart. In 繁體中文 70 px are left, so "Grandma" just fits and "Alexandria-Whitfield" (156 px) does not. In a row without "..." there are 80 px.
- **Fix** (`update.css`, under 700 px; the same form the rejected row already has):

```css
.au-row.gone .nm { flex-wrap: wrap; row-gap: 4px; }
.au-row.gone .nm .trunc { flex-basis: 100%; white-space: normal; overflow-wrap: anywhere; }
.au-row.gone .mid { grid-column: 2 / -1; }
.au-row.gone .au-mb { grid-row: 2; }
.au-row.gone .au-acts { grid-column: 2 / -1; grid-row: 3; justify-content: stretch; }
.au-row.gone .au-acts .btn { flex: 1; min-height: 44px; }
```

- Tried in the running app, both engines, English and 繁體中文: 270 px for the name, the date on one line, *Restore* 44 px high with "..." beside it. The rows grow from 127 to 187 px, acceptable for a list that is nearly always short.
- Spec: `admin-update-spec.md` 3.3 now says so.
- ![](media/R-125/second/fault-admin-gone.jpg) As built, then with the fix.

### Polish then (fixed)

- **AU-18** The text of *Pair an Administrator* starts 6 px left of the text in the row above it (phone and desktop). Use the same gap as the rows.
- **AU-19** Phone: *Undo* in the toast is 61 x 32 px and the *Update window* select 40 px high; 44 px touch area.
- **AU-20** After *Create Link* the pressed button is gone and the focus falls on `body` (the dialog stays open and Esc works). Focus *Copy Link*.

**Pictures:** `second/admin-update-phone.jpg` (before: `au-tick.jpg`).

![](media/R-125/second/admin-update-phone.jpg)

## First look (2026-12-29)

**Verdict then: changes needed** (2 blocks, 14 polish). Structure, dialogs and menus are right; the "up to date" badge is broken and closing any dialog loses the keyboard focus. Reviewed 2026-12-29, build of `agent/manager`, invented data.

**Covered:** the password gate and a wrong password, storage card, New Accounts, all three member groups, member menu, every member dialog, chat apps, home address card, low space, refused (not local, no password set), offline, load error; System Update in eight states (up to date, available, transfers running, checking, downloading, installing, failed, off), install dialog, password dialog, unlocked settings. 390, 800, 1280, 1680 px in Chromium; WebKit at all widths for the gate, page and the available, busy and installing states; light and dark, three languages.
**Not covered:** a real update (states come from stubbed answers, as do pending, rejected and deleted members and the chat apps); real mouse clicks in WebKit (screen locked, clicks were sent as events); a real phone.

**Measured:** nothing scrolls sideways or lies outside the window; margins equal on both sides (System Update at 1280: 160 and 160 px); the menus open next to their button, inside the window, and move nothing; nothing behind a dialog moves; member dialogs focus *Cancel*. Update page dialogs are centred (420-860 of 1280, 18-372 of 390).

### Blocks

#### AU-1 The green check on "Cloud Home is up to date" is in the wrong place or missing
- **Where:** System Update, states *up to date* and *updated*; all widths, both engines, all languages.
- **Expected:** a 24 px badge at the bottom right corner of the 72 px tile, 4 px outside it, like the amber badge of *update available*. **Actual:** phone: at 14 px from the top left, on top of the cloud (badge 173-197 x 111-135, tile 159-231 x 97-169); desktop: invisible (opacity 0). ![](media/R-125/au-tick.jpg)
- **Cause:** the class `tick`. The selection tick of a file tile (`app.css`: `.tick { top: 14px; left: 14px; opacity: 0 }`, visible on touch only) also matches `.au-mark .tick` (`update.css`).
- **Fix:** give the badge its own class (`au-ok`). Same family of fault as LS-2: bare class names shared between style sheets.

#### AU-2 Closing a dialog drops the keyboard focus
- **Where:** every dialog of the app that uses `Dialog.tsx`: reset link from the member menu, and *Empty Trash* from its button; both engines.
- **Expected:** the focus returns to the button or menu button that opened it (`admin-update-spec.md` 6). **Actual:** `document.body`; the next Tab does not continue from the opener.
- **Cause:** `useEffect` cleanup calls `dialog.close()` after React has taken the element out of the page; the browser can then no longer give the focus back. Tried on a bare page in both engines: *remove, then close* ends on `body`, *close, then remove* ends on the opener.
- **Fix:** `useLayoutEffect` in `Dialog.tsx` (its cleanup runs before the element is removed). A dialog opened from a menu row must record the menu button, because the row itself is gone. Check together with LS-1.

### Polish

| Id | Finding | Expected, actual | Fix |
|---|---|---|---|
| AU-3 | People waiting for approval are far down the page, under Chat Apps (y 2031 at 1280, 2523 at 390) | First group after New Accounts. The specs contradicted each other; **ruled now**: Storage, New Accounts, Waiting for Approval, Members, Rejected and Deleted, Chat Apps (3.3 and `chat-apps-spec.md` 6 corrected) | Move the chat block to the end |
| AU-4 | Member rows do not line up with the other cards | 16 px left and right; actual 16/8, phone 12/4, and the hairline runs to the card edge ![](media/R-125/au-rows.jpg) | `.au-row { padding: 12px 16px }`; let the 44 px `...` button overhang by -12 px so its dots end on the margin; phone bar ends at 16 px |
| AU-5 | Deleted member without files shows "0 bytes, 0%" and an empty bar; the bars of this group start at three different places (435, 479 at 800 px) | No bar (3.3); one column ![](media/R-125/au-gone.jpg) | Drop the column at 0 bytes; fixed width for the action column |
| AU-6 | 800 px: the name of a waiting person is cut (112 of 296 px visible) with room left of *Approve* | The name uses the free room | Remove the fixed storage column from pending rows |
| AU-7 | "48213 files" | "48,210 files" (3.3), in all languages | Number format of the chosen language |
| AU-8 | Phone: the menu of the own account touches the window edge (12-390) | 8 px margin (12-382) ![](media/R-125/au-self.jpg) | `max-width: calc(100vw - 16px)` and clamp after measuring in `floating.ts` |
| AU-9 | Phone: *Read the Release Notes* is 21 px high; the Update Settings switches are 36 px high | 44 px touch target | `.au-link { min-height: 44px; display: flex; align-items: center }`; `.seg button` 44 px high under `pointer: coarse` |
| AU-10 | *Unlock* is a small button at the right (78 px) | Full width of the field (3.1) | `width: 100%` in `.au-state` |
| AU-11 | Phone: no tab is marked on either page, and nothing leads back to Settings | Settings marked; back link "Settings" above the title | Match `/admin` and `/update` to the Settings tab; `.chat-back` as in Devices |
| AU-12 | Unlocking makes the *Update window* row grow: the select fills the row, its arrow sits 2 px from the edge | 170 px at the end of the row, like the switches | `.input` wins over `.upd-select`; use `.input.upd-select` |
| AU-13 | "Transfers are running 3 uploads..." | A colon between the two parts | Put it into the text of each language |
| AU-14 | Offline is announced twice (amber strip and blue note) | The strip only (3.5) | Remove the note; see DR-4 for the strip |
| AU-15 | Chat links: the note sticks to its card (0-8 px); phone rows have an empty line in the middle (120 px high) | 8 px as under the other cards; name and *Remove Chat Link* with 4 px between | Same footer class; one-column grid |
| AU-16 | Phone, home address card: the *Copy* buttons are 6-8 px to the right of the text above | On the text edge | `margin-inline-start: 0` |

Known and valid here as well: DR-8 (dialogs are not sheets on the phone), DR-12 ("Administration" too wide for the rail).

**Spec corrected:** order of the page (AU-3); section 10 of `admin-update-spec.md` said that opening registration does not ask, but the owner decided it asks once, as built.
