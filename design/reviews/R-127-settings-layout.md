# R-127 layout review: Settings in a new order, Video and Audio page, Add to Album cancelled

**Verdict: pass** (2026-12-31, build of 71b147c, invented data; 0 blocks, 7 polish).

The order is the one of `app-spec.md` 8 at every width, the technical part has left the page, and cancelling *Add to Album* keeps the selection. ST-12 and ST-15 of `R-125-settings-layout.md` are fixed.

**Covered**
- `/settings` and `/settings/media` at 390, 800, 1280 and 1680 px in Chromium and WebKit (light, English); dark, 简体中文 and 繁體中文 on six further combinations of width, engine and account. A 28-character name, a 41-character address.
- Accounts: first account and members, with and without maps, one without a password and with Google linked (written into the throwaway database).
- The new page from its row, with the keyboard, by address, with its back link and the browser's Back; its states loading, failed to load, no ffmpeg, downloading, installation failed, viewer outside the home network (stubbed answers).
- *Change Password* from its row, closed with Esc. *Add to Album* closed with Esc, *Cancel* and a click outside, in Photos and on the map: 16 combinations of width, engine and place, three ways each.

**Not covered:** a real finger, Safari itself, real mouse clicks in WebKit (sent as events), a real ffmpeg installation, real Google sign-in and real map tiles, connected chat apps, 200 % text zoom, reduced transparency, *New Album…* cancelled inside the picker. The WebKit used for the test draws no background blur at all (checked with an empty test page), so blur was judged in Chromium only.

**Administrator and member:** Settings has no separate administrator version; the only difference is *Install ffmpeg* on the new page (password field at home, a sentence away from home). Both were seen.

**Measured**

| What | Value | Wanted |
|---|---|---|
| Sideways overflow, all 28 pages of the main pass | 0 px | 0 |
| Card width at 390 / 800 / 1280 / 1680 | 358 / 676 / 712 / 712, margins equal left and right | one width |
| Between groups | 28 px, phone 22 | 28 / 22 |
| Heading to card | 8 px | 8 |
| Back link | 44 px high, title at the same place as on Devices (86 / 104 px) | 44, same |
| Opening *Change Password* or *Add to Album* | nothing behind moves (8 and 48 openings) | 0 |
| Selection after closing *Add to Album* | 2 of 2 (Photos), 4 of 4 (map), all 48 closings | unchanged |
| Next Esc | clears the selection | as rule 8 |

## The engineer's five points

1. ***Video and Audio* alone after Photos: accepted.** It belongs to neither Photos nor Account, and one row needs no heading above it. On the phone see SE-2.
2. ***Password* + *Change*: right.** Same form as the rows above, the dialog says *Change Password*. "You sign in without a password." is a clear state, but it is a dead end: SE-4.
3. **"Keep at least one way to sign in.": no longer reads correctly.** Below a card that lists email, Google and password it says the opposite of what happens: three ways, and still no *Remove* at the email. The server's rule is about email and phone only. New text in SE-3; the place under the card is right.
4. **Storage and System as two cards on the phone: accepted.** Storage is not a system matter. Its lone card joins *Video and Audio*, SE-2.
5. **Only the new page sets a window title: accepted here, wanted everywhere.** Apple asks for the title to follow the visible pane (`settings.md`, Desktop). Devices, Chat Apps, System Update and the others keep "Cloud Home", so tabs and the Back menu cannot be told apart. SE-5.

## Polish

| Id | Finding | Measured | Wanted |
|---|---|---|---|
| SE-1 | Going back from *Video and Audio* lands at the top of Settings and the focus is lost; the row is far down, so one has to scroll the whole page again. Back link and browser Back, both engines. Older fault of all sub-pages, but it now hits a row near the end | Scroll position 1329 before, 0 after (390 px); 892 before, 0 after (1280 px); focus on the page body | The position from before, focus on the row that was opened. Also for *Storage*, *System Update* and *Administration* on the phone. A fresh visit from the menu starts at the top |
| SE-2 | Phone: two cards with one row each and no heading stand under each other | *Video and Audio* and *Storage*, 56 px each, 22 px apart | One card with both rows; *Storage* stays phone-only in it. The order does not change |
| SE-3 | The note under *Ways to sign in* is wrong about the rule (point 3) | "Keep at least one way to sign in." with three ways listed ![](media/R-127/ways-no-password.jpg) | "Keep at least one email address or phone number." / 至少保留一个邮箱或手机号。 / 至少要保留一個電子郵件或手機號碼。 Only when exactly one of the two is set |
| SE-4 | Account without a password: the Google row says "Set a password or link another method first", but nothing on the page sets one, and the server has no way either (`POST /me/password` needs the current one) | No button in the *Password* row | *Set* in the *Password* row, once the server can do it (`app-spec.md` 11, gap 16). Older gap; the two rows now stand under each other, so it shows |
| SE-5 | Window titles (point 5) | "Cloud Home" on `/settings/devices` and `/settings` | "{page title} – Cloud Home" on every page |
| SE-6 | New page, phone, English: a long label pushes its chip to a second line, at the left | *Able to convert videos to H.264*: chip ends 107 px from the card edge, row 80 px high; its neighbours 16 and 56 ![](media/R-127/media-chip.jpg) | Chip at the end of the row (16 px), the label wraps: `flex-wrap: nowrap` and a label with `flex: 1; min-width: 0`. The Chinese pages are right |
| SE-7 | New page from 800 px: *Install ffmpeg* sits higher than its field; the failed installation is told in the same grey as the text around it | Centre of the button 12 px above the centre of the field (718.9 and 730.9 at 1280) | Same centre, as ST-9 for *Save*; the failure in `--err` with the alert icon, in a line of its own |

SE-1 first: it is the only one a person meets every time.

**HIG review (`apple-design`):** Good; no critical and no high finding. Applied: `settings.md` (general, seldom changed options; title of the pane), `lists-and-tables.md` (disclosure arrow for a row that opens a page; short row text), `accessibility.md` (44 px targets on the phone, all kept). A quiet page is the right answer here; the one accessory to remove is the extra card of SE-2.

**Pictures:** [1280 px](media/R-127/settings-1280.jpg), [phone, dark, no password](media/R-127/settings-phone-dark.jpg).
