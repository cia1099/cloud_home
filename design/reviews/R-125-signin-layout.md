# R-125 layout review: sign-in, register, waiting, password reset, first run, missing drive (R-006, R-062, R-092, R-094)

**Verdict: pass** (third look 2027-01-01, merge f238774; SI-23 fixed, 0 open; SI-16 not looked at again).

## Third look: SI-23 (2027-01-01, merge f238774)

**Covered:** a folder that was deleted, then its page loaded again; 390 x 844 and 1280 x 800, Chromium and WebKit, English, light; *Files* with 30 folders, and at 390 also empty. **Not covered:** other languages and dark (no text changed), 800 and 1680 px, a real finger and the phone's own keyboard, Safari itself, starting from a search inside a folder that is gone, the area menu on blank space, *Upload Folder* with the picker. In WebKit the clicks were sent as events.

| Way | Found, both engines |
|---|---|
| *New Folder*: button (1280), phone menu (390), N key (both) | `/files`, header and window title "Files". The name field is the first item, whole in the window, focus in it, "Untitled Folder" selected; there within 0.3 s. Typing a name and Return makes the folder in *Files* |
| The same with the list 1.2 s late | The field comes with the list, with the focus in it |
| *Upload Files* with the picker, a dropped file, a dropped folder (390 and 1280) | `/files`, the panel says "To Files" and "Upload complete", every request `201`, the items are in *Files* |

Nothing scrolls sideways. SI-23: **fixed**, no new finding.

![](media/R-125/gone-folder-fixed.jpg) The phone menu on the page of the folder that is gone; the new folder from it; after an upload; the button at 1280 px.

## Second look: SI-20 to SI-22 (2027-01-01, merge ea44b0d)

**Verdict then: pass** (0 blocks, 1 new polish: SI-23).

**Covered:** 390 x 844 and 1280 x 800, Chromium and WebKit, two invented accounts; English light, 简体中文 and 繁體中文 dark for SI-22. **Not covered:** 800 and 1680 px, Safari itself, a real finger, a screen reader. In WebKit the clicks were sent as events. The album was an address with a made-up number, not a real album of A; shares and Explore filters were not opened.

| Id | Result | Found, both engines and widths |
|---|---|---|
| SI-20 | Fixed | B after A, once with A's session lost and once after *Sign Out*: `/settings`, `/admin`, `/shared` and `/photos/albums` open, with their own window titles. A's folder, an album and a search lead B to `/files` |
| SI-21 | Fixed | A presses *Sign Out* in Settings, or from a folder, and signs in again: `/files`. No notice after *Sign Out*, and the first field points to none. At 1280 *Sign Out* in Photos or in its library: `/photos`. A session that ends by itself keeps the page (A's folder after a reload; `/shared` when that was asked for, with "Please sign in again") |
| SI-22 | Fixed | The header says "Files", "文件", "檔案" alone, no "…". On the phone it has no back button. Every button stands where it stands in *Files*, to the pixel (compared in English); header 57 and 56 px high; nothing scrolls sideways. The same when A deletes the folder and loads the page again |

![](media/R-125/signin-start-page.jpg) After *Sign Out*, no notice; the folder that is gone, 390 and 1280 px.

**Photos, then *Sign Out* in Settings on the phone: starts at *Files*. Right as designed**, not a finding. The five tabs of Photos have neither Settings nor *Sign Out*: the person first taps *Drive* (or *Photos Settings* in the Library), and the bar changes to Drive. The mode is the one on the screen when *Sign Out* is pressed, the same rule as at 1280, where *Sign Out* inside Photos leads back to Photos. Photos is one tap away. Now said in `app-spec.md` 8.

### New polish

| Id | Finding | Measured | Fix |
|---|---|---|---|
| SI-23 | On the page of a folder that is gone, *New Folder* does nothing and says nothing, and an upload fails. Not new, but the header now says "Files", and the panel says "To Files" | 1280, Chromium: *New Folder* clicked, nothing appears, no request. A file dropped at 390 and 1280: `404`, "Upload failed, To Files, That item no longer exists." ![](media/R-125/gone-folder-upload.jpg) | On this page both belong to the top folder, as the header says: *New Folder* opens `/files` with the new folder ready to be named; *Upload* and a drop go to the top folder and open `/files`. Not hidden and not dimmed (interaction rule 2). Now in `app-spec.md` 3 |

**Seen, no finding:** in two WebKit runs at 390 px the script stood still at a sign-in. In the one with a picture the email field was empty, the password filled in and no request sent. Tried again 98 times with the same two fields, among them with `/auth/me`, `/health` and the providers answering 1.5 s late, in both engines: the text always stayed. Probably the test tool; worth remembering if somebody reports a field that empties itself.

Against Apple's guidelines (apple-design): the page now starts where a person expects and no sign of loading stays behind (`loading.md`). SI-23 is a button without any answer (`feedback.md`).

## Another person on the same browser: SI-17 to SI-19 (2027-01-01, merge ee61257)

**Verdict then: pass** (0 blocks, 3 new polish: SI-20 to SI-22).

**Covered:** 390 x 844 and 1280 x 800, Chromium and WebKit; the notice and the folder that is gone in English (light), 简体中文 and 繁體中文 (dark). Two invented accounts, A and B. Session lost by *Sign Out*, by reloading without a session, while working, and by the other account in a second tab.
**Not covered:** 800 and 1680 px (nothing of this depends on the width), Safari itself, a real finger, a screen reader. In WebKit the clicks were sent as events, and only the attributes of SI-19 were read, not the resulting description. One WebKit run at 390 stopped waiting for the app after a sign-in (12 s); a complete second run went through, so not counted as a finding.

| Id | Result | Measured, both engines and widths |
|---|---|---|
| SI-17 | Fixed | A leaves from a folder of A. B lands on `/files`, "Files – Cloud Home", after *Sign Out*, after a reload without a session and after the notice of the second tab; on `/photos` if Photos was used last. A after a lost session: back in the same folder. After B was there, A starts at `/files` too |
| SI-18 | Fixed | "This folder no longer exists – Cloud Home", "此文件夹已不存在 – Cloud Home", "這個資料夾已不存在 – Cloud Home". The button leads to *Files*, with the title of *Files* |
| SI-19 | Fixed | `aria-describedby="signin-notice"` on the first field, one element with this id, for both notices. Chromium's accessibility tree: name "Email or phone number", description = the whole notice, in all three languages. Without a notice there is no notice in the page. Place unchanged: 342 wide at x 24, 400 at x 440, 22 px above and below, nothing scrolls sideways |

![](media/R-125/signin-other-person.jpg) B after signing in; a folder that is gone (with SI-22 in the header); the notice in 繁體中文.

### New polish

| Id | Finding | Measured | Fix |
|---|---|---|---|
| SI-20 | A link opened on a shared computer is lost if somebody else was there last. **Partly a gap in my spec**, which did not say which pages belong to a person | A was last (session lost: both engines and widths; ordinary *Sign Out*: Chromium 1280). B opens `/shared`, `/settings`, `/admin` or `/photos/albums` and signs in: `/files`. The same link again: right. On a new browser: right at once | Drop the page asked for only when it names something of an account: a folder, an album, a share, an Explore filter, a search. Keep it for everybody when the address is a fixed page. Now in `app-spec.md` 8 |
| SI-21 | On the phone everybody who signs out finds *Settings* on signing in again, because *Sign Out* is there. Not new; **gap in my spec** | 390, A signs out and in: `/settings`, both engines | Pressing *Sign Out* forgets the last screen: the next start is *Files* or *Photos*. A session that ends by itself keeps it. Now in `app-spec.md` 8 |
| SI-22 | The header of a folder that is gone goes on showing "…", the sign for a name still loading. Not new | "Files > …" at 1280, "…" as the page title at 390, three languages | No crumb for the folder: "Files" alone, as in the top folder (`FilesPage`, `barTrail` empty when the folder is gone) |

Against Apple's guidelines (apple-design): the new title and the notice as description serve `accessibility.md` and `writing.md` (say what happened where the person is). SI-21 and SI-22 come from the same review: start where the person expects, and never show progress that will not end (`loading.md`, `progress-indicators.md`).

## Another account in a second tab (B-018), and window titles (2026-12-31, merge b811ee6)

**Verdict then: pass** (0 blocks, 3 new polish: SI-17 to SI-19).

**The notice, covered:** 390 x 844 and 1280 x 800, light and dark, English, 简体中文 and 繁體中文, Chromium and WebKit (all 24). The other account signed in on the page of a second tab in the first case of each engine, otherwise by request in the same browser; the first tab then opened a folder or another page. The box's refusal is real. Also: a wrong password under the notice, and signing in again.
**Not covered:** 800 and 1680 px, an upload running at that moment (B-018 has its own test), a real finger, Safari itself, a screen reader.

| What | Wanted | Found, both engines |
|---|---|---|
| Text | glossary `error.ACCOUNT_CHANGED` | the same, three languages |
| Place | between sentence and first field, as wide as the fields | 342 wide at x 24; 400 at x 440 |
| Space above and below | the same | 22 and 22 px |
| Height | whole text, nothing cut | English 3 lines, 79 px; Chinese 2 lines, 65 px |
| Whole form in the window | yes | last line ends at 731 of 844 and 711 of 800; no scrolling |
| Contrast | 4.5:1 | light 6.2:1, dark 9.7:1 |
| Color not alone | sign and words | triangle, 18 px, and the sentence |
| Focus | first field; on the phone none, so that no keyboard covers the page | the same |
| Wrong password | notice and error can both be read | notice stays, error above *Sign In*, focus in the first field |
| After signing in again | gone | gone |

![](media/B-018/notice.jpg) English 390 px, 简体中文 390 px dark, 繁體中文 1280 px dark.

Against Apple's guidelines (apple-design): the notice stands where the person has to act next and says what happened, why, and what was lost, without blame (`feedback.md`, `writing.md`: Best practices). Amber is right: nothing is broken, but something was not sent. Nothing to remove.

**Window titles, covered:** English, 简体中文 and 繁體中文, both engines, 1280 px; the answers of approval, status and reset were made up in the browser, shares are real. The title is the heading on the page with "– Cloud Home" on all of these: approval wait, enter the code, too many wrong codes, declined, no answer in time; account pending, not approved; request submitted, registration closed, too many requests; *Forgot password?* and *Check your chat*; `/pending`; a link that is gone; a share that has ended. In English also a folder gone inside a shared folder and a share stopped by its owner. Going back to sign-in gives "Sign in to Cloud Home" again. The *Approved* screen was not looked at (it is there for a moment only).

### Polish

| Id | Finding | Measured | Wanted |
|---|---|---|---|
| SI-17 | Somebody else signs in on the same browser and gets the last folder of the person before: the first thing they see is "This folder no longer exists". After the notice, and just as well after an ordinary *Sign Out*. Not new: the last screen is kept per device, not per account. No name of the folder is shown | `/files/{A's folder}` after B signed in (1280, Chromium) | The last screen belongs to the account. Another account starts at *Files* or *Photos*. **Gap in my spec**, now in `app-spec.md` 8 and `photos-spec.md` 1 |
| SI-18 | The one page that replaces another and still has no title of its own: a folder in *Files* that is gone | "Cloud Home" over "This folder no longer exists", three languages, both engines | `files.gone.title` + "– Cloud Home" |
| SI-19 | The notice is on the page from the start, and the cursor goes to the field below it: a screen reader may read only the field. My judgment, not tried with one. The same for *Please sign in again* | `role=status`, no link to the field | `id` on the notice, and `aria-describedby` with it on the first field |

SI-17 first: a family that shares a computer meets it at every change of person.

## The merged build, verdict then: pass (2026-12-30, commit a6e2970)

SI-11 waited for the owner (Q-R125-manager-2).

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
