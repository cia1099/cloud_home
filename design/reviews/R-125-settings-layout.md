# R-125 layout review: Settings, Devices, Chat Apps (R-012, R-093, R-103, R-113)

**Verdict: pass** (look at v0.6.0-rc.2, 2026-12-29, commit 61055d5; 0 blocks).

## Look at v0.6.0-rc.2 (2026-12-29, commit 61055d5)

Only *Add Phone Number*.

**Covered:** a wrong number, then the country button at the first press; Esc; the button again after leaving the number. 390 x 844 in English, 390 x 560 in 繁體中文 and dark, 1280 x 800 in 简体中文; Chromium and WebKit with real clicks and taps.
**Not covered:** a real finger, a real phone's keyboard, Safari itself, 200 % text zoom, 800 and 1680 px, *Change Phone Number* (the same dialog).

- **Right:** the list opens at the first press; nothing moves while the button is held. The page behind the dialog stays still. The error has 16 px above it.
- **Accepted:** the dialog grows with its list. Phone: the sheet stays on the bottom edge and its top goes from 448 to 70 px (180 to 24 at 390 x 560, where it scrolls inside). 1280 px: 217-582 becomes 36-764, whole inside the window. *Cancel* and *Send Code* do not move at 390 x 844. The double click of SI-15 (`R-125-signin-layout.md`) applies here.

## Second look (2026-12-29)

Merged app of 2026-12-29 (not rebuilt), invented data. No block remains. ST-15 waits for the owner and was not judged.

**Covered:** every card of Settings, email and phone dialogs with the country list, password, Photos switches, Devices, Chat Apps with unlink. 390, 800, 1280 and 1680 px in Chromium and WebKit, light and dark, 简体中文 and 繁體中文 once per screen.
**Not covered:** a real finger on a touch screen, real mouse clicks in WebKit (screen locked, clicks were sent as events), Safari itself, 200 % text zoom, reduced transparency, a linked Google account (ST-12), a failed ffmpeg installation.

| Id | Result |
|---|---|
| ST-1 | Fixed: nothing is wider than the screen; one card width (358 at 390, 676 at 800, 712 at 1280). |
| ST-2 | Fixed: Esc closes only the country list, the typed number stays. |
| ST-3 to ST-7 | Fixed: switches at the end of the row, 28 / 22 px between groups, notes indented. |
| ST-8 | Fixed: a toast confirms, the page stays still, apart from the ruling below. |
| ST-9 to ST-11 | Fixed: *Save* centred on its field, select at the end of the row (phone: full width below), focus in the phone field. |
| ST-12 | Not seen, no linked Google account in the test data. |
| ST-13, ST-14 | Fixed: unlinking uses the common alert (seen for Telegram). |

**Ruling:** switching *Sort into Year and Month Folders* changes the example path below it, which can take one more line and move the rest by 17.5 px (390 and 1280; 0 at 800). Accepted: the person caused it, it happens at the switch, and the text explains the new state. Limit, now in `app-spec.md` 8: only the explanation of the switch itself may grow, by at most one line; nothing else is inserted or moved.

### Polish

- Phone, *Full ffmpeg*: the version chip squeezes the text into a narrow column. Put the chip under the text below 700 px.

**Pictures:** `second/settings-phone.jpg` (before: `st-phone.jpg`).

## First look (2026-12-29)

**Verdict then: changes needed** (1 block, 14 polish). On the phone the whole Settings page is 1.7 times as wide as the screen, so nearly every button on it is out of sight. On wider windows the page works, but its cards have two widths and several headings and notes stick to them. Reviewed 2026-12-29, build of `agent/manager`, invented data.

**Covered:** every card of Settings; change and remove email, add and change phone with the country list, verify with a code, unlink Google, change password; Devices with *Sign Out Everywhere Else*; Chat Apps (connected, not connected, can't be reached, paused), unlink, *Connect LINE*; saving a name, both Photos switches, offline. 390, 800, 1280, 1680 px in Chromium and WebKit; light and dark, three languages, a 29-character name and a 42-character address.
**Not covered:** a failed or running ffmpeg installation, a real text message or chat (chat apps, extra sign-in methods and codes are stubbed answers), real mouse clicks in WebKit (screen locked, clicks were sent as events), the native list of the select on a real phone.

**Measured:** dialogs centred with equal margins (18-372 of 390, 420-860 of 1280) and nothing behind them moves (19 of 19 openings); page centred: 160 and 160 px at 1280; no text cut from 800 px up; closing a dialog loses the focus (AU-2).

## Blocks

### ST-1 Phone: Settings is wider than the screen
- **Where:** `/settings`, 390 px, both engines, all languages, every account.
- **Expected:** one column of 358 px; nothing scrolls sideways (`system.md` 13: columns use `minmax(0, 1fr)`). **Actual:** the content is 653 px wide in 390 (636 in Chinese). *Save*, *Verify*, *Change*, *Remove*, *Sign Out*, the switches and all arrows lie outside; one has to push the page sideways to find them. ![](media/R-125/st-phone.jpg)
- **Cause:** two chips in the card *Full ffmpeg* hold whole sentences (download source, license: 605 px) and `.chip` never wraps. `.page` is a grid whose column grows with its widest child, so one chip stretches every card.
- **Fix:** both: (1) `.page { grid-template-columns: minmax(0, 1fr) }`, so no card can ever widen the page again; (2) show source and license as plain text lines (`.cap`, `overflow-wrap: anywhere`), not as chips; a chip is for one or two words. Tried with wrapping chips: the page is 390 px wide and the rest of the layout holds.

## Polish

| Id | Finding | Expected, actual | Fix |
|---|---|---|---|
| ST-2 | Esc in the country list closes the whole dialog; what was typed is lost | Esc closes the top-most layer only (rule 3) | `event.preventDefault()` as well as `stopPropagation()` in `PhoneField` (the dialog closes on its own `cancel` event) |
| ST-3 | *Photos* and *Video and audio* cards are 640 px, all others 712; the right edges jump by 72 px twice (1048 and 1120 at 1280) | One width ![](media/R-125/st-width.jpg) | Remove `max-width: 640px` from `.sp-wrap` |
| ST-4 | *Sort into Year and Month Folders*: the switch falls under the text, at the left, while the switch below sits at the right; same picture on the phone for *Show in Drive* | Control at the end of the row | `.grow-text { flex: 1 1 0; min-width: 0 }` and `flex-wrap: nowrap` for cells with a switch |
| ST-5 | The first heading of *Video and audio* sits 26 px above its card, the later ones 0 px below the previous card | 28 px between groups (22 on the phone), 8 px heading to card | `display: grid; gap: 28px` for the sub-groups |
| ST-6 | Two headings on top of each other: "Photos", "Uploading from Photos", same size and colour | One heading per card | Keep "Photos"; drop the second one |
| ST-7 | Notes under cards stick to them (0 px) and start at the card edge, not at the text (*Keep at least one way to sign in*, map note, converting note) | 8 px below, indented 16 px like the headings | One class `.group-note { padding: 8px 16px 0 }` for all of them, Administration too (AU-15) |
| ST-8 | Saving a Photos switch pushes everything below down by 38 px (62 in the desktop layout) | Nothing moves; the name card already answers with a toast | Use the "Saved" toast; remove the status line |
| ST-9 | *Save* sits 12 px lower than its field | Centred on the field | `.name-form .btn { margin-bottom: 6px }` for a 36 px button in a 48 px field, 2 px for 44 px; remove the empty error line below the field while there is no error |
| ST-10 | *Download as archive above*: the select fills the row (680 px for "1 GB") with the arrow 2 px from the edge; the card is 123 px high | At the end of the row, 140 px, like System Update (AU-12) | Same select class for both; text and select in one row from 600 px up |
| ST-11 | *Add* and *Change Phone Number* put the focus on the country button | On the number field | `autofocus` on the number input |
| ST-12 | The linked Google account is a second card that touches the first one (0 px) | Third row of the same card | Render it in the same `.cell-list` |
| ST-13 | The same action has two faces: *Unlink Google?* is left-aligned with buttons side by side, *Unlink Telegram?* centred with stacked buttons | One layout for a yes/no question | `ConfirmDialog` for both |
| ST-14 | Phone: language and appearance switches 36 px high, back links 32 px | 44 px | As AU-9; `.chat-back { min-height: 44px }` |
| ST-15 | The order of the page is not the one a person looks for: ffmpeg details (1000 px, a third of the page) stand above *Storage*, *System Update* and *Sign Out* | Account things first, technical ones last | **Spec changed** (`app-spec.md` 8): Profile, Security (Chat Apps and Devices in one card), Ways to Sign In with *Password* as its last row, Language, Appearance, Downloads, Photos, Storage and System (phone), Account; *Video and audio* becomes a row "Video and Audio" that opens its own page like Devices |

Known and valid here as well: DR-4 (offline strip too high), DR-8 (dialogs are not sheets on the phone), SH-7 (toast height), PV-3 (the red button has the focus in *Sign out 26 other devices?*).

**What is good:** the code step, the country list with its three suggestions, Chat Apps (state in words beside the button, reason under it) and Connect LINE are calm, clear and hold in all three languages.
