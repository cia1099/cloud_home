# R-125 layout review: copying (R-123)

**Verdict: pass, with polish** (0 blocks, 6 polish). The owner's complaint is solved: on a plain `http` name every copy button copies, and the toast is readable above every dialog. What is left is how the "copy it yourself" step looks. Reviewed 2026-12-29, build of `agent/manager`, invented data.

**Covered:** Share dialog, *Copy Link* in Shared by You, reset link and pairing dialogs of Administration, place name in the Photos viewer; each once working and once refused by the browser. 390, 800, 1280, 1680 px in Chromium and WebKit; light and dark, three languages. The Share dialog was opened on a plain `http` name as the owner does; the others with the clipboard interface taken away, which is the same case.
**Not covered:** a real iPhone (press and hold), copying in LINE's or Telegram's own browser, the home address card (see `R-125-admin-update-layout.md`).

**Measured:** toast bottom centre, 24 px from the window edge (phone 136, see SH-7), in the top layer in 32 of 32 cases; nothing behind it or in the dialog moves; a press on the toast leaves the dialog open; the focus stays on the copy button; refused: the whole text is selected.

## Polish

| Id | Finding | Expected, actual | Fix |
|---|---|---|---|
| CP-1 | Reset link and pairing: a refused copy opens a second dialog on top of the first one, of nearly the same size (18-372 x 252-528 over 230-550) and a second scrim. The sentence "Shown only once" and the pairing steps are gone from view | `system.md` 28: the field appears in the dialog, under the row of the copy button | Render the field and the hint inline in `ResetLinkDialog` and `PairDialog`; *Copy Manually* as a dialog only where no dialog is open |
| CP-2 | The last line of a reset link is cut in half in that field on the phone (four lines in room for three) | Nothing cut off | One line, as in section 28 (closes SH-10 too) ![](media/R-125/cp-manual.jpg) |
| CP-3 | Refused copy in the Share dialog: "Press Cmd+C to copy" is a toast at the edge of the window and gone after 4.5 s | The hint stands under the field and stays until the dialog closes | Hint line under the field with `role=status`, no toast |
| CP-4 | After copying by hand nothing confirms it | The normal toast on the `copy` event of the field | Listen for `copy`, show the toast, remove the hint |
| CP-5 | Phone, bottom sheet open: the toast covers a sentence of the sheet (131-259 x 584-644) | Top centre, 12 px under the safe area | `dialog.sheet .toast-region { inset: calc(12px + env(safe-area-inset-top)) 0 auto }`; with DR-8 this will hold for the Share sheet as well ![](media/R-125/cp-sheet-toast.jpg) |
| CP-6 | A toast without a button is lopsided: 18 px before the text, 10 after. The same event has two wordings in Chinese (連結已複製 and 已複製連結, 链接已复制 and 已复制链接) | Balanced, one name per thing | `.toast:not(:has(.toast-action)) { padding-inline: 18px }`; use `share.link_copied` for the reset link and drop `admin.acct.copied` |

SH-7 (phone toast floats 80 px above the tab bar) applies to all of these.
