# Interaction audit against the seven rules (R-089)

Date 2026-12-06. Scope: every screen and flow designed so far (`design/app-spec.md`, `photos-spec.md`, `collections-spec.md`, `player-spec.md`, the mockups under `design/mockups/`). Rule text and examples: `design/system.md` section 24. Method: each screen was walked with the seven rules, mouse, keyboard and touch; the specs and the clickable mockups were read, not guessed. The apple-design skill was used as the lens (references opened: `drag-and-drop.md`, `undo-and-redo.md`, `modality.md`, `alerts.md`, `sheets.md`, `context-menus.md`, `pointing-devices.md`, `gestures.md`, `feedback.md`, `playing-video.md`, `file-management.md`).

Severity: **High** = a person expects it and it is missing or wrong; **Medium** = inconsistent or a gap with a workaround; **Low** = polish. "Req" says where the fix lives: R-084 to R-087 are the owner's requests (specified in this change set); **new** means the manager should turn the row into a requirement once the owner confirms; **spec** means the fix is a design text change already made in `app-spec.md` or `player-spec.md`.

## Summary

42 violations (16 High, 16 Medium, 10 Low) and 14 rows that record compliant patterns to keep (marked "ok"). 14 violations are already covered by R-084 to R-088. The three patterns behind most of them: (1) actions that exist only as buttons (move, rename, new folder); (2) layers that close only through their own button (preview, dialogs with typed text); (3) the same gesture meaning different things on different screens (long-press, selection in Trash and Shares).

## My Files (grid, list, search, toolbar, selection)

| # | Rule | Finding | Proposed fix | Sev | Req |
|---|---|---|---|---|---|
| F1 | 2 | *New Folder* is reachable only from the empty state and the Upload menu; the toolbar has no button | Toolbar button (tint, next to Upload), phone add menu, empty-area menu, empty-state second entry, shortcut `N` | High | R-084 |
| F2 | 1, 7 | Moving needs Move + a folder picker; the picker is not even drawn, so the only non-pointer path to move does not exist | Drag into folder / breadcrumb / sidebar Files (R-085); draw the Move picker (app-spec 13.2) | High | R-085, spec |
| F3 | 3 | A click on blank space keeps the selection; the grid has no blank area below the last row | Deselect on empty space and Esc; grid and list fill the visible height (R-086) | High | R-086 |
| F4 | 1 | Rename only through the selection bar or menu; people click a selected name or press a key | Click the name of the only selected item (after 500 ms, not a double-click), `F2`, and Enter on a focused row stays "open"; menu item remains | High | new |
| F5 | 2, 6 | Right-click on blank space shows the browser menu; long-press on blank space on touch does nothing | Empty-area menu: New Folder, Upload Files, Upload Folder, Select All | High | R-084 |
| F6 | 6, 7 | Touch long-press on a tile: app-spec says "row menu" and photos-spec says "starts selection" | One meaning on every screen. Proposal: long-press opens the item menu (iOS convention) whose first row is *Select*; the tick circle stays the one-tap way to select. Photos changes to match. Needs owner decision (question 2) | High | new |
| F7 | 4 | Upload overlay and any future internal drag would collide | Internal drag carries its own data type and never shows the upload overlay (R-085) | High | R-085 |
| F8 | 4 | Undo toast lasts 4.5 s and cannot be paused; a person who looks away loses the chance to undo | 7 s, pause while the pointer or focus is on the toast, `Cmd/Ctrl+Z` also undoes the last move, trash or restore for 30 s; toast stays one line | Medium | new |
| F9 | 5 | Sign-out and closing the tab while an upload runs are not covered (only auto-reload is) | Sign-out shows the alert "Uploads are still running" (Sign Out Anyway / Keep Uploading); `beforeunload` prompt while the panel has active items | Medium | new |
| F10 | 3 | Dialogs with typed text (Change Password, Change Phone, one-time code, Share with expiry edited) close on a backdrop click and the text is lost | Dirty dialog ignores backdrop click and nudges (scale 1.02, `--d1`); Cancel and Esc still close; clean dialogs close on backdrop | Medium | spec |
| F11 | 1 | Dragging a file out of the app to the desktop is not offered | P2: `DownloadURL` drag for single files in Chromium; not designed | Low | later |
| F12 | 1 | Sidebar cannot be hidden on desktop (open from the first review) | Toggle and `Cmd/Ctrl+\`, collapsing to the 76 px rail | Medium | open |
| F13 | 7 | Rubber-band (drag from blank space) selection missing | P2 for pointer; the click-vs-drag distinction of R-086 already reserves the gesture | Low | later |
| F14 | 6 | Search results: same selection, but moving and New Folder are meaningless there | Selection and menus work; New Folder absent, items not draggable; the toolbar says why through the "Results for" header | Low | R-084 |
| F15 | 4 | Delete Forever, Empty Trash, Stop Sharing use alerts (correct: irreversible). Move to Trash uses Undo (correct) | Keep. Move by drag and rename conflicts use toast, never an alert (R-085) | - | ok |

## Photos (stream, lightbox, albums)

| # | Rule | Finding | Proposed fix | Sev | Req |
|---|---|---|---|---|---|
| P1 | 3 | Gaps between justified rows and the area below the stream do not clear the selection | Same rule as Files; `Done` still ends "manual" selection mode, an empty click only clears the set | High | R-086 |
| P2 | 3 | The lightbox is full stage and closes only by its button and Esc | The same preview layer as Files (margin, blurred backdrop, backdrop click) on desktop and tablet | High | R-087 |
| P3 | 6 | Long-press = selection here, = menu in Files (see F6) | One meaning (F6) | High | new |
| P4 | 1 | A photo cannot be dragged onto an album in the sidebar or the album grid | P2 proposal: drag selected photos onto an album card or sidebar album = *Add to album* with the same drag image, highlight and Undo toast; not a move (the photo stays) | Medium | later |
| P5 | 1 | Dropping OS files already uploads ("Drop photos to upload"), correct | Keep; internal drags never show it | - | ok |
| P6 | 7 | Month scrubber is pointer and touch; keyboard users can use Home/End and Page keys on the gallery | Documented in photos-spec 12; no change | - | ok |

## Trash

| # | Rule | Finding | Proposed fix | Sev | Req |
|---|---|---|---|---|---|
| T1 | 6 | Trash rows have buttons only: no selection, no Shift range, no right-click menu, no bulk Restore or Delete Forever ("bulk actions not drawn") | Same selection model as Files; selection bar with Restore and Delete Forever (alert for the latter); right-click and long-press menu; Esc and empty-space click clear | High | new |
| T2 | 3 | Empty-space click and Esc behaviour not defined | R-086 applies; Esc clears | Medium | R-086 |
| T3 | 1 | Direct restore (drag a trashed item to a folder) is not offered | P2, needs a backend restore-to-folder (gap). Until then Restore returns to the origin (or root) with Undo | Low | later |
| T4 | 2 | No global action needed; Empty Trash is shown only when the trash has items | Correct: it is a state, not a hidden action; keep it in the toolbar disabled when empty instead of absent so the toolbar does not jump | Low | new |

## Shared (by you, with you) and share dialog

| # | Rule | Finding | Proposed fix | Sev | Req |
|---|---|---|---|---|---|
| S1 | 6 | Share rows: buttons only; no double-click to open, no right-click menu (Copy Link, Open, Stop Sharing) | Same row gestures as Files: click selects, double-click or Enter opens the item, right-click and long-press menu | Medium | new |
| S2 | 6 | Shared with you: opening works; dragging out is meaningless (read-only, no copy endpoint) | Items are not draggable; no New Folder; selection works (Open, Download); not-allowed cursor if a file is dropped there | Medium | R-084, R-085 |
| S3 | 3 | Share dialog, phase 2 (link shown) closes on backdrop: fine (nothing unsaved). Phase 1 with changed expiry or audience: same dirty rule as F10 | F10 | Low | spec |
| S4 | 4 | Stop Sharing uses an alert: acceptable because a link cannot be restored with the same address | Keep; the alert text says the old link stops working | - | ok |

## Settings

| # | Rule | Finding | Proposed fix | Sev | Req |
|---|---|---|---|---|---|
| G1 | 3 | Display name has an inline field with a Save button; leaving the page silently drops an edit | Save on Enter or blur with a "Saved" toast, Esc restores; remove the Save button (a field that applies itself is what Settings pages on Apple platforms do) | Medium | new |
| G2 | 3 | Change Password / Phone / one-time-code dialogs lose typed text on a backdrop click | F10 | Medium | spec |
| G3 | 1 | Appearance and language are changed live (segmented control, menu), correct | Keep | - | ok |
| G4 | 7 | Country picker is a listbox with arrow keys and type-ahead, correct | Keep | - | ok |

## Admin and update

| # | Rule | Finding | Proposed fix | Sev | Req |
|---|---|---|---|---|---|
| A1 | 5 | A running download of the update has no Cancel; the person watches a bar they cannot stop | Cancel while *downloading* (not while installing or restarting); needs a backend cancel (gap) | Medium | new + backend gap |
| A2 | 5 | "Reload when idle (~60 s)" happens without warning, possibly while a preview or an open dialog is on screen | Never auto-reload while a preview layer, dialog, menu, playback or dirty field exists; otherwise show "Reloading in 10 s" with Later on the banner | High | new |
| A3 | 4 | Approve / Reject: Reject is not specified as confirmed; the person is notified, which cannot be undone | Reject asks with an alert; Approve is a direct action with a toast, no confirmation | Medium | new |
| A4 | 6 | Pending accounts list: rows are buttons only | Fine for two actions; keep | - | ok |

## Preview layer (images, video, audio, PDF, Markdown)

| # | Rule | Finding | Proposed fix | Sev | Req |
|---|---|---|---|---|---|
| V1 | 3 | Full-screen layer, closes only by the close button (and Esc) | Layer with margin and blurred backdrop on desktop and tablet; backdrop click closes; phone edge to edge with swipe down (images), Back, close button | High | R-087 |
| V2 | 3 | A Markdown file with unsaved edits would be lost by a backdrop click or Back | Unsaved-changes alert (Save, Discard, Keep Editing) for every close path (R-087, app-spec 13.4) | High | R-087 |
| V3 | 5 | Leaving the preview does not state that playback and Picture in Picture stop | Close, route change, next file, delete, sign-out and `pagehide` pause, release and leave PiP (R-088; player-spec 19) | High | R-088 |
| V4 | 1 | Double-click or pinch to zoom is P2 | Keep P2 but raise to "should": double-click toggles fit / 100 %, wheel + Ctrl zoom | Low | later |
| V5 | 7 | Gallery has swipe, arrows, keys, thumbnail strip (correct) | Keep | - | ok |
| V6 | 2 | Non-previewable files: Enter downloads without a layer | PDF and Markdown are previewable (R-082, R-083); the rest keep "Download" | Low | spec |

## Media player

| # | Rule | Finding | Proposed fix | Sev | Req |
|---|---|---|---|---|---|
| L1 | 1 | Clicking the picture does nothing on desktop (touch toggles the controls) | Pointer: click the picture = play / pause, double-click = full screen (the two pause toggles cancel); touch unchanged (player-spec 19.3) | High | spec |
| L2 | 3 | Player menus (speed, subtitles, More) do not say they close on an outside click | All popovers close on outside click and Esc, one layer at a time (player-spec 19.4) | Medium | spec |
| L3 | 5 | Autoplay Next starts the next track with a visible card and Cancel (good); default on for audio | Keep; it stops with the layer (L3 of R-088) and shows in the Media Session | - | ok |
| L4 | 5 | Media Session: a ghost session may stay after close | Clear metadata and handlers on close (R-088) | Medium | R-088 |
| L5 | 7 | Gestures have button equivalents (arrows, +/-10 s buttons, keys), targets 44 px | Keep | - | ok |

## Upload panel

| # | Rule | Finding | Proposed fix | Sev | Req |
|---|---|---|---|---|---|
| U1 | 5 | Upload is visible and stoppable per file and as a whole: compliant. Minimised pill keeps the ring | Keep | - | ok |
| U2 | 3 | Close while active = cancel all with an alert for more than one running: correct (it destroys work) | Keep | - | ok |
| U3 | 5 | Sign-out and tab close (F9) | F9 | Medium | new |
| U4 | 1 | A completed row cannot be clicked to reveal the file in its folder | Click the finished name = open the folder with the file selected (`?select=`), same as Photos "Show in Folder" | Low | new |

## Public share pages

| # | Rule | Finding | Proposed fix | Sev | Req |
|---|---|---|---|---|---|
| X1 | 3 | An image on the public page cannot be enlarged; if it can, it needs the same layer | Click the picture opens the preview layer (backdrop click, Esc, close) when downloads are allowed or view-only | Medium | new |
| X2 | 5 | The embedded player has no close and stops only when the page unloads | Fine on a single page; the player pauses on `pagehide` only (not on tab switch, so audio can play in the background) and the Media Session shows the control; stated in player-spec 19.2 | Low | spec |
| X3 | 2 | Download is a primary button; "view only" explains itself with a chip | Correct | - | ok |
| X4 | 7 | Language switch is a segmented control, keyboard reachable | Correct | - | ok |

## Open owner questions from the audit

1. F4: is "click the selected name to rename" wanted? It is what Finder and Explorer do, but it can start a rename when someone only meant to select; the 500 ms delay and the double-click guard reduce that.
2. F6/P3: long-press opens the menu (iOS Files, Photos) versus starts selection (Android, current Photos spec). Proposal: menu.
3. T1/S1: confirm that Trash and Shared rows get the full selection model.
4. R-085: when a move hits a name that already exists, should the server rename (like upload) or refuse (today, 409)? The design shows the refusal and keeps the file in place; "Keep both" would need the backend.

## apple-design review of this change set (R-084 to R-089)

Lenses run: accessibility, platform, craft, interaction, writing. References opened: `drag-and-drop.md`, `undo-and-redo.md`, `modality.md`, `sheets.md`, `context-menus.md`, `alerts.md`, plus those listed at the top. The mockup could be checked only by loading it in headless Chromium and reading the DOM (the review environment cannot open screenshots): every new state renders, the smoke test passes (231 routes x 3 languages, no missing keys). Real drag gestures were not driven by an automated browser; that is for the tester.

Rating: **Good**. No Critical finding. Found and fixed in this pass:

| Lens | Finding | Fix |
|---|---|---|
| Interaction (Medium) | `undo-and-redo.md`: "highlight the result of each undo ... content no longer visible". Undo of a move did not say what happens if the person has left the folder | Undo returns to the original folder, selects and scrolls to the items (app-spec 13.2) |
| Interaction (Medium) | `drag-and-drop.md`: "When people drop an item on an invalid destination ... provide visual feedback" was only the cursor | Snap back and source opacity restored over `--d1` (app-spec 13.2) |
| Accessibility (High) | Drop-target feedback was colour (blue ring) only | Text label *Move into {folder}* after 400 ms plus a polite live region; ring 4.7:1 / 5.6:1 |
| Platform (High) | `N` for New Folder: the Finder shortcut `Cmd/Ctrl+Shift+N` opens a private window in browsers | `N` alone, documented as such |
| Platform (Medium) | Unsaved-changes alert stacks a second modal on the preview layer; `modality.md` asks people to be able to dismiss a modal before presenting another | Accepted on purpose: the alert is the confirmation `modality.md` asks for ("get confirmation before closing a modal view" when data would be lost); Keep Editing returns to the layer; no other stacking is allowed |

Left as is, with the reason: dragging out to the desktop (F11) and rubber-band selection (F13) are P2; the sidebar has no folder tree so only the root is a drop target; the media mockups (`photos.html`, `player.html`) still draw the full-stage preview, the specs are updated and the mockups follow when the frontend work starts (flagged in the report).
