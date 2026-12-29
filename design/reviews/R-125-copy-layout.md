# R-125 layout review: copying (R-123)

**Verdict: pass** (last look, 2026-12-29 on the build of commit 5e2f279; 0 blocks, 0 polish).

## Last look (2026-12-29, commit 5e2f279)

- **CP-7 fixed.** The Share dialog keeps its size and place after copying by hand (390 px: 511-800, 1280 px: 262-538), the hint leaves its room, the toast shows. Chromium and WebKit, 简体中文 and English, light only.
- **To check once on a real iPhone or in Safari:** in the WebKit pictures of the phone sheet the list behind shows through unblurred, faint but readable. The blur is set in the page (40 px), so this is probably the test browser, which I cannot prove here. Not counted as a finding.

## Second look (2026-12-29)

Build of commit 5a46219 (not rebuilt), invented data. The six findings are fixed.

**Covered:** Share dialog, *Copy Link* in Shared by You, reset link, pairing; each with a working clipboard, on a plain `http` name, and with copying refused in two ways. 390, 800, 1280, 1680 px in Chromium and WebKit; light and dark, three languages. In WebKit the plain `http` name was imitated by taking the clipboard interface away.
**Not covered:** a real finger on a touch screen, real mouse clicks in WebKit (clicks were sent as events), Safari itself, 200 % text zoom, a real iPhone (press and hold), copying inside LINE's or Telegram's browser, the place name in the Photos viewer this time.

| Id | Result |
|---|---|
| CP-1 | Fixed: the field opens inside the reset link and pairing dialogs; never two dialogs. |
| CP-2 | Fixed: one line, 48 px high, the end of the link in view, all of it selected. |
| CP-3 | Fixed: "Press and hold the text to copy it" (desktop "Press Cmd+C to copy") stands under the field and stays. |
| CP-4 | Fixed: copying by hand shows the normal toast and removes the hint. |
| CP-5 | Fixed: with a sheet open the toast is at the top centre (138-252 x 12-52) and covers nothing of the sheet; with no sheet open it is 12 px above the tab bar (672-712). |
| CP-6 | Fixed: 18 px on both sides; one wording per language (連結已複製, 链接已复制). |

In every case the toast is the top-most thing on the screen, and with a working clipboard the focus stays on the copy button.

### Polish then (fixed)

- **CP-7** After copying by hand the hint disappears and the dialog gets 24 px lower (a centred one moves by 12 to 14 px) under the pointer. Keep the line's height until the dialog closes.

## First look (2026-12-29)

**Verdict then: pass, with polish** (0 blocks, 6 polish). The owner's complaint is solved: on a plain `http` name every copy button copies, and the toast is readable above every dialog. What is left is how the "copy it yourself" step looks. Reviewed 2026-12-29, build of `agent/manager`, invented data.

**Covered:** Share dialog, *Copy Link* in Shared by You, reset link and pairing dialogs of Administration, place name in the Photos viewer; each once working and once refused by the browser. 390, 800, 1280, 1680 px in Chromium and WebKit; light and dark, three languages. The Share dialog was opened on a plain `http` name as the owner does; the others with the clipboard interface taken away, which is the same case.
**Not covered:** a real iPhone (press and hold), copying in LINE's or Telegram's own browser, the home address card (see `R-125-admin-update-layout.md`).

**Measured:** toast bottom centre, 24 px from the window edge (phone 136, see SH-7), in the top layer in 32 of 32 cases; nothing behind it or in the dialog moves; a press on the toast leaves the dialog open; the focus stays on the copy button; refused: the whole text is selected.

### Polish

| Id | Finding | Expected, actual | Fix |
|---|---|---|---|
| CP-1 | Reset link and pairing: a refused copy opens a second dialog on top of the first one, of nearly the same size (18-372 x 252-528 over 230-550) and a second scrim. The sentence "Shown only once" and the pairing steps are gone from view | `system.md` 28: the field appears in the dialog, under the row of the copy button | Render the field and the hint inline in `ResetLinkDialog` and `PairDialog`; *Copy Manually* as a dialog only where no dialog is open |
| CP-2 | The last line of a reset link is cut in half in that field on the phone (four lines in room for three) | Nothing cut off | One line, as in section 28 (closes SH-10 too) ![](media/R-125/cp-manual.jpg) |
| CP-3 | Refused copy in the Share dialog: "Press Cmd+C to copy" is a toast at the edge of the window and gone after 4.5 s | The hint stands under the field and stays until the dialog closes | Hint line under the field with `role=status`, no toast |
| CP-4 | After copying by hand nothing confirms it | The normal toast on the `copy` event of the field | Listen for `copy`, show the toast, remove the hint |
| CP-5 | Phone, bottom sheet open: the toast covers a sentence of the sheet (131-259 x 584-644) | Top centre, 12 px under the safe area | `dialog.sheet .toast-region { inset: calc(12px + env(safe-area-inset-top)) 0 auto }`; with DR-8 this will hold for the Share sheet as well ![](media/R-125/cp-sheet-toast.jpg) |
| CP-6 | A toast without a button is lopsided: 18 px before the text, 10 after. The same event has two wordings in Chinese (連結已複製 and 已複製連結, 链接已复制 and 已复制链接) | Balanced, one name per thing | `.toast:not(:has(.toast-action)) { padding-inline: 18px }`; use `share.link_copied` for the reset link and drop `admin.acct.copied` |

SH-7 (phone toast floats 80 px above the tab bar) applies to all of these.
