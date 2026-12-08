# Chat link, password reset, devices and sign-in methods (R-091, R-092, R-093, R-094)

Mockup: `design/mockups/chat-security/index.html` (static, no network). Open with `open design/mockups/chat-security/index.html` or any static server. The bar at the top switches language (English / 简体中文 / 繁體中文), Light / Dark and Desktop (1080 x 700 frame) / Phone (390 x 790 frame); the dropdown and the pills below it jump to every screen and state. URL form: `index.html?lang=zh-Hant&theme=dark&dev=phone#chat/idle`. Everything in the frame is clickable (Settings cells, toggles, dialogs, Sign Out, Unlink, Disconnect, one-time link). Strings: `mockups/chat-security/i18n.js`, generated into `glossary.md` table I (`bun design/mockups/chat-security/tools/glossary.js`). Tokens and components: `system.md` Part 2 plus section 25.

**Thesis.** Security screens must feel calm and obvious, never alarming: one thing per screen, the state in words (not colour alone), a safe default everywhere. The one memorable object is the **connected-chat card**: a white QR tile (always white, also in dark mode, so cameras can read it) that becomes a green "Connected" card with a masked name.

## 1. Where things live

| Screen | Route | Reached from |
|---|---|---|
| Settings, new **Security** group (3 cells) | `/settings` | sidebar, phone Settings tab |
| Connect Telegram | `/settings/chat` | Settings cell; link in the Devices toggle note |
| Devices | `/settings/devices` | Settings cell |
| Sign-in Methods | `/settings/methods` | Settings cell |
| Forgot password | `/forgot` | link under the password field on `/signin` |
| Set a new password | `/reset/:token` | the link in the chat or the admin-passed link |
| Waiting for approval | `/signin/approve` (state of the sign-in page, not a route anyone can bookmark) | after a correct password on an unknown device with *Approve New Devices* on |
| Link by password | shown in place of `/signin` after a provider sign-in matched an unverified account | Google / Apple sign-in |
| Administration: Accounts, per-row menu *Create Reset Link* | `/admin` | admin |
| Bot messages | not a screen, the copy of what the bot sends (table I10) | |

Settings keeps the R-002 order; the Security group sits above the e-mail/phone list. The R-002 list called **Ways to sign in** (e-mail and phone numbers) is renamed **Email and Phone** (glossary I) because R-093 needs the name *Sign-in Methods* for password / Google / Apple. Phone: the Security group is the same cell list; each sub-page pushes with a back chevron (label "Settings"), and Storage / Administration stay where R-002 put them.

## 2. Connect Telegram (R-091)

States (pills in the mockup): **QR code** (not connected), **Waiting for Start**, **Code expired**, **Chat in use** (refused), **Connected**, **Disconnect alert**, **Bot not set up**, **Loading**, **Error**.

- *Not connected, desktop and tablet.* Left: the QR (196 px in a white tile with 16 px quiet zone, 4 modules minimum), below it "Valid for 9:41" counting down with a text button *Get New Code*. Right: three steps (scan with the phone camera, tap Start in Telegram, this page updates by itself) and *Open Telegram* (the same `https://t.me/<bot>?start=<code>` link, for people who have Telegram on this computer). Below, a grouped list **Can't scan?** with three copyable rows: **Bot** `@name`, **Code** `K7QX-92MD` (set in 22 px mono, tracked), **Message** `/start K7QX92MD`; each row has a 44 px *Copy* icon button (`aria-label` "Copy Code"). The bot name and code are real text, selectable, never part of the image. A line states that only a **private chat** works and groups are ignored.
- *Not connected, phone.* A QR you cannot scan from the same screen is useless, so the primary action is the large *Open Telegram* button (opens the deep link), with the hint "Opens the bot on this phone. Tap Start there." The QR sits behind a text button *Show QR Code for Another Device*. Manual rows stay below.
- *Waiting.* When the code is shown, the page listens (SSE event `chat.linked`, fallback poll every 3 s while the page is visible and the code is valid). A calm blue callout "Waiting for you to tap Start in Telegram…" appears only after the user taps *Open Telegram* or copies the code (we cannot know they started). Nothing keeps polling in the background: leaving the page, hiding the tab or the code expiring stops it (rule 5).
- *Connected.* The page replaces itself without reload: green check tile, **masked display name** (`A••• L•••`: first letter of each word, the rest dots; never the @username or phone), "Private chat with @bot", "Connected Dec 8, 2026", chip *Connected* (icon + word), a one-line privacy note, the three things the chat is for (check list), and *Disconnect* (red tint). A toast "Telegram connected" confirms once. The Settings cell subtitle changes to "Connected: A••• L•••".
- *Disconnect* is an alert (this cannot be undone by Undo because the person must scan again): title "Disconnect Telegram?", text names the consequence including that *Approve New Devices* is turned off, buttons *Disconnect* (destructive) and *Cancel*. Esc, backdrop and Cancel close it. Afterwards the page returns to the QR state with a toast.
- *Code expired.* The QR is dimmed to 18 % with a clock and "This code has expired" on top, an amber callout explains "10 minutes, once", and *Get New Code* is the only action. No automatic new code (a code is a secret and must not appear unseen).
- *Chat in use* (R-091 refusal). Red callout "That chat is already connected to another account" with how to fix it; the QR stays usable (a different Telegram account can scan). The bot says the same in the chat (I10 `bot.refused`).
- *Bot not set up.* Grey chat tile, "Chat is not set up", and "The owner of this Cloud Home needs to set up the Telegram bot… nothing is needed from you." For administrators one more line and a *Setup Guide* button (the toggle in the mockup switches the member / admin view). No QR, no error colour: this is not the user's fault.
- *Loading / Error.* Two skeleton rows with the final footprint; error uses the common state (amber/red tile, one sentence, *Try Again*).

## 3. Forgot password and reset (R-092)

**Request** (`/forgot`): auth card, key tile, title *Forgot password?*, one field (*Email or phone number*, same field as sign-in, pre-filled from the sign-in field when present), primary *Send Reset Link*, text button *Back to Sign In*.

**The answer is one screen, whatever happened** (**Same answer** state): chat tile, *Check your chat*, "If this account has a connected chat, a reset link was sent. The link works for 15 minutes." plus a fixed hint "No chat connected? Sign in with Google or Apple if you linked one, or ask an administrator for a one-time link." The hint is shown to everybody so it does not reveal whether the account has a chat. *Send again in 42 s* is a disabled button with a countdown that runs the same for every identifier, so the page cannot be used to tell accounts apart; pending/rejected/unknown/chat-less accounts take the same code path and time (server rule). Only an **IP** rate limit may change the page (state **IP rate limit**: inline error "Too many attempts. Try again in a few minutes." under the field): it depends on the visitor, not on the account. Per-account limits are silent (the page still shows the same answer).

**Set a new password** (`/reset/:token`): the page first checks the token without consuming it (**Checking link** skeleton, then form or expired). Form: *New password*, *Confirm password* (both `autocomplete=new-password`, show/hide control as on register), the same rule as registration (at least 8 characters, inline error "Use at least 8 characters." while typing, "The passwords don't match." on blur), primary *Set Password*. **Done** shows a green check, "Password changed", and says what happened: other devices were signed out, the chat got a confirmation; *Sign In* is the single action (no auto sign-in: a reset link proves chat access, not that the person is at a trusted device; owner question 3). **Expired / used / unknown** are one state: "This link doesn't work. It has expired or was already used. A reset link works for 15 minutes, once." with *Request a New Link* and *Back to Sign In*. The token never appears in the page text, and the page sets `Referrer-Policy: no-referrer`.

**Admin-issued one-time link** (admin page, section *Accounts*): each account row shows name, e-mail/phone, a status chip (*Active* or *Waiting for approval*, icon + word) and, for active accounts, a neutral chip *Chat connected* / *No chat* so the admin knows whether the person can recover alone. The row's *More* button (44 px, `aria-haspopup=menu`) opens a menu with *Create Reset Link*; for a pending or rejected account the item is disabled **with the reason written under it** ("Not available while the account waits for approval."). The item opens a dialog: "Create a reset link for Ben Wu?" and the sentence that the admin never sees or chooses a password; *Cancel* / *Create Link*. The result phase shows **Link ready**, the full URL (monospace, selectable, wraps), *Copy*, the lifetime and "Shown only once", and (when the person has a chat) the note that their chat was told. Because the link cannot be shown again, **closing without copying is guarded**: backdrop click or Esc first shows an amber line "Copy the link first. It can't be shown again." and only *Done* or a click after copying closes it (rule 3: unsaved work asks first). The same dialog serves the admin chat command `/reset <user>` (the bot returns the link in the admin chat).

## 4. Devices (R-094)

Page: title *Devices*, lead "Where you are signed in. Sign out any you don't recognise.", a cell group of sessions, *Sign Out Everywhere Else*, a one-line note about alerts, then the *Approve New Devices* group.

- **Session row** (min 60 px, grows): device tile (laptop / phone icon, decorative), label from the user agent ("Safari on macOS"), IP, then either chip *This device* (accent, icon-less text) with "Active now · Signed in with password" or "Last active 2 hours ago" and "Signed in Dec 3, 2026". The row of this device has **no** Sign Out button (use the account menu); other rows have a red-tint *Sign Out* button (44 px on touch). A session first seen since the last visit and without a linked chat shows an amber chip *New sign-in* with "Not you? Sign it out and change your password." (users with a linked chat already got the alert and the chat buttons).
- **Sign out one**: immediate, no confirmation (it is reversible by signing in again, nothing is lost); row disappears and a toast "Signed out Chrome on Windows" confirms. **Sign Out Everywhere Else** uses an alert because it hits several devices at once and nobody can undo it: "Sign out 2 other devices?", *Sign Out* (destructive) / *Cancel*. This is the one deliberate exception to "Undo instead of confirmation": there is nothing to restore.
- **Approve New Devices** is a switch inside a list row (HIG toggles: switches belong in list rows). **Disabled until a chat is linked**: the switch is dimmed and the reason is written beside it, never only in a tooltip: "Connect Telegram first, so you can always approve." with the link *Connect Telegram*. When a chat is linked the switch is live; turning it on shows the toast "New devices now need your approval". *Disconnect* on the chat page turns it off (said in that alert). Offline: the switch and Sign Out are disabled and a strip says so.
- **States**: *No chat: toggle off*, *Chat linked* (toggle off), *Approval on*, *Offline*, *Loading* (3 skeleton rows), *Error*. There is no empty state: this device is always listed.
- Alert default: with a chat, new sign-ins are sent there ("New sign-ins are sent to your Telegram chat."); there is no per-user off switch (owner decision: alert by default).

**Waiting for approval (sign-in side)**. After the right password on an unknown device the sign-in card is replaced by: a 120 px progress ring with the chat glyph, title "Approve this sign-in in your chat", "We sent a request to your Telegram chat (A••• L•••). Open it and tap Approve.", a summary line (this device label, IP, "Waiting, 4:32 left" as a visible `role=timer` count-down that does not announce every second) and two actions: *Send Again* (enabled after 30 s, rate-limited) and a text button *Cancel Sign-In* (rule 5: the wait is never out of sight or uncancellable; leaving the page also cancels, and the chat message then says the request expired). Outcomes: **Approved** (green check, "Signing you in…", then the app), **Declined** (red, "The request was declined in your chat. If this wasn't you, reset your password." with *Reset Password* and *Back to Sign In*), **Timed out** (amber clock, "Nothing was approved within 5 minutes…", *Back to Sign In*). The text names the exact timeout; the ring shows the remaining share. Reduced motion: the ring steps once per second without easing.

## 5. Sign-in Methods (R-093)

Page: title *Sign-in Methods*, lead "Every way you can get into this account. Keep at least one.", one cell group with **Password**, **Google**, **Apple**, and a note "Your chat is told whenever a method is added."

- Each row: provider tile (neutral; the mockup uses letters, production Settings rows use the provider's name in text only, official buttons appear only on the sign-in page where each provider's guideline requires them), name, a second line (Password: "Stored on this Cloud Home. Works even without internet."; Google: the linked address; Apple: the address or the relay address, or "Not linked · Hide My Email addresses work too."), and a trailing button: *Link* (accent tint) or *Unlink* (red tint). Password row: *Change Password*, or *Set Password* when none exists (opens a sheet with new + confirm; no current-password field because the session is the proof, and none exists to ask for).
- **Last method protected**: when only one method remains its *Unlink* is disabled and the row shows, in text with a lock icon, "Your only way to sign in. Link another method first, then you can unlink this one." (`aria-describedby` on the disabled button). The server enforces it too.
- **Unlink** is an alert (re-linking needs the provider again, so no Undo): "Unlink Google?" with what still works ("You can still sign in with your password. Your files stay as they are."), *Unlink* (destructive) / *Cancel*, then a toast.
- **Link** opens the provider's own sign-in; success toast "Apple linked" (the chat gets `bot.method_added`). If that provider account is linked to someone else: inline red text on the row "This Apple account is already linked to another Cloud Home account." (state **Provider taken**).
- **Link by password** (sign-in side, R-093 takeover protection): when a Google/Apple sign-in arrives with a verified e-mail that matches an account whose e-mail is *not* verified, the sign-in page shows the link tile, "Link Google to your account", "An account for ann@example.com already exists here. Enter its password once to link Google. After that, either way works.", one password field, the line "This confirms the account is yours.", primary *Link and Sign In*, text *Cancel*. Wrong password: inline "That password is not right." (same wording as sign-in, rate-limited server side, nothing is linked). An account that never had a password (only Google) is not asked for one. Pending accounts stay pending (the status screen of R-062 follows).
- Loading and error states as elsewhere. Phone: rows stack the buttons under the text when the line would wrap (the mockup keeps them trailing; at 390 px the longest zh-Hant row still fits).

## 6. Bot messages (table I10)

Private chat only; the bot writes in the account's language: connected, refused, expired code; reset link (15 min, once, ignore if not you); new sign-in alert with inline buttons **Yes** / **No, Sign It Out** (No answers with the reset offer and a *Send Reset Link* button); approval request with **Approve** / **Decline** (and the sentence that nothing happens until Approve); password changed; method added; admin created a one-time link. Buttons are inline keyboard buttons, never free text. The mockup page "Bot messages" shows them as bubbles.

## 7. Intuitive-interaction rules, applied

1. **Direct manipulation**: the code, bot name and message are selectable text; the QR is the primary gesture on a desktop-to-phone path; rows are the objects (Sign Out sits on the row it affects).
2. **Global actions never hide**: unchanged; no screen here owns *New Folder* or *Upload*.
3. **Click away**: backdrop closes dialogs, menus and alerts; Esc closes the top layer; the only guard is the one-time admin link (unsaved work asks first), and the margin around dialogs (24 px) is a click target.
4. **Show what will happen**: every destructive confirmation names the consequence ("Approve New Devices will be turned off"); results show at once (row disappears, toast). Unlink / Disconnect / Sign Out Everywhere Else keep a confirmation because they cannot be undone.
5. **Nothing runs out of sight**: polling, the approval wait and countdowns are visible, stop on leaving the page, and the wait has *Cancel Sign-In*; toasts self-dismiss after 4.5 s.
6. **Same gesture, same meaning**: *Sign Out* means the same here and in the account menu; destructive = red tint button, destructive fill only in the alert.
7. **Keyboard and touch**: every control is a real button/link in tab order; phone targets are 44 px (switch has an extended hit area), rows have `aria-label`s; Esc, Enter and Space behave as on other dialogs; no gesture-only path.

## 8. Responsive, accessibility, motion

- Desktop (>= 1100): sidebar + 640 px content column, Connect Telegram uses two columns (QR | steps). Tablet (700 to 1099): rail + the same column. Phone (< 700): tab bar, single column, QR behind a button, dialogs become bottom sheets (alerts stay centred cards), buttons in dialogs stack full-width with the primary on top.
- Strings checked in EN / 简体 / 繁體 on every screen and state at both sizes with an automated sweep (504 combinations: no clipped text, nothing outside the frame, 44 px targets on phone). Longest strings: `cs.chat.refused_x`, `cs.fg.sent_alt`, `cs.chat.off_x`; all wrap (`overflow-wrap:anywhere`), nothing is truncated except raw addresses.
- Contrast (computed): secondary text 5.07:1 on surface (light), 4.66 on surface-2, 6.61 dark; tint-button/chip text `--on-tint` 4.86:1 light and 5.08 to 6.16:1 dark (the plain accent only reached 3.89 on the dark tint, so a lighter `#64b5ff` is used); primary button white on #0071e3 4.70:1 in both themes; destructive fill white on #d93a22 4.59:1; error text 4.89 / 6.04, warning 6.20 / 9.72, success 5.10 / 6.43; QR #1d1d1f on white 16.8:1. Status never relies on colour: chip = icon + word; the disabled toggle states its reason in text.
- Focus: 3 px `--focus` ring, 2 px offset on every control; the QR has a text alternative that says it opens the same link as *Open Telegram*; the countdown uses `role=timer` with `aria-live=off`, the answers use `role=status`/`alert`; icon buttons carry labels; switch is `role=switch` with `aria-checked`.
- Motion: dialogs spring in (280 ms), rows fade out 160 ms, ring and shimmer are decoration; `prefers-reduced-motion` removes all animation and the ring steps; the bot answer arrives as a plain content swap.
- Dark mode: QR tile stays white (scanners), glass layers use `--glass-pop`; all colours are tokens.

## 9. API assumed and backend gaps

Assumed from the SPEC rows: `POST /me/chat/link-code` (-> `{code, deep_link, expires_at}`), `GET /me/chat` (state), `DELETE /me/chat`, `POST /auth/forgot`, `POST /auth/reset`, `GET /auth/reset/:token/check`, `GET/DELETE /me/sessions[/:id]`, `POST /me/sessions/sign-out-others`, `PUT /me/settings` (`approve_new_devices`), `POST /admin/users/:id/reset-link`, `GET/POST/DELETE /me/identities`. **Gaps the design needs that the rows do not state:**

1. `GET /me/chat` returns `{configured, provider, bot_username, linked, masked_name, linked_at}`; masking done by the server (the client never gets the full name), plus `last_attempt: "refused"|"expired"|null` so the page can show *Chat in use* (otherwise it stays on "waiting").
2. Live update of the page: SSE event `chat.linked` (or the poll fallback).
3. Sessions: `device_label`, `ip`, `created_at`, `last_seen_at`, `is_current`, `is_new` (not yet acknowledged), `auth_method` ("password", "google", "apple") for "Signed in with …".
4. Pending approval: a `pending_approval` response to login carrying `{request_id, expires_at, chat_masked_name}`, a status endpoint or SSE for approved/declined/timeout, `POST` to resend (rate-limited) and to cancel.
5. Reset: a token **check** endpoint that does not consume the token; the forgot endpoint must answer identically (body, status, timing) for every case; response header for the IP limit only.
6. Admin: `chat_linked` boolean per account in the accounts list; the reset-link response returns `{url, expires_at}` once; per-user message "admin created a link".
7. Identities: list with `provider`, `display` (e-mail / relay address), `unlinkable` (false for the last one); the sign-in response for the password-confirmation case (`link_required` with provider and e-mail).
8. Provider name and bot username come from the server config, not hard-coded, so another chat provider needs no UI change (the page title uses the provider name).
9. QR image generated in the browser from `deep_link` (no network, R-091 says so); the mockup draws a **non-scannable placeholder**.

## 10. Apple-design review (second pass) and what changed

Lenses and references read: `toggles.md`, `alerts.md`, `managing-accounts.md`, `sign-in-with-apple.md`, `modality.md` (plus the always-load set earlier).

- **Fixed: closing the one-time admin link lost it.** `modality.md`: "help people avoid data loss by getting confirmation before closing a modal view". Backdrop/Esc now warn until the link is copied.
- **Fixed: dark primary button was `#0a84ff` (3.65:1).** It uses `--btn-fill #0071e3` (4.70:1) like the rest of the system; tint-button text got `--on-tint` (dark accent text on the tint was 3.89:1).
- **Fixed: switch hit area.** The 51 x 31 switch got an extended hit area (about 65 x 45) to meet 44 px on touch (`toggles.md`: switch only in a list row, kept).
- **Fixed: no sign-in method shown.** `sign-in-with-apple.md`: "Indicate when people are currently signed in … 'Using Sign in with Apple'". The current device row now says "Signed in with password" (needs `auth_method`).
- **Removed** an explanatory note about R-002 that I had put on the Settings screen (mockup meta, not product).
- **Trade-off named.** `sign-in-with-apple.md` says "Don't ask people to supply a password" for Apple sign-in. The owner's takeover rule (R-093) requires one password entry when the local e-mail is unverified; it happens once, only for a matching unverified account, never for Apple users who already have the identity linked, and the text says why ("This confirms the account is yours").
- **Trade-off named.** `alerts.md`: the destructive style is for actions people did not deliberately choose, and alerts are for what cannot be undone. Disconnect, Unlink and Sign Out Everywhere Else are deliberate but irreversible, so they keep a confirmation; the button uses the system's destructive fill for consistency with *Delete Forever* in R-002 (judgment, not an Apple rule).
- **Passed.** Alerts have a title, one explanatory line, no "OK"; the default destructive button is on top and Cancel is always present; modals have a visible way out; the chat card and the approval screen read in one glance; nothing relies on colour alone.
- **Limits.** I verified layout, text overflow, target sizes, contrast and the interactive flows by automated sweeps (504 screen/state/language/theme/device combinations, 12 flow assertions); I could not view the rendered screenshots in this session, so the visual polish (spacing rhythm, the QR tile in dark mode) should be eyeballed once by a person.

## 11. Open questions for the owner

1. **Approval timeout and approval for every sign-in method.** The mockup uses 5 minutes and also asks approval for Google/Apple sign-ins on an unknown device. OK?
2. **Locked-out case.** A person with approval mode on whose Telegram account is deleted cannot approve. Proposal: the admin chat gets `/approval-off <user>` and the admin page gets the same toggle (the admin never sees a password). Do you want it?
3. **Auto sign-in after reset?** I chose no (they sign in with the new password). Say if you prefer automatic sign-in.
4. **Admin link lifetime.** I assumed the same 15 minutes as chat links; an admin who hands it over in person may want 1 hour.
5. **Rename of "Ways to sign in" to "Email and Phone"** (to free *Sign-in Methods*): acceptable?
6. **Telegram wording.** The UI names Telegram because the owner chose it; with another provider the page title would show that name. Fine, or keep a neutral "Chat" label?
7. **New-sign-in "Not you?" flag for members without a chat** relies on `is_new`; confirm the time window (until viewed once, or 7 days).
8. **Password re-check when linking from Settings.** I did not ask for the current password because the session is the proof; stricter option: re-ask the password before Link/Unlink. Choose.
