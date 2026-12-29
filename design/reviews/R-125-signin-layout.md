# R-125 layout review: sign-in, register, waiting, password reset, first run, missing drive (R-006, R-062, R-092, R-094)

**Verdict: pass** (merged build, 2026-12-30, commit a6e2970; 0 blocks, 1 polish: SI-16, not looked at again). SI-11 waits for the owner (Q-R125-manager-2).

## The merged build (2026-12-30, commit a6e2970)

**Covered:** Register with a wrong phone number, then the country list: 390 x 560 in English, 简体中文 and 繁體中文 (dark), 1280 x 800 in English. Chromium and WebKit, clicks sent as events in both.
**Not covered:** a real finger, a real phone's keyboard, Safari itself, 200 % text zoom, 800 and 1680 px, double click.

- **SI-14 holds:** 6 px between number and error in every case.
- **SI-13 holds:** at 390 x 560 the whole list is in view (224 to 560), four countries visible, button and number above it (170 to 218). At 1280 x 800 the list ends exactly at the window's edge (464 to 800).

## Sixth round (2026-12-29, commit d7e23d2)

**Covered:** a wrong number and the country button, in Register and in *Add Phone Number*: 390 x 560 in English and in 繁體中文 (dark), 390 x 844 in 简体中文, 1280 x 800 in English with a real double click; choosing a row with one click, a double click and Enter. Chromium and WebKit, real clicks and taps.
**Not covered:** a real finger, a real phone's keyboard, Safari itself, 200 % text zoom, 800 and 1680 px.

| Id | Result |
|---|---|
| SI-13 | **Fixed.** 390 x 560: the whole list is in view (224-560), with the button and the number above it (170-218), in both languages and engines. Where the list already fitted, nothing scrolls. |
| SI-14 | **Fixed.** 6 px between number and error (258 to 264), in all three languages. |
| SI-15 | **Fixed with a mouse.** After a double click the list is open and the country unchanged, also in Settings, where *Canada* lies under the pointer. One click, a double click on a row and Enter still choose. |

![](media/R-125/second/signin-country-fixed.jpg) 390 x 560: list open and after Esc, English and 繁體中文.

### Polish

- **SI-16** Two quick taps on the country button (80 ms apart) still choose a country in WebKit, in Settings at 390 px: WebKit reports the second tap as a first click, so the check on `event.detail` does not see it. Chromium is right. Seen with simulated taps; whether a real iPhone does it was not tested. **Fix if wanted:** ignore a click on a row in the first 300 ms after the list opened, by time. Not tried.


## Look at v0.6.0-rc.2 (2026-12-29, commit 61055d5)

Verdict then: pass, 3 polish (see above).

Only the phone-number form on Register (the same form in Settings: `R-125-settings-layout.md`).

**Covered:** a wrong number, then the country button at the first press; Esc; the button again after leaving the number for the password. 390 x 844 in English, 390 x 560 (the room a phone's keyboard leaves) in 繁體中文 and dark, 1280 x 800 in 简体中文; Chromium and WebKit, this time with real mouse clicks and touch taps in both.
**Not covered:** a real finger, a real phone's keyboard, Safari itself, 200 % text zoom, 800 and 1680 px.

- **Right:** the list opens at the first press, every time. While the button is held down nothing moves (button 452.4 to 500.4 px before and during the press at 1280), and the error appears only after the release. The search field of the list has the cursor. Esc closes the list and gives the focus to the button. Nothing scrolls sideways.
- **Accepted:** the form stands in the middle of the page, so it moves up when the list makes it longer: button 492 to 449 px at 390 x 844, 452 to 418 at 1280, 0 px at 390 x 560. It is the answer to the press, and the button stays in view above its list.

### Polish

- **SI-13** 390 x 560: the list opens below the edge. Only its search field shows (510-558 of 560 px), no country. **Fix:** when the list opens, `scrollIntoView({ block: 'nearest' })` on `.cc-panel`. Tried in the running app, both engines: list 224-560, button and number still in view at 170-218.
- **SI-14** The error stands 0 px under the number; in Settings it has 16. **Fix:** 6 px, `.auth-card .field + [role=alert]:not(:empty) { padding-top: 6px }`. Tried, both engines: 258 to 264 px.
- **SI-15** 1280 px: after the first press the list lies under the pointer in Settings (184-520, pointer at 335), so a double click chooses a country unasked. Ignore a click on a row in the first 300 ms after opening. Read from the measured positions, not tried.

![](media/R-125/second/signin-country.jpg) 390 x 560: wrong number typed, list open (SI-13), after Esc (SI-14).

## Last look (2026-12-29, commit 5e2f279)

- **SI-12 fixed.** After a wrong phone number the cursor stands in the phone field: 390 px in 简体中文 and 1280 px in English, Chromium and WebKit. Light only.

## Second look (2026-12-29)

Build of commit 5a46219 (not rebuilt), invented data. The ten findings are fixed.

**Covered:** sign in, wrong password, register by email and phone number, country list, wrong number, submitted, closed, busy, pending, not approved, approval in the chat (waiting, code, wrong code, declined), forgot, sent, dead link, new password with both errors, done, drive missing; a real box started without a drive. 390, 800, 1280, 1680 px in Chromium and WebKit; light and dark, three languages.
**Not covered:** a real finger on a touch screen, real mouse clicks in WebKit (clicks were sent as events), Safari itself, 200 % text zoom, *Sign in with Google*, the page with a phone's keyboard open, a phone in landscape, and that the box goes on by itself once a drive is plugged in (it asks again without the page moving; no drive was plugged in).

| Id | Result |
|---|---|
| SI-1 | **Fixed.** The box without a drive shows the page: amber drive tile 96 px, title, one sentence, *Try Again*, centred at every width, in the visitor's language. It stood still for 6 s while asking again. |
| SI-2 | **Fixed.** Country button in front of the number, set by the browser's language (US +1, TW +886, CN +86); a wrong number is marked red with "This number doesn't look right for {country}. Check the digits." under it. Esc closes the list and gives the focus back. |
| SI-3 | Fixed: the same picture when the drive goes while the app is open. |
| SI-4, SI-5 | Fixed: app icon 40 px above a state tile, ring 80 px in the code step; the page no longer scrolls (code step 688 of 844 px on the phone, 659 to 673 of 800 at 1280). |
| SI-6 | Fixed: both errors red with the glyph. |
| SI-7, SI-8 | Fixed: links and switches 44 px on touch; two equal halves (169 px each on the phone). |
| SI-9 | Fixed: "Approve this / sign-in in your chat". |
| SI-10 | Fixed: cursor in the first field with a mouse, none on touch, both engines. |

### Polish then (fixed)

- **SI-12** After a wrong phone number the cursor stays where Enter was pressed (the password). Put it into the phone field, the one to correct.

**Pictures:** `second/signin-phone.jpg` (before: `si-nodrive.jpg`).

![](media/R-125/second/signin-phone.jpg)

## First look (2026-12-29)

**Verdict then: changes needed** (2 blocks, 9 polish). The sign-in pages themselves are calm, centred and right in all three languages. The two blocks are at the edges: a box that starts without its drive shows program text instead of a page, and registering with a phone number fails without saying why. Reviewed 2026-12-29, build of `agent/manager`, invented data.

**Covered:** sign in (empty, wrong password), register by email and by phone number, request submitted, closed, busy, pending, not approved; approval in the chat (waiting, code, wrong code, declined); forgot password, link sent, link that does not work, new password, both errors, done; drive missing with the app open and with a box started without a drive; a new box without any account. 390, 800, 1280, 1680 px in Chromium and WebKit; light and dark, three languages.
**Not covered:** *Sign in with Google*, linking accounts and the note for browsers inside other apps (no Google project here); approval timed out and locked; a phone in landscape; the page with a phone's keyboard open. The server's answers for the special cases were stubbed; wrong password, dead reset link, the new box, the refused phone number and the box without a drive are real.

**Measured:** card 400 px (342 on the phone), centred to the pixel in both engines (24 and 24, 200 and 200, 440 and 440, 640 and 640); fields and buttons 48 px; language switch 16 px from the corner, never over the card; nothing scrolls sideways; no text cut.

### Blocks

#### SI-1 A box that starts without its drive shows program text
- **Where:** any address, any browser. **Steps:** start an installed Cloud Home with the drive unplugged (tried with a throwaway installation) and open it.
- **Expected:** the drive-missing page (`system.md` 19, `.state`): amber drive tile, "The drive isn't connected", what to do, and it continues by itself. **Actual:** `{"error":{"code":"DRIVE_UNAVAILABLE","message":"外接硬盘不可用"}}` in the browser, in Chinese for everybody. This is the first thing a person sees after a power cut. ![](media/R-125/si-nodrive.jpg)
- **Cause:** while it waits for a drive the server answers every request with this error, the page itself included (`src/drive/select.rs`, `wait_responder`). The web app is inside the program, so it could be served.
- **Fix (backend first):** while waiting, serve the web app for page requests and keep the error for `/api/`. The web app then shows its own state (see SI-3), tries again every 5 seconds and goes on when the drive is there.

#### SI-2 Registering with a phone number: no country, and an error that names nothing
- **Where:** `/register`, *Phone number*, all widths. **Steps:** type a number as one writes it at home ("0912 345 678"), Create Account.
- **Expected:** the country-or-region button in front of the number, as in Settings, and "This number doesn't look right for {country}. Check the digits." under the field (owner decision, `app-spec.md` 12, item 5). **Actual:** a plain field with the example "+1 555 0134" in every language, then "Some of the details are not valid. Check them and try again." under the password, with no field marked. A person without knowledge of country codes stops here.
- **Fix:** use `PhoneField` of Settings on this page, with its check and its error.

### Polish

| Id | Finding | Expected, actual | Fix |
|---|---|---|---|
| SI-3 | Drive gone while the app is open: the page has the blue "no network" picture, no title, and *Try Again* 36 px | Amber drive tile and title, as Files shows it | `RequireAuth` uses the same `StateView` as Files for `DRIVE_UNAVAILABLE` |
| SI-4 | Status pages carry two tiles of the same size on top of each other: app icon 64 px, state 72 px | One main picture. Mockup: app icon 40 px | `.logo` 40 px, radius 11 on every page that has a state tile or the ring |
| SI-5 | Approval code: the page is longer than the window (58 px at 390 x 844, 73 to 87 px at 1280 x 800); *Cancel Sign-In* lies below the edge ![](media/R-125/si-code.jpg) | Everything in view | Solved by SI-4 plus an 80 px ring in this step; the empty message lines keep no gap |
| SI-6 | New password: "Use at least 8 characters." and "The passwords don't match." are grey like a hint | Red with the warning glyph, as on sign-in | `hint err` and the icon |
| SI-7 | Links *Forgot password?*, *Create Account*, *Sign In* are 17 px high; language and *Email / Phone number* switches 36 px on the phone | 44 px touch area | Padding with a negative margin, so nothing moves; switches as AU-9 |
| SI-8 | *Email / Phone number*: two small buttons at the left of a grey band as wide as the form (171 of 342 px used) | Two equal halves | `.auth .seg button { flex: 1 }` |
| SI-9 | "Approve this sign- / in in your chat" breaks inside the word (phone, English) | Break between words | Non-breaking hyphen in "sign-in" in titles |
| SI-10 | Sign-in and Register start without the cursor in the first field; Forgot has it | Cursor in the first field with a mouse and keyboard | `autoFocus` when `pointer: fine` (on a phone the keyboard would cover the page) |
| SI-11 | A new box without any account opens on "Sign in to Cloud Home"; the first person has to find *Create Account* in the last line | Register first: "Welcome to Cloud Home", "Create the first account.", with *Sign In* in the last line | **Spec added** (`app-spec.md` 8). Needs one fact the server does not send without a session: **backend gap**, `needs_first_account` in `GET /health` |

After a wrong password the message appears and the card grows by 18 px, so everything shifts by 9 px; accepted, because the card stays centred.
