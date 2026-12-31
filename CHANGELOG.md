# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Fixed
- The half-written file of an upload that was cut off by pulling the data drive is removed a few seconds after the drive is back, without a restart (B-026).
- **Web app: a page that says the drive is not connected picks up by itself (B-025).** Folders, Photos, Albums, Devices and the other pages that were already open load again soon after the drive is back; *Try Again* stays. A hidden tab does not ask. Devices no longer claims that no chat app is connected while the drive is gone, Chat Apps shows the same state as the other pages, the state is centred on Files and Albums too, and the keyboard focus stays on the page when it goes away.
- **Web app: any number of tabs load over plain HTTP (B-027).** A browser opens at most 6 connections to the box, and every tab held one for live updates, so a seventh tab stayed blank. A tab in the background now holds none and loads again when it is shown. Seven or more windows that are all visible at once still reach the limit.

## [0.7.0-rc.1] - 2027-01-01

Release candidate for 0.7.0. Move from Google Drive and Google Photos: drop a folder or an unzipped Google Takeout, and a stopped upload goes on where it was. Settings have a new order, a new box opens on *Create the first account*, and an account made with Google can set a password. Uploads no longer end up in another person's account on a shared browser, and pulling the data drive no longer stops the server. Nothing in `.env` changes. The database is converted when the new version first opens it.

### Added
- **Web app: import from Google Photos (R-121).** An unzipped Google Takeout folder dropped onto Photos (or picked in Settings → Photos) is recognised and offered as an import: each photo once, with the date and place from Google's data, albums and favorites recreated, videos stored next to the photos, and a summary of what came along and what did not. A folder chosen in Settings always shows what will happen before anything is sent. It can be stopped and continued, and running it again adds nothing twice. Descriptions are not imported. A video without Google's data, such as the motion video of a live photo, takes the date of the photo of the same name in its folder. That includes a Pixel motion photo's `X.MP` beside `X.MP.jpg`. Built from published descriptions of Takeout and not yet tried with a real export. New how-to *Moving from Google Photos* on the Setup pages and in the wiki.
- **Web app: folder upload that is safe for a migration (R-120).** A dropped or picked folder is merged into an existing folder of the same name at every level; files that are already there (same name and size) are not sent again, so a stopped upload goes on by adding the folder again; another size is stored under a numbered name, once. Empty folders are created (drop), files keep their modified time, files over the upload limit are named before sending, and system files such as `.DS_Store` are left out of folders. The upload pauses while the box, the drive or the network is away or the drive is full, instead of failing files. New how-to *Moving from Google Drive* on the Setup pages and in the wiki.
- **Web app: a box without any account opens on *Create the first account* (R-128).**
- An account without a password (made with Google sign-in) can set its first one, in the web app with *Set* under Settings → Ways to sign in: `POST /me/password/first` with `new_password` and a fresh proof, either `id_token` from a new sign-in with its own Google account (within 5 minutes, after this session began) or the `code` that `POST /me/password/first/code` sends to a chat linked before this session began. A signed-in session alone is not enough. The linked chat gets a notice with *Not me, remove it*; other devices stay signed in (R-129).
- `POST /files/upload` takes an optional `modified_at` (RFC 3339): the file's original modified time. It becomes `updated_at` (lists and sorting by date show it) and the date of a photo without EXIF; a value that is unreadable, before 1970 or in the future is ignored and the upload still succeeds (R-120).
- `POST /files/upload` takes optional `taken_at`, `latitude` and `longitude` for an image: they become the photo's date and place (new `taken_source` value `import`) and survive rescans. The place wins over EXIF; a camera date (EXIF `DateTimeOriginal`) within 24 hours of `taken_at` is kept, because the two then differ by the time zone only. Invalid values and the place `0,0` are ignored (R-121).
- `GET /usage` (and the SSE `usage` event) has `max_upload_bytes`, the largest file the box accepts (R-120).
- `GET /health` has `needs_first_account`: `true` only while the box has no account at all, so the web app can open on *Create the first account* (R-128). It is `false` when the drive or database cannot be read; a box that started without its drive still answers `503`.

### Changed
- `updated_at` now means when the content was last changed: renaming, moving, moving to the Trash and restoring (also a whole account) no longer change it (R-120).
- `MAX_UPLOAD_SIZE_MB` is now the largest file itself; the request may be up to 64 KiB larger for the multipart framing (R-120).
- **Web app:** with the keyboard, the focused row of a card in Settings shows its whole focus ring again; the window title of the sign-in page names Cloud Home once, and the pages for a dead reset link and a submitted request are named after their heading.
- **Web app:** in the *Cancel all uploads?* dialog, *Keep Uploading* is now the blue button and has the focus (R-120).
- **Web app: Settings in a new order (R-127).** Profile, Security (Chat Apps and Devices in one card), Ways to sign in (with the password as its last row), Language, Appearance, Downloads, Photos, Video and Audio, Storage and System (phone) and Account. *Video and Audio* is now one row that opens its own page at `/settings/media`.

### Removed
- The two unused style guides in `memory/` and the lines about them in `.github/copilot-instructions.md` (R-126, #169).

### Fixed
- Pulling the data drive while the box is running no longer kills the server (B-024, seen on macOS as a `SIGBUS` crash). It stays up, the API answers `503 DRIVE_UNAVAILABLE` (except `GET /health`), and plugging the same drive back in at the same path works without a restart. The database now uses SQLite's rollback journal (`cloud_home.db-journal`) instead of WAL; an existing database is converted when it is opened, and an older version can still open it after a rollback. A completely full drive can now still delete files. Writes are somewhat slower (about 10 to 20% more latency when many run at once, measured on an internal SSD).
- A tap on a superseded or expired sign-in (or sign-in method) button was not answered at all, and Telegram kept the button spinning. The linked chat now gets *This button is no longer valid*, and every tap is acknowledged.
- A chat that was unlinked (by its member, an administrator or `/unlink`) no longer gets follow-ups for a request it had received before, including the 4-digit sign-in code (LINE sent it as a new message). An unpaired administrator also gets no message from a delivery already under way, and no alert while the data drive is unreadable.
- The API takes an optional `X-Account-Id` request header: if it is not the signed-in account, the request is answered `409 ACCOUNT_CHANGED` and does nothing. This is the box's half of keeping a tab that was loaded as one account from sending into another one after a second tab changed the sign-in (B-018).
- A server that is killed, or loses power, in the middle of an upload no longer leaves the half-written file on the drive: it is removed at the next start. Half-written files left by earlier versions cannot be told apart for certain and stay, as do those on a drive whose filesystem has no file locks (B-020).
- `POST /me/reauth` with `id_token` now needs a new Google sign-in (within 5 minutes, after this session began). Before, a token refreshed from an old sign-in was accepted, so an open browser could confirm its own unlinking. A stale sign-in answers `403 REAUTH_REQUIRED`; another Google account now answers `403 GOOGLE_ACCOUNT_MISMATCH` instead of `401` (R-103).
- One-time codes: parallel requests can no longer try a code more than 5 times or use it twice.
- **Web app:** closing *Add to Album* with Esc, *Cancel* or a click outside keeps the selected photos, in Photos and on the map (R-127).
- On a full drive (or disk quota), `POST /files/upload` and `POST /folders` answer `507 INSUFFICIENT_STORAGE` instead of `500 INTERNAL_ERROR`, and a failed upload leaves no partial file and no entry (R-120).
- **Web app:** after another account signed in to the same browser (in a second tab), a tab no longer goes on sending its waiting uploads and imports into that account: it stops everything, sends nothing more and shows sign-in with the reason (B-018).
- **Web app:** folder upload no longer counts `a(1).txt` as already there when the box's file of that name is in fact the `a.txt` of a stopped upload (same size): the content is compared (B-019).
- **Web app:** in *Set Password* the keyboard focus is no longer lost after a refusal, a closed Google window or *Send Again* (R-129); in the report of an upload or import the focus ring of a group no longer runs through its text and a long list can be scrolled with the keyboard in Safari (R-120, R-121).
- **Web app:** when another person signs in on the same browser, they start at their own start page and no longer in the last folder of the person before ("This folder no longer exists"); the map view kept on the device is forgotten too. The same person still returns to the page they were on. A link they open while signed out, such as Settings or Admin, is still opened after sign-in unless it names something of an account (a folder, an album, a share, a search). Pressing Sign Out now forgets the last screen, so the next sign-in starts at Files or Photos and not in Settings (R-125).
- **Web app:** after Sign Out, the next account no longer gets the previous account's map provider until the page is reloaded (R-125).
- **Web app:** the Google account used to sign in, link or confirm is no longer kept in the browser by the Google library after Sign Out; what earlier versions stored there is deleted when the app opens (R-125).
- **Web app:** a folder in Files that is gone names the window after its heading and no longer shows "…" in its header, *New Folder*, *Upload* and a drop on it go to the top folder and open *Files* instead of doing nothing or failing, and a screen reader hears the sign-in notice with the first field (R-125).
- **Web app:** in the report of an upload or import, the focus ring of a long list no longer runs through the first letter of its lines, and the ring of a group header has room above and below with a mouse too (R-120, R-121).
- **Web app:** the screens that replace a page (approval wait, request and account status, *Check your messages* after a password reset request, a folder or share that is gone) name the window after their heading.
- **Web app:** going back to Settings or Chat Apps returns to the same place, with the focus on the row that was opened; every page names the window after itself (R-127).
- **Web app:** the note under *Ways to sign in* now says what the box enforces: keep at least one email address or phone number (R-127).
- **Web app:** on *Video and Audio* the chips stay at the end of their rows, *Install ffmpeg* is level with its field and a failed installation is shown as an error; on a phone *Video and Audio* and *Storage* share one card (R-127).

## [0.6.0] - 2026-12-31

Everything new since 0.5.0.

- **Update soon if you run 0.5.0:** it can erase a restored file. This version fixes that (*Trash: data loss* under Fixed).
- **Shared folders** can be opened, previewed and downloaded as ZIP or tar.gz.
- **Photos** and public folder links have a strip of small pictures under the open one.
- **Copy buttons** work at a plain `http://` home address.
- **Layout** faults are fixed on every screen, on phones and desktops.

**Breaking:** the *Allow downloads* switch and the `can_download` field are gone, and `parent_id` of a shared item is now `null` for recipients. Shares that had downloads off are stopped by this update; share the item again if people should still get it. Nothing in `.env` changes.

### Added
- **Shared folders can be opened and downloaded (R-123).** A public link or a received share of a folder can be browsed (`GET /public/shares/{token}/files`, `GET /shares/received/{id}/files`, both now returning `items`, `path`, `file_count` and `total_bytes`), files inside preview and download like a single shared file (`/public/shares/{token}/files/{file_id}/…`), and `download` on a folder returns it as one streamed archive, ZIP or tar.gz; `HEAD` runs the same checks without packing. Public archives are limited to 2 at a time for the whole box (`429 ARCHIVE_BUSY` with `Retry-After`) and aborted when the visitor stops reading for 60 seconds. `GET /public/shares/{token}` now includes `file_id`.
- **ZIP or tar.gz for shared folders (R-123).** The web app asks for the format. The folder downloads of public links and Shared with You (`GET`/`HEAD /public/shares/{token}/download`, `/public/shares/{token}/files/{file_id}/download`, `/shares/received/{id}/files/{file_id}/download`) take `?format=zip|tar.gz` (default `zip`); any other value is `400 BAD_REQUEST`. Both formats use the same 2 public archive slots.
- **Small pictures on public folder links (R-123).** The image preview there has the same strip. `GET /public/shares/{token}/files/{file_id}/thumbnail?size=64|128|256` (default 256) returns a JPEG for an image inside the shared folder, without signing in: `404` outside the folder or for a stopped link, `410` for an expired one, `400` for a non-image or another size. It does not count as a share access, and `Cache-Control` is `private, max-age=3600`. The box makes at most 2 such pictures at a time; when 200 requests are already being made or waiting, more are refused with `429 THUMBNAIL_BUSY` and `Retry-After: 5`.
- **Web app: the strip of small pictures in every Photos view (R-124).** The full-screen viewer has a row of the view's photos under the open one; click or tap one to go to it.
- `GET /trash` items carry `original_folder`: the name of the folder the item was deleted from, or null for the top level and when that folder no longer exists (R-125).

### Changed
- **Breaking: *Allow downloads* is gone (R-123).** `can_download` is removed from every request and response: every active share allows downloads, and *Stop Sharing* is how access ends. **Shares that had downloads off are stopped by the update**, so nothing becomes downloadable because of it.
- **Breaking:** `parent_id` of the shared item itself is now `null` for recipients, so the owner's folder above it is not revealed.
- tar.gz downloads (shared folders and `POST /files/download`) use the fastest gzip level: photos and videos hardly shrink, so the box's CPU is not spent on them.
- **Web app: Settings and Storage (R-125).** Storage says each figure once, calls what is not yours *Everything else on the drive*, and links to Trash when space is low. Counts are written with thousands separators. Phones get a way back to Settings from Storage, System Update and Administration.
- ZIP downloads that fit the classic format (under 4 GiB and 65,535 files) are no longer compressed.
- **LINE message reserve and the 80 percent notice (R-068, owner answers to Q-R068-designer-1 / 2).** The reserve is now sized by the family: 2 messages per member linked on LINE, at least 5, at most 10 percent of the monthly limit LINE reports (`min(max(2n, 5), limit / 10)`). Reminders and new-sign-in alerts on LINE pause when `used >= limit - reserve`; approval requests and reset links always get the last messages, and a bigger plan does not grow the reserve. The old 90 percent rule is gone. `GET /admin/chat` `quota.reserve_at` is now `limit - reserve` and `quota` gains `reserve` (the number kept). The 80 percent notice (once a month) now goes to every member linked on LINE instead of to the administrators, names the reset date and cannot be turned off; a paired administrator gets it only when their chat is not already a member's LINE chat. `GET /me/chat` gains `quota_warning` on the LINE entry (`null`, or `{level: low | reserve_only | used_up, resets_at}`). The `chat.quota warned` audit event now carries `members=` next to `admins=`.

### Fixed
- **Trash: data loss (B-016).** An item deleted on its own before its folder now stays separate from that folder. *Delete Forever*, *Empty Trash* and expiry of the folder no longer erase it (it keeps its own date and, once the folder is gone, restores to the top level), and restoring the folder, or a removed account, no longer brings it back. Before, such a restored file kept its Trash row and was erased 7 days later. The update drops the rows that point at live files before the first cleanup runs, and moves any live item left inside a deleted folder to the top level. Nothing that is not in the Trash is erased.
- **Web app: downloading several items or a folder as one archive (R-123).** Where the browser has no save dialog (Safari, Firefox, any browser at a plain-http address), *Cancel*, Esc and a click outside now stop the download instead of saving it anyway, and Esc keeps the selection (in Photos and on the map it used to clear it, and the file was saved later). The dialog shows *Preparing…*, then in its place the amount received, keeps the format fixed and the keyboard focus on a button while it works, and a download that breaks off says so instead of "Something went wrong".
- **Web app: last layout faults (R-125).** With a mouse the Map's photo pane is at least 400 px wide, so the selection count no longer lies over *Select All*, and the first selection no longer moves the photos. On a phone the map and photos stay until the sheet has finished moving, the country list opens into view, a double click on the country button picks no country, the error under a phone number on Register has room, the *Download* dialog's rows are 44 px high, and a picture still loading in the preview's strip has its place marked.
- **Web app: Settings was wider than a phone's screen**, which hid its buttons (R-125). Its cards now share one width, and Escape in the country list no longer closes the dialog around it.
- **Trash layout (R-125).** On a phone the days left are read in full. Rows are quieter: a "..." button holds *Restore* and *Delete Forever*, a right-click opens the same menu, a pointer also shows both buttons on the row; wider screens name the folder an item came from. *Empty Trash* stays on the title's line.
- **Photos map layout (R-125).** On a phone, selecting photos no longer moves the sheet (the actions float above the tab bar), the place card is compact with a readable name, and an empty area shows *Show All Photos* as a button. Pins no longer cover each other, offline is said once, and touch targets are 44 px.
- Restoring an item into a folder that has a new item of the same name works (it gets the suffix) instead of failing with an internal error.
- **Several files of the same name at once (B-017).** Uploading or creating folders with one name at the same moment no longer fails with an internal error inside a folder, or leaves items with the same name at the top level: each gets its own name. Renaming, moving and restoring at the same moment keep names apart too, and restoring several items of one name within a second works.
- A Cloud Home that starts without its drive serves the web app instead of raw JSON for pages (R-125). Requests under `/api/` still answer `503 DRIVE_UNAVAILABLE` until the drive appears. The app shows that the drive is not connected, asks again every 5 seconds and goes on by itself.
- **Web app: registering with a phone number (R-125)** has the country or region button of Settings, so a number can be typed as at home, and a wrong one is named under the field.
- **Web app: closing a dialog keeps the keyboard focus (R-125):** it returns to the button, or the menu button, that opened the dialog.
- **Web app: copying by hand (R-125).** When a reset link or pairing message cannot be copied, the field appears in the same dialog instead of a second one; the hint stays under the field, and copying by hand is confirmed.
- **Web app layout (R-125):** Administration (order of the groups, member rows, long names, chat links, address card, *Unlock*), System Update (offline is said once), the account menu on phones, and the sign-in pages (smaller icon over status pictures so the code page fits, larger touch areas, errors in red, cursor in the first field with a keyboard).
- **Web app (R-125), last layout faults:** in an album on a narrower desktop window the number selected and *Done* stay in view; on a phone the names of deleted members are read in full; Escape in an empty search field closes it; after a wrong phone number on *Create Account*, and after *Create Link*, the cursor is where the next step is.
- **Web app: copy buttons work on a plain `http://` home address (R-123).** When the browser cannot copy, the text is left selected with the keys to press, and *Link copied* shows above an open dialog.
- **Web app: the country or region button after a wrong phone number** opens its list at the first press: the error line no longer moves the button away between press and release (on phones, in Settings, it took a second tap).
- **Web app: the map view of Photos.** The phone's photo sheet glides between its heights again, and on wide touch screens the zoom buttons, *Select All* and the selection actions are 44 px.
- **Web app (R-125), phones:** *Unfavorite* in the Photos selection bar is shown whole, and *Show All Photos* on the map leaves no pin under the chip about photos without a location while photos are selected.
- Making a thumbnail refuses pictures over 200 million pixels (as HEIC and AVIF already did) instead of allocating memory for them, and a thumbnail being written can no longer be read half-finished.
- A file or folder can no longer be named `.` or `..`, and an older one is written as `_` inside ZIP and tar.gz downloads.
- ZIP downloads could not be extracted by macOS `ditto` (only the first files came out).
- A ZIP or tar.gz download that failed midway (a file missing on disk, an I/O error) looked complete; the browser now reports a failed download.

### Removed
- Housekeeping (R-126), no change in behaviour: crate features the backend never used (`tower` `full`, now only `util`; the `chrono`/`uuid` bindings of `sqlx` and `serde` support of `chrono`/`uuid`, which also drops one crate from the build), the pre-implementation plan `spec/plan_batch_download_and_image_preview.md`, and statements in `spec/` and `.github/copilot-instructions.md` about things that no longer exist.

## [0.5.0] - 2026-12-25

Everything new since 0.4.0.

- **LINE** works as a chat app next to Telegram, both at the same time. It needs a small relay on your own Cloudflare account and stays off until its keys are set.
- **Chat errors** are quiet and heal by themselves.
- **Google Maps** no longer stays blank on the first open.

**Before you update:** rename `CHAT_BOT_TOKEN` to `CHAT_TELEGRAM_BOT_TOKEN` in `.env` and delete `CHAT_PROVIDER`. Otherwise the box starts with no chat at all.

### Breaking
- **Breaking: chat endpoints and keys are per app (R-068).** The env keys are renamed: `CHAT_PROVIDER` is gone (an app
  turns on when its keys are set) and `CHAT_BOT_TOKEN` is replaced by `CHAT_TELEGRAM_BOT_TOKEN` (Telegram) and
  `CHAT_LINE_CHANNEL_ACCESS_TOKEN` (LINE; it needs `CHAT_LINE_RELAY_URL` and `CHAT_LINE_RELAY_KEY` too, and a partly set
  LINE refuses to start naming the missing keys). Update your `.env` before upgrading: a box that still only has
  `CHAT_BOT_TOKEN` starts with no chat at all. API: `GET /admin/chat` returns `{members_total, apps: [...]}` with one
  entry per app (`telegram`, `line`; each with `enabled`, `state`, `connected`, `bot_username`, `agent_name`,
  `last_checked_at`, `quota`, `members_connected`, `unreachable_members`, `admins`); `POST /admin/chat/pairing` takes
  `{"app"}` and returns it; `POST /admin/chat/check` takes an optional `?app=`; `GET /me/chat` returns
  `{apps: [...], all_unreachable}` with one entry per app; `POST /me/chat/link` takes `{"app"}`;
  `DELETE /me/chat` becomes `DELETE /me/chat/{app}`; `DELETE /admin/users/{id}/chat` becomes
  `DELETE /admin/users/{id}/chat/{app}`; `GET /admin/users` items replace `chat_linked` / `chat_unreachable` with
  `chat_links: [{app, unreachable}]`; the `provider` fields are now `app`. The chat command `/unlink` takes an optional
  app name. The full shapes are in `spec/admin_chat.md`.

### Added
- **LINE on the Administration and Connect pages (R-068).** Administration, Chat group: status chip, agent name, last check with *Check Now*, members connected, the members the chat cannot reach, the *Monthly LINE Messages* card (meter, chip, what happens when they run out), *Pair an Administrator* (QR and `/pair CODE`, closes itself when the pairing arrives) and *Unpair*. Settings, Connect LINE: *Friend added* and the current step follow the box's stage, a red notice when the LINE account belongs to another account, a *Chat is paused* notice while the token is rejected, and "Chat with {name}".
- **LINE: what the Administration and Connect pages need from the box (R-068).** `GET /admin/chat` now also returns
  `bot_username`, `agent_name`, `last_checked_at`, `members_connected` / `members_total`, `unreachable_members`, each
  administrator's `masked_name` and, for LINE only, a `quota` object (`state`, `limit`, `used`, `remaining`, `warn_at`,
  `reserve_at`, `resets_at`, `updated_at`; `null` for Telegram). The box reads LINE's monthly message quota and usage
  hourly and counts its own pushes in between. Default reserve rule: at 80 percent (160 of 200) each administrator gets one
  heads-up a month; at 90 percent (180) the daily reminder and the new-sign-in alert pause so the last messages are kept
  for approval requests and reset links. The two percentages are constants in `src/chat/quota.rs`. New
  `POST /admin/chat/check` ("Check Now") re-checks the credentials and the quota at once. `POST /admin/chat/pairing` also
  returns `bot_username`, `friend_link` and a prefilled `link` for the pairing dialog. Each app in `GET /me/chat` also
  returns `bot_username`, `agent_name`, `state` (so a member sees "chat paused" when the token is rejected) and `stage`
  (`awaiting_friend`, `awaiting_code`, `chat_in_use`). A LINE unfollow or block now marks that person unreachable (R-119)
  and a new friend or a message clears it. Migration `..027` adds two progress columns to the member link codes.
- **LINE relay (R-068).** `relay/line/` is the small Cloudflare Worker + D1 database that receives LINE's webhook
  (checks `X-Line-Signature`, drops redelivered events, answers at once), keeps the events until the box acknowledges
  them with its cursor (or 24 hours pass) and serves the box's long poll. You deploy it once on your own Cloudflare
  account (free plans; steps in `relay/line/README.md`); the channel secret and box key live only in Worker secrets.
  Its tests run locally with `bun run test` and share an event fixture with the box's Rust tests.
- **LINE as a chat app, backend first (R-068).** LINE runs next to Telegram: every chat app whose keys are set runs at
  the same time. The box polls a small relay outbound for LINE events (the relay contract is in `spec/admin_chat.md`) and
  sends straight to the LINE Messaging API: pairing with `/pair`, member links (add the account, then send the code as a
  message), Approve / Reject buttons, reminders, alerts and reset links all work through the same chat core. LINE cannot
  edit a sent message, so after a decision the box sends a follow-up instead. A rejected channel access token or relay
  key is "credentials rejected" and a blocked or unfriended person is "unreachable" (R-119). The monthly message quota
  and the page fields are in the next entry.
- **Every configured chat app runs at once (R-068).** Telegram and LINE no longer exclude each other. Each app has its own
  polling loop, health, credentials state and quota: an app with rejected credentials or in backoff never pauses the
  other app's polling or delivery queue. An account can link one chat per app and an administrator can pair from each
  app; pairing codes and link codes belong to the app they were issued for (a code typed in Telegram only links
  Telegram). Every message for an account (new-device alerts, Approve / Decline requests with the 4-digit code,
  login-method notices, password-reset links, reminders) goes to every chat it has linked, and admin notices
  (registrations, alerts, the quota heads-up) go to every paired administrator on every app. A button answered in one
  chat wins once (the buttons share one single-use token); the copies in the other chats are updated to show the
  outcome and where it was answered ("Answered in LINE · 2026-12-22 14:05 UTC"; on LINE as a follow-up message, which
  counts as a LINE push), and a late tap on an old button gets "no longer valid". Chats marked unreachable are skipped.
  Approve New Devices stays on while the account has any link; when every link is unreachable the member status says so
  (`all_unreachable`). Unlinking one app keeps the others. Removing an app's keys turns it off: its pairings and links
  stay in the database but nothing is sent to them and the status says the app is off. The LINE quota pause of reminders
  and sign-in alerts is per app (Telegram keeps sending). Migration `..028` moves the links into a table keyed by
  (account, app) and keeps the existing ones as they are.
- **Quiet, self-healing chat errors for every chat provider (R-119).** Chat providers now report what kind of failure
  happened and the chat core reacts to the kind. A rejected bot token (Telegram 401) logs one error, shows
  `credentials_rejected` on the admin Chat page, stops polling, re-checks the credentials every 15 minutes and pauses the
  delivery queue without using up message attempts; one line is logged when it recovers. Temporary failures (network,
  timeouts, 5xx, rate limits) back off from 5 seconds to 5 minutes, honour the provider's retry-after, and log the first
  failure, at most one "still failing" line per 10 minutes and one "recovered" line. A recipient who blocked the bot is
  flagged unreachable and no longer sent to; their link and Approve New Devices stay as they are (approval stays
  fail-closed) and the flag clears when they message the bot again. API additions: each app in `GET /admin/chat` gets
  `state`, `state_since` and `admins[].unreachable`; each app in `GET /me/chat` gets `unreachable`; the links in
  `GET /admin/users` items get `unreachable`.

### Changed
- **Chat texts name the outcome (R-068).** The line added to the other chats after a button was answered now says what happened, for example "Approved in LINE · 14:05" or "Declined in Telegram · 14:05" (neutral "Answered" only when the request had no clear outcome); the LINE follow-up message says the same. The admin `/help` lists `/unlink <account> [telegram|line]`, and the `/unlink` reply names the app that was disconnected and mentions "Approve new devices" turning off only when no chat link is left. English, Simplified and Traditional Chinese.
- **Switching New Accounts to Open now asks first (R-117).** A short confirmation says that anyone who can reach the box can
  create an account without approval; Cancel changes nothing. Needs Approval and Closed still apply at once with Undo.
- The LINE and Telegram Setup guides are corrected from a real setup, and a new test (`tests/setup_guides_http.rs`) runs every
  API command of the wiki against the real binary.

### Fixed
- **Google Maps blank on the very first open (R-114, reopened).** The real cause: Google's loader script (`loading=async`)
  fires its `onload` before `google.maps.importLibrary` exists, so the first map was built into a function that was not
  there yet and threw; every later map worked because the SDK had finished by then. The loader now waits for Google's own
  `callback`. The resize observer and size guard added in 0.4.0 did not address this and are removed. Applies to the Map
  view, the lightbox mini map and the place card. Needs a check with a real Google key.

## [0.4.0] - 2026-12-21

Everything new since 0.3.1.

- **Photos:** a map with a split view, photos by place, place names in Chinese, and HEIC and AVIF pictures.
- **Sign-in and security:** Google sign-in through Firebase, a list of your devices, approval of new devices in the chat, and password reset through the chat.
- **Video and audio:** posters, subtitles on shared pages, and conversion for formats a browser cannot play.
- **Installing:** one command installs or uninstalls Cloud Home, and a guide sets up the external drive on Linux.
- **Files:** drag to move, one way to select in every view, and several files download one by one instead of as an archive.
- **Administration:** a switch for new accounts, storage per account, and updates that members can start.

Read **Breaking** before you update from 0.3.1: everybody signs in once more, and `REGISTRATION_MODE` and the old Google sign-in settings are gone.

### Breaking
- **Breaking: the registration mode is stored in the database only (R-117).** `REGISTRATION_MODE` is gone from the
  environment, `.env.example` and the installers (`install.sh` no longer writes it and its printed hint now points at the
  Administration page). With no stored mode, a new box with no account (and no paired chat admin) is `open`, and creating
  the first account stores `approval` in the same transaction; a box that already has accounts is `approval`, so an
  updated box is never opened by accident. A box that set `REGISTRATION_MODE` before is **not** migrated from the
  environment: choose its mode on the Administration page (or `PUT /admin/registration`) after updating. The first-account
  bootstrap rule still applies when the stored mode is `approval` and the table is empty.
- **Breaking: the update endpoints move from the admin password to the member session (R-111).** `GET /admin/update`,
  `POST /admin/update/check`, `POST /admin/update/install` and `PUT /admin/update/settings` are now `GET /update`,
  `POST /update/check`, `POST /update/install` and `PUT /update/settings` (the old paths are gone). Status, check and
  install need a signed-in, approved member (cookie or Bearer token; pending, rejected, deleted and signed-out callers get
  401) instead of `X-Admin-Password`, and are audited with the member's user id (`update.manual_check`,
  `update.install_requested`). Changing mode, window, channel or interval (`PUT /update/settings`) and `force: true` on
  install (it interrupts other members' transfers) still need the admin password and a local or LAN caller; `force`
  without it is refused with 403 `ADMIN_PASSWORD_REQUIRED` / `ADMIN_PASSWORD_INVALID` before anything starts.
  The status gains `started_by`, `last_installed_by`, `last_installed_at` and `busy_transfers` (a count, never whose).
  `scripts/e2e_update.sh` drives the API with a member token.
- **Breaking: admin endpoint refusals carry stable codes (R-112).** A missing `ADMIN_PASSWORD` is `404 ADMIN_DISABLED`
  (was a bare `NOT_FOUND`), a non-local caller is `403 ADMIN_NOT_LOCAL` with `error.details.client_ip` (the address Cloud
  Home saw; was `FORBIDDEN`), a missing password is `401 ADMIN_PASSWORD_REQUIRED` and a wrong one `401
  ADMIN_PASSWORD_INVALID` (both were `UNAUTHORIZED`). Error bodies may now carry an optional `error.details`.
- **Google sign-in onto an unverified password account now asks for that account's password (R-093).**
  `POST /auth/firebase/login` still answers `409 OAUTH_EMAIL_UNVERIFIED_LINK` in this case, but the
  error body now also carries `link_token`, `expires_at` and `email`; nothing is linked yet. The new
  `POST /auth/firebase/link-confirm {link_token, password}` links Google, marks the email verified and signs in
  (approval and new-device rules unchanged; a pending account is linked but still gets `403 ACCOUNT_PENDING`).
  A wrong password answers 401 and never links; the token lives 10 minutes, works once and allows 5 attempts
  (`409 LINK_PROOF_INVALID` afterwards). New table `oauth_link_proofs` (migration 24). The UI must handle the new response.
- **Login tokens now belong to a server-side session (R-094).** The JWT carries a
  session id (`sid`) and every request checks that session, so tokens issued by an
  earlier version stop working and everybody signs in once more after the update.
  The temporary `users.tokens_valid_after` column from the forgot-password work is
  dropped (a new migration) and replaced by sessions. Cookies: besides
  `auth_token`, sign-in now also sets a long-lived HttpOnly `device_token`.
  `POST /auth/login` and `POST /auth/firebase/login` can answer `202
  {status:"pending_approval", request_id, ...}` for a new device when the account
  turned on *Approve new devices*; clients must handle it (poll
  `GET /auth/approval/{request_id}`). `GET /auth/me` and the other user payloads
  gain `approve_new_devices`.
- **Breaking: Google sign-in now goes through Firebase (R-073 backend).** The
  web app signs in with the Firebase web SDK and sends the ID token; the box
  verifies it offline (RS256 against Google's public signing keys, cached on
  disk and refreshed in the background; checks `aud`, `iss`, `exp`, `sub` and
  that the provider is Google) and holds no provider secret. A valid token
  alone gives no access: the account lookup and registration rules are the
  same as before. Removed: `OAUTH_ENABLED`, `GET /auth/oauth/{provider}/authorize`
  and `POST /auth/oauth/{provider}/login|link` (the authorization-code flow).
  New: `FIREBASE_PROJECT_ID`, `FIREBASE_API_KEY`, `FIREBASE_AUTH_DOMAIN`,
  `FIREBASE_APP_ID` (all four or none; optional `FIREBASE_KEYS_URL`),
  `GET /auth/firebase/config` (public web config, 404 when not configured),
  `POST /auth/firebase/login` and `POST /auth/firebase/link` with body
  `{"id_token"}`, and `GET /auth/providers` now returns
  `{"status": "off" | "available" | "unavailable", "providers": [...]}`
  (`unavailable` = configured but Google's keys cannot be reached; login then
  answers 503 `SIGNIN_UNAVAILABLE`). Password login, uploads and shares never
  depend on Firebase, and the server starts without network.
- **Breaking: the web app signs in with Google through Firebase.** "Continue with
  Google" on sign-in and registration loads the Firebase web SDK on demand
  (auth modules only, so password sign-in does not download it), opens the
  Google popup with the config from `GET /auth/firebase/config`, and posts the
  ID token to `POST /auth/firebase/login`. `GET /auth/providers` `status`
  drives the button: `off` hides it, `unavailable` shows it disabled with a
  note. Password sign-in works in every state. The redirect-based OAuth flow
  (`/auth/callback/:provider` page, Apple button) is removed. New dependency:
  `firebase` (Apache-2.0).

### Added
- **New Accounts switch on the Administration page (R-117).** Open, Needs Approval and Closed, each explained in one line,
  with a warning while registration is open. It is only on the Administration page (admin password, home network), never
  on System Update. English, 简体中文 and 繁體中文.
- **The refused Administration page shows the home address (R-118).** When Administration is refused because the caller is
  not at home, the page shows "At home, open this address" with `http://<hostname>.local:<port>`, the IP fallback, Copy
  buttons and a QR code, plus one line on why the public address does not count as home. *Open Setup Help* now opens the
  report site's Setup guide.
- **System Update in the Photos sidebar (R-111).** The entry sits at the bottom of the Photos sidebar with the same update
  dot. Mode, window, channel and *Install anyway* tell a member "Ask your administrator to change this" instead of
  failing.
- **Installer opens the home network and prints the addresses (R-118).** A new `.env` written by `install.sh` (Linux and
  macOS) now gets `SERVER_HOST=0.0.0.0`: with a terminal the installer asks (default yes), without one (or with
  `--no-prompt`) it says that it opened the home network. `--local-only` keeps `127.0.0.1`. An existing `.env` is never
  touched. On Debian and Ubuntu the Linux installer installs and enables `avahi-daemon` with `apt` when it is missing (asks
  first with a terminal, says what it does without one; without `apt-get` it prints how to install it), so that
  `http://<hostname>.local:<port>` works. macOS answers `.local` natively. At the end both installers print
  `http://<hostname>.local:<port>` and the fallback `http://<lan-ip>:<port>`. This is plain HTTP for the home network
  only; the way in from outside stays a reverse proxy with HTTPS, and administration stays home-network only.
- **`GET /system/address` (R-118).** For signed-in approved members: `{hostname, port, lan_ips, mdns_name}`, the private
  IPv4 addresses of the box itself and its `<hostname>.local` name. It never returns `PUBLIC_BASE_URL` or any public domain.
  Signed-out and pending callers get 401. No new dependency (`libc`).
- **Registration switch on the Administration page API (R-117).** `GET /admin/registration` and `PUT /admin/registration`
  (`{"mode":"open|approval|closed"}`) read and change the registration mode. They sit behind the admin password and the
  home-network check like the other admin actions and are not part of the member-visible `/update/*` endpoints. Every
  change is audited (`admin.registration_mode`, with the old and new mode) and, when a chat provider is configured, sent
  to the paired admins as a chat message. Migration `0025` adds the `app_settings` table that holds the mode.
- **`GET /admin/users` shows storage (R-112).** Each account has `bytes_files`, `bytes_trash`, `file_count`, `trash_file_count` (files in the trash, for the purge confirmation) and, for
  deleted accounts with files still in the trash, `trash_expires_at`; the list has `drive_total_bytes` and
  `drive_free_bytes` (same source as the Storage page). Computed by one grouped query, never per account.
- **Map keys live in the main `.env` (R-115).** `MAPS_GOOGLE_API_KEY`, `MAPS_GOOGLE_MAP_ID`, `MAPS_AMAP_KEY` and
  `MAPS_AMAP_SECURITY_CODE` are read from the environment like every other setting. The first release candidates read
  `~/.config/cloud_home/maps.env`: if you made that file, move its lines into `.env` (installed service:
  `/opt/cloud_home/.env`) and restart. The AMap security code stays on the server and is never returned or logged.
- **Uninstall (R-109).** Both installers take `--uninstall` (piped: `curl -fsSL .../install.sh | sudo bash -s -- --uninstall`);
  it is safe to run twice and on a half-installed box. Linux: stops and removes the service and the
  `cloud_home.service.d` drop-in, saves `.env` as `/root/cloud_home.env.bak-<time>` (mode 600, only the path is printed),
  backs up `/etc/fstab`, removes only the lines ending in `# cloud_home` (checked with `findmnt --verify`, backup restored
  on failure) and unmounts the drive, removes the mount point only if `setup-drive.sh` created it and it is empty, removes
  `/opt/cloud_home` and the `cloudhome` user and group. macOS: unloads and removes the LaunchDaemon, saves `.env` in the
  service user's home, removes `/opt/cloud_home`. The `cloud_home_data` folder on the external drive is never touched by
  default (its location is printed; reinstalling on the same drive picks it up). `--purge-data` deletes it too, but only
  after the drive label (macOS: volume name) or `DELETE` is typed at the terminal (`/dev/tty`, so the piped form works);
  without a terminal it refuses and deletes nothing. A drive is never formatted. `--help` now documents all options, and
  `setup-drive.sh` records the mount points it created (`cloud_home.service.d/created-mount-points`). Covered by
  `scripts/e2e_install.sh` (install, uninstall, reinstall with data kept, twice, purge refusals, fstab backup and restore).
- **Guided external-drive setup on Linux (R-108).** New `setup-drive.sh`, attached (signed with the release key) to every
  release: `curl -fsSL .../setup-drive.sh | sudo bash`, or with `--drive /dev/sdb2`, `--mount-point DIR`, `--yes`.
  It lists external drives, unmounts a desktop automount under `/media/<user>/`, backs up `/etc/fstab` and writes one
  UUID-keyed line (exfat, ntfs via ntfs3, vfat, ext4, xfs, btrfs; numeric `uid`/`gid` of `cloudhome`), mounts it, checks
  that `cloudhome` can create and delete a file, and adds a systemd drop-in `RequiresMountsFor=` so the service never
  starts without the drive. It never formats a drive, is safe to run twice, and restores the fstab backup on any failure.
  `install.sh` now offers, on a fresh interactive install, to set the admin password (`ADMIN_PASSWORD`), allow LAN access
  (`SERVER_HOST=0.0.0.0`) and run the drive setup (downloaded and signature-checked first); `--no-prompt` turns this off.
  macOS needs no equivalent; its install script now documents the Full Disk Access step for external volumes.
- **One-command install (R-107).** `curl -fsSL https://github.com/cia1099/cloud_home/releases/latest/download/install.sh | sudo bash`
  now works: both installers (`packaging/linux/install.sh`, `packaging/macos/install.sh`) run their whole body from one
  function called on the last line, so a truncated download executes nothing, and they never read stdin.
  New options: `--channel stable|beta` (beta = the newest release including `-rc` pre-releases, found through the GitHub
  Release list without needing `jq`) and `--version X.Y.Z[-rc.N]` (exactly that release; cannot be combined with
  `--channel`). The choice is written to the generated `.env` as `UPDATE_CHANNEL`. The minisign check of the manifest is
  unchanged and mandatory for every option. Test hook `CLOUD_HOME_BASE_URL` now stands for the releases root
  (`.../releases`), and `CLOUD_HOME_API_URL` replaces the Release list endpoint.
- The release workflow attaches the installers to every GitHub Release as `install.sh` (Linux) and `install-macos.sh`.
  `releases/latest/download/` skips pre-releases, so the stable one-liner installs the newest
  stable release; for a pre-release use `--version` or `--channel beta`, see the wiki Installation page.
- `scripts/e2e_install.sh` covers the piped form, both channels, `--version`, bad options, truncated scripts and bad
  signatures under every option (212 checks).
- **Map view says when the key is rejected, and the selection bar names the group (R-099, R-105).** A refused Google or AMap key now shows a message with a link to the Maps setup guide instead of a grey map. After Select All the bar reads for example "24 selected · Thu, Dec 5" (the day or place in Photos, the folder in Drive, "in this area" in the Map).
- **Photos map viewport filter (R-099).** `GET /photos` (and `/photos/timeline`,
  `/photos/count`) accept `bbox=west,south,east,north` in WGS-84 degrees and
  return only the caller's own photos whose GPS is inside the box; photos
  without GPS are excluded. `west > east` means the box crosses the
  antimeridian. Sort order and cursor paging are unchanged. An invalid box is
  400.
- **Map split view (R-099, UI).** The *Map* choice of Photos is now a split view: the
  map and a grid of the photos in its visible area (newest first, under day headers),
  side by side on a wide window and as a draggable three-position sheet on a phone. The
  grid follows the map once it stops moving. A click on a pin or cluster scrolls the grid
  to its photos and highlights them (ring and pin glyph); hovering or focusing a photo or
  a pin lights the other side. Selection happens in the grid (click, Shift and Cmd/Ctrl
  click, drag box, *Select All in This Area*), is by photo id and survives panning and
  zooming (the bar says how many selected photos are outside the area), and acts through
  the existing calls: add to album, download, share (one photo), move to Trash with Undo.
  A click on the map moves the place card and keeps the selection. The place card is docked
  above the grid (a compact row on a phone). The grid's photo details come from
  `GET /photos?bbox=west,south,east,north` (WGS-84, `west > east` crosses the
  antimeridian); the provider adapter reports its visible area in WGS-84 (converted from
  GCJ-02 for AMap and Google in mainland China). In the lightbox the
  place card's strip ends with *Open in Map*.
- **Place names in Simplified and Traditional Chinese (R-104 d).** The offline city
  table gains a Simplified and a Traditional Chinese name per city (GeoNames
  alternate names, CC BY 4.0; missing Traditional names are converted from the
  Simplified ones with OpenCC, Apache-2.0, in the one-off `scripts/build_cities.py`,
  not in the program). The language comes from the request's `Accept-Language`
  header (the UI sends its own language there); cities without a Chinese name, and
  every other language, keep the English name. `GET /photos/places` city `name` is
  now localized (`place` stays the English filter key) and photo items gain
  `place_name`.
- **Maps provider per account (R-104 e).** `GET` and `PATCH /me/photos-settings` gain
  `maps_provider` (`google`, `amap` or `unset`; new migration, stored on the user).
  `GET /maps/config` gains `choice` and `effective_provider`: the account's choice if
  that provider is set up, otherwise Google, except AMap when `Accept-Language` is
  Simplified Chinese and both are set up; one configured provider is always the
  effective one, none gives `null`.
- **Security follow-ups (R-103).** *Approval code:* see *New-device approval needs a code*. *Admin can remove a
  member's chat link:* `DELETE /admin/users/{id}/chat` and the admin chat command
  `/unlink <user>` run the member's own disconnect (*Approve new devices* turns off),
  are audit-logged, and the member sees `chat_unlinked_by_admin` at the next sign-in
  (`POST /me/chat/unlinked-notice/dismiss` clears it). *Sign-in methods:* linking one
  (Google link, or Google sign-in joining an existing account) sends the member's chat
  a notice with *Not me, remove it* (unlinks it and signs out the session that added
  it). New `DELETE /me/identities/{provider}` unlinks a method: with a linked chat it
  must be approved there (`202`, poll `GET /me/identities/unlink-requests/{id}`),
  without a chat the session must have signed in or re-authenticated within 10
  minutes (`POST /me/reauth` with the password or a linked Google ID token, else `403
  REAUTH_REQUIRED`); the last method can never be removed (`409
  LAST_SIGN_IN_METHOD`). `POST /me/sessions/seen` clears the *Not you?* flag of other
  sessions once the Devices page was viewed (it still expires after 7 days). Migration
  `…0021_add_security_followups.sql`.
- **Security follow-ups (R-103, UI).** The new-device wait asks for the 4-digit code
  after Approve (tries left shown, locked after three wrong codes); Settings lists
  linked Google/Apple methods with *Unlink* (chat approval wait, or a password/Google
  re-confirmation when no chat is connected); the admin Accounts list has *Remove Chat
  Link*; a dismissible bar tells a member an administrator disconnected their chat; the
  Devices page marks sessions as seen.
- **Place card and Directions on the Photos map (R-099, UI).** A click on a pin, a
  cluster or any empty point of the map opens a place card: the name (the provider's
  address lookup in the browser, with the offline city and country shown first and
  kept when the lookup fails or the browser is offline), the coordinates, the date
  range and a strip of the photos taken there or nearby (a tap opens the lightbox).
  The lightbox's place name opens the same card. *Directions* is a plain link to the
  chosen provider's own route planner (Google Maps, AMap with the GCJ-02 position in
  mainland China, or a `geo:` link on a non-Apple phone without a provider; on iPhone,
  iPad and Mac a second *Apple Maps* button, the only one when no provider is set up,
  with GCJ-02 in mainland China) with the place as
  the destination and no start, so the provider uses the person's location; it is
  only requested when the person clicks it. A click on a cluster does not
  zoom in (the card has a *Zoom In* button, and double-click zooms);
  the Map privacy sentence also says that a clicked spot is sent to the provider.
- **Box selection in the file icon view (R-098).** Drag from empty space to draw a
  selection rectangle; Shift or Ctrl/Cmd toggles against the current selection, the
  view scrolls near the top and bottom edge, Esc cancels.
- **One selection model in every view (R-105, UI).** The selection box now also works in
  the Drive list view (it starts in the 12 px gutters beside the rows or below the last
  row; dragging a row still moves files) and in Photos (By Date and By Place; it may start
  on a photo). On a touch screen, press and hold selects an item in Drive, Photos and
  the Map grid, and sliding the finger across more items selects them (sliding back
  shrinks it; a hold on a selected item slides to deselect; near the top or bottom edge
  the view scrolls). First use shows a one-line hint. Esc clears the selection in Photos
  wherever focus is. Cmd/Ctrl+A in Photos selects the day or place of the photo in
  focus, never the whole library (before: every loaded photo).
- **Devices, sessions and new-device sign-in alerts (R-094 backend).** Every
  sign-in creates a session (device label from the user agent, IP, created, last
  seen). `GET /me/sessions` lists them (this one marked `is_current`, recent
  new-device ones `is_new`), `DELETE /me/sessions/{id}` signs one out,
  `POST /me/sessions/sign-out-others` signs out the rest; signing out, revoking,
  expiry and a password reset end the session at once, including a live
  `/events/stream`. A device is recognised by a random device token in a
  long-lived HttpOnly cookie, stored hashed per account (no fingerprinting).
  Signing in from a device without one sends the linked member chat "New sign-in
  ... Was this you?" with **Yes** and **No, sign it out** (No ends the session,
  forgets the device and offers a reset link); alerts are limited to 5 per
  account per 15 minutes and audit-logged. `PUT /me/settings
  {approve_new_devices:true}` (only with a linked chat, else `409
  CHAT_NOT_LINKED`; disconnecting the chat turns it off) makes a new device wait
  until **Approve** is tapped in the chat: 5-minute timeout, `GET
  /auth/approval/{request_id}` polls (see *New-device approval needs a code*), plus `/resend` (30 s apart, 3 times) and `/cancel`.
- **Forgot password through the linked chat (R-092 backend).** `POST /auth/forgot`
  takes an email or phone number and always answers the same (`200 {ok:true}`)
  whether the account exists, is pending/rejected or has no chat; the lookup and
  the send run in a background task so timing does not differ either. An active
  account with a linked chat (R-091) gets a reset link in that private chat:
  random token stored hashed, 15 minutes, single use, one live token per account,
  limited to 3 per account (silent) and 10 per source address per 15 minutes
  (`429 RATE_LIMITED`). `GET /auth/reset/{token}/check` reads a token without
  consuming it; `POST /auth/reset {token, new_password}` sets the password (at
  least 8 characters, no auto sign-in), after which the old password and every
  earlier login token stop working and the chat gets a confirmation (a new
  per-account session revocation, see R-094). Invalid,
  expired and used tokens give `409 RESET_LINK_INVALID`. Admin path: the admin
  chat command `/reset <user>` and `POST /admin/users/{id}/reset-link` create a
  one-time link valid 15 minutes (`409 ACCOUNT_NOT_ACTIVE` for pending, rejected or
  deleted accounts); the admin never chooses or sees a password. Everything is
  audit-logged (`auth.reset`).
- **File area: New Folder everywhere, drag to move, click to let go (R-084, R-085,
  R-086; web app only).** *New Folder* is in the toolbar of every folder (phone: the
  Upload menu), the right-click or long-press menu of blank space and the `N` key, and
  creates the folder through an inline name field (Esc cancels, the server's own
  rename of a duplicate is shown). Files, folders and the whole selection can be
  dragged onto a folder, a breadcrumb segment or the sidebar *Files*; a toast with
  *Undo* (also Cmd/Ctrl+Z for 30 s) reports the result. There is no batch move
  endpoint, so the moves are sent one by one, two at a time; a name that already
  exists in the target is refused by the server (409) and the item stays. A click on
  empty space or Esc clears the selection (My Files and Photos).
- **Member chat link (R-091 backend).** A signed-in member can connect their own
  Telegram chat: `POST /me/chat/link` returns a one-time code (8 characters,
  10 minutes, single use, stored hashed) with the bot username and the deep
  link `https://t.me/<bot>?start=<code>`; `GET /me/chat` reports
  `{configured, linked, chat_name (masked), linked_at}`; `DELETE /me/chat`
  disconnects. The bot accepts `/start <code>` in private chats only (groups
  are ignored), one chat per account, and a chat linked to another account is
  refused; wrong, expired or reused codes get a short refusal and share the
  admin pairing rate limits. A link grants no admin rights. New migration
  `…0018_add_member_chat_link.sql`; the bot username comes from Telegram
  `getMe`.
- **Photos by place and photo map (R-099 backend).** `GET /photos/places`
  groups the account's photos country, then city (offline place data), both
  sorted by number of photos, with a cover and the newest date per group and a
  `no_location` group for photos without a place; `GET /photos` and its
  siblings gain `country` and `no_place` filters. `GET /photos/map` returns
  the coordinates of the caller's own photos with GPS (at most 20,000, newest
  first). Every `gps` object now also carries `gcj02_latitude` and
  `gcj02_longitude`, set only for points in mainland China, where the AMap and
  Google road maps are offset (GCJ-02) and WGS-84 pins would be misplaced.
  Map keys are optional; the server starts without them: `GET /maps/config` lists the
  configured providers (Google, AMap) and their browser keys, and AMap's
  security code stays on the server behind the
  `GET /maps/amap/service/{path}` proxy. The server never sends photo
  coordinates to a third party.
- **Save text file content (R-083 backend).** `PUT /files/{id}/content`
  replaces a text file's content (the raw request body, UTF-8, at most 5 MiB)
  so the web app can edit Markdown. Owner-only; `If-Match: "<updated_at>"` is
  required and a stale version gets 412 `PRECONDITION_FAILED` (two tabs cannot
  overwrite each other; a missing header is 428). Not enough free disk space is
  507 `INSUFFICIENT_STORAGE`. The write is atomic (temp file, fsync, rename
  with the database update in one transaction) and sends the usual SSE
  `Updated` event. Folders, non-text files and files in the trash are
  rejected.
- **HEIC and AVIF photos (R-077, approved as A-008).** iPhone HEIC and AVIF
  images now get dimensions, an EXIF date taken (HEIC), and thumbnails (all
  sizes including the 2048 lightbox), so they show in Photos instead of a
  placeholder. Decoding is pure Rust with no system library, so packaging is
  unchanged. New dependencies: `zune-heic` (HEIC, MIT OR Apache-2.0 OR Zlib)
  and `avif-rust` (AVIF, MIT). Only corrupt files keep the placeholder (null
  dimensions, thumbnail 400). Files over 200 megapixels are refused. An
  additive data migration (`20240101000016_rescan_undecoded_images.sql`) makes
  the startup backfill re-read images that could not be read before.
- **Media posters, tags and ffmpeg detection (R-076 backend, slice 1).**
  `GET /files/{id}/media` returns duration, size, audio tags (title, artist,
  album) and `has_poster`; `GET /files/{id}/poster` returns a JPEG poster frame
  for videos or the embedded cover art for audio. Results are made lazily,
  cached per account under `users/{owner}/.media/`, never recomputed, at most 2
  at a time, and removed when the file is deleted for good. The same endpoints
  exist for files shared with you (`/shares/received/{id}/files/{file_id}/media`
  and `/poster`) and for public share pages (`/public/shares/{token}/media` and
  `/poster`; 403 when the link forbids downloads). Audio tags and covers are
  read in pure Rust (new dependency `lofty`, MIT/Apache-2.0) and need no extra
  program. Video posters use the optional external program `ffmpeg`, which is
  only ever run as a child process, found from `FFMPEG_PATH`, `PATH`, the usual
  Homebrew/system folders or a downloaded copy; without it videos simply have no
  poster and nothing errors. `GET /media/capabilities` (any signed-in user)
  tells which ffmpeg is used (`system`, `downloaded` or `none`) and, in plain
  words, which formats (H.264, HEVC, AAC, MP3, JPEG, HLS, fragmented MP4) and
  features (video posters, audio covers, H.264 conversion) work or what is
  missing. ffmpeg runs with a protocol and demuxer allow-list so an uploaded
  file cannot make it read other files. New env var `FFMPEG_PATH`.
- **Subtitles on shared pages (R-076).** `GET /shares/received/{id}/files/{file_id}/subtitles`
  (and `/{sid}`) and `GET /public/shares/{token}/subtitles` (and `/{sid}`) list
  and serve the `.srt`/`.vtt` files with the same base name next to a shared
  video (SRT converted to WebVTT). Sharing a video now carries its same-name
  subtitles and nothing else from the folder.
- **Pinned ffmpeg downloads (R-076).** `packaging/ffmpeg-pins.json` lists, per
  shipped target, the ffmpeg build that may be offered for download: source URL,
  version, licence, minimum OS and sha256, each checked by downloading and
  hashing.
- **Install ffmpeg from Settings (R-076d, A-007).** New owner-only
  `POST /admin/media/ffmpeg/install` (admin password and local
  network only; audit-logged) downloads the pinned build for
  this computer from `packaging/ffmpeg-pins.json` (main URL, then mirrors, two
  tries each), checks the SHA-256 of the download and of the extracted program,
  runs a self-test (`-version`, a one-second real conversion, capability probe)
  and keeps it under `{UPDATE_ROOT}/ffmpeg/` only if everything passes; on any
  failure nothing is left behind. No root needed. The installed copy is a
  fallback: the ffmpeg already on the computer is used for every file it can
  handle, and the installed one only when there is none or when the other lacks
  a decoder or encoder the file needs (chosen per file). `GET /media/capabilities`
  gains `install` (`available`, `phase`, version, license, publisher, size,
  `last_error`) and `transcode_enabled`. Errors: `FFMPEG_INSTALL_UNAVAILABLE`,
  `FFMPEG_INSTALL_IN_PROGRESS`, `FFMPEG_ALREADY_INSTALLED`. New dependency
  `liblzma` (MIT/Apache-2.0; builds xz from bundled C source) to unpack
  `.tar.xz`; `.zip` reuses `async_zip`.
- **On-demand transcoding to H.264/AAC (R-076d, A-007).** Off by default; set
  `TRANSCODE_ENABLED=true` (and optionally `TRANSCODE_MAX_JOBS`, 1 by default).
  `GET`/`POST /files/{id}/transcode` report and start a conversion (states
  `unavailable`, `idle`, `queued`, `running` with `progress`, `ready`, `failed`),
  `GET /files/{id}/transcode/stream` plays the result as `video/mp4` with Range
  support. H.264 video and AAC audio are copied, the rest is re-encoded. Results
  are cached per account under `users/{owner}/.media/` and never recomputed. The
  same endpoints exist for files shared with you and public share pages.
  Clear 409 error codes: `TRANSCODE_DISABLED`, `TRANSCODE_NO_FFMPEG`,
  `TRANSCODE_CODEC_MISSING`, `TRANSCODE_BUSY`, `TRANSCODE_NOT_READY`.
- **ffmpeg pins are signed and re-checked (R-076d).** `make_manifest.py` copies
  `packaging/ffmpeg-pins.json` into the signed `manifest.json` as `ffmpeg_pins`;
  a weekly workflow (`.github/workflows/ffmpeg-pins.yml`, script
  `scripts/check_ffmpeg_pins.py`) downloads every pinned build and compares size
  and hashes.
- Wiki page "Video and audio formats": which formats play in a browser, what
  ffmpeg adds and how to turn conversion on.
- **New-device approval needs a code (R-103).** After *Approve* in the chat the
  bot shows a 4-digit code and the new device must send it to the new
  `POST /auth/approval/{request_id}/code` before it is signed in. `GET
  /auth/approval/{request_id}` never returns `approved`, a token or a user: it
  answers `code_required` (with `attempts_left`) and the token comes only from the code
  endpoint. Three wrong codes end the request. Applies to password and Google
  sign-in alike.
- **Admin reset links last 15 minutes (R-103),** the same as self-service links. `GET /admin/users` items gain `chat_linked`; `GET /auth/me` and
  the other user payloads gain `chat_unlinked_by_admin`.
- In `GET /media/capabilities`, the `transcode_h264` feature is `available` only when `TRANSCODE_ENABLED=true` and either
  ffmpeg (the one on the computer or the installed one) can write H.264, AAC and MP4.

### Changed
- **Downloads follow the selection, not the file count (R-113).** A selection of files is saved file by file instead of as one ZIP or tar.gz. Only a folder in
  the selection, or a total above the limit chosen in **Settings → Downloads** (250 MB to 5 GB, default 1 GB, stored per
  device in the browser), makes an archive. On a phone, photos and videos open the share sheet with the files (iOS offers
  *Save Images*), other files download one by one, and files the browser blocked are listed with a button each. On desktop
  Chrome and Edge save every file into a folder you pick; other browsers download one by one.
- **Behaviour change: the `Secure` cookie flag follows the request (R-118).** The sign-in cookie, the device cookie and the
  sign-out cookie are marked `Secure` only when the request itself arrived over HTTPS: `X-Forwarded-Proto: https` from your
  proxy with `TRUST_PROXY_HEADERS=true` (the header is ignored when trust is off, so a forged one changes nothing). The
  flag no longer depends on whether `PUBLIC_BASE_URL` starts with `https`, so signing in at `http://<lan-address>:<port>`
  works while the public address is HTTPS. The wiki and the Setup page no longer tell you to avoid the plain address.
- **The client address behind a proxy can no longer be forged (R-110).** Behaviour change: with `TRUST_PROXY_HEADERS=true`
  the client address is now the **last** `X-Forwarded-For` hop (the one your proxy appended), then `X-Real-IP`, instead of
  the first one, which a client could forge to pass the local-caller check of the admin endpoints and of first-account
  approval. A proxy must therefore write the real peer (nginx: `proxy_set_header X-Forwarded-For $remote_addr;`). The new
  `.env` also carries commented `MAPS_*` placeholders.
- **Release needs all three packages (R-116).** The release workflow now fails before uploading unless `manifest.json` lists
  exactly `x86_64-unknown-linux-musl`, `aarch64-unknown-linux-musl` and `aarch64-apple-darwin`, each with its tarball. `packaging/check_manifest.py` (tested by `packaging/test_check_manifest.py`, which the workflow runs first) does the check; the macOS runner stays `macos-latest`.
- **One install path in the docs (R-108).** The wiki Installation page and the report site's Setup page "Install on a
  device" (English and 简体中文) now walk from a bare Ubuntu box to a working Cloud Home: what to install, the one-line
  install, "Prepare the external drive" (guided, or manual with copy-paste commands for exFAT, NTFS, FAT32 and
  ext4/xfs/btrfs, no editor), `.env` basics, first sign-in, checks with expected output, troubleshooting keyed on the
  real log lines, moving test data off `dev_drive`, and the macOS Full Disk Access note (not yet verified on a real Mac
  with a drive). The wiki page is generated from the same source as the site page.
- **An installed appliance now waits for its drive instead of running on the system disk (R-108).**
  When `UPDATE_ROOT/current` is a symlink and no usable drive is found, the server never falls back to
  `DEV_DRIVE_PATH` or `./dev_drive`. It rescans every 5 s, logs one warning every 30 s, and answers every request
  with `503 DRIVE_UNAVAILABLE` (the usual error envelope) until a drive appears, then starts normally.
  Development runs (no `current` symlink) keep both fallbacks. Not marked Breaking: the 503 error code already
  existed, and no endpoint answer changes once the server is up. The drive-missing chat alert is not sent while
  waiting (no database yet).
- **Approve New Devices is on by default (R-106).** Linking a chat now turns it on,
  and a migration turns it on for every account that already has a linked chat.
  A new device then needs Approve plus the chat code. Accounts without a chat are
  unchanged; anyone can still turn it off in Settings, Devices.
- **The web app sends `Referrer-Policy: strict-origin-when-cross-origin` (R-099).** A Google Maps key restricted to websites needs a referrer. Cross-site
  requests carry only the origin, so share and reset tokens in paths still never leave the box.
- **Photos remembers the Map (R-099).** Like By Date and By Place, the Map is kept per
  device and reopens at the same position and zoom (a box without a map provider opens
  By Date). In the selection bar, the "selected photos are outside this area" note is a
  button that zooms and moves the map to fit every selected photo; the map never moves
  by itself while photos are being selected.
- The password-reset chat messages (self-service and admin-issued link) now suggest opening the link in the phone's normal browser (Safari or Chrome) instead of the chat app's built-in browser. Tests confirm a reset never signs in or marks a device as known, so the first sign-in afterwards triggers the new-device alert or waits for approval.
- Web app: the preview board has no padding and takes the shape of its content (a wide video fills it edge to edge, a portrait image or PDF page is hugged), over an Apple-style glass backdrop (R-087).
- Web app: Sign Out is now at the foot of the sidebar and the tablet icon rail
  (R-006); on phones it stays in Settings.

### Fixed
- The macOS installer's final message wrote `$LABEL` directly in front of a full-width bracket, which macOS's bash 3.2 reads as part of the variable name (`unbound variable` under `set -u`); it is now `${LABEL}`.
- **NTFS and FUSE exFAT drives are detected (R-108).** `ntfs3` is accepted; `fuseblk`, `fuse.exfat` and `exfat-fuse`
  are accepted only after the device is confirmed NTFS or exFAT (boot-sector signature, or udev data when the
  service user cannot read the device). Other FUSE mounts (sshfs, rclone, gvfs) are still refused.
- **A visible drive the service user cannot use is reported, not skipped silently (R-108).** A mount or directory
  under `/media` or `/run/media` that is unreadable or unwritable now logs an error with the path, the OS error and
  a pointer to the wiki Installation page, section "Prepare the external drive".
- **A Picture-in-Picture video left the preview covering the folder (R-088).** Entering Picture-in-Picture now closes the preview layer; the window keeps playing until it is closed or another player starts.
- **Registration bypassed approval once a chat admin was paired (R-090).** The
  bootstrap rule (the first account on an empty `users` table from a
  loopback/private caller is auto-approved) ignored that the owner signs in to
  `/admin/*` with `ADMIN_PASSWORD` and so owns no `users` row: with a paired
  Telegram admin and an empty table, the first local (or reverse-proxy
  loopback) registration still got a token and no approval message was sent.
  Bootstrap now applies only while no chat admin is paired. The effective
  registration mode and chat provider are logged at startup
  (`config.registration_mode`).
- **Picture-in-Picture video kept playing after another file was opened
  (R-088).** Leaving a player now pauses it, closes its Picture-in-Picture
  window and frees the stream, and starting one player pauses any other.
- **PDF preview showed "damaged or protected" on browsers a year or so old
  (R-082).** The preview now uses the pdf.js build with its own polyfills.

## [0.3.1] - 2026-11-30

### Added
- **Log language (R-079).** New `LOG_LANGUAGE` (`en` default, `zh-CN`) sets the
  language of the readable `message` of every log line, on the console and in
  the JSON file. `event`, `target`, `level`, `result` and all other fields stay
  English and identical in both languages, so queries and dashboards keep
  working. All log messages now come from one catalog (`src/logmsg.rs`) with a
  stable id per message. **Note:** the default log messages are now English;
  they used to be Chinese. Set `LOG_LANGUAGE=zh-CN` to keep Chinese messages.
  API error response texts are unchanged.
- **Folder colours (R-081).** `PUT /folders/{id}/color` with `{"color": ...}` sets
  one of `red`, `orange`, `yellow`, `green`, `blue`, `purple`, `gray`, or `null`
  to clear it; anything else is `400 INVALID_FOLDER_COLOR`. Every folder
  representation the owner sees (`FileResponse` in listings and search, and
  the `GET /trash` items, so trashed folders keep their tint) gains `color`
  (null for files and uncoloured folders). Sharing never exposes the owner's
  colour: `GET /public/shares/{token}`, `GET /shares/received` and the items
  listed inside received shares always return `color: null`. Owner-only like rename;
  audit event `folder.color`. Additive migration
  `20240101000016_add_folder_color.sql`. No new dependencies.
- **Photos collections gaps (R-078).** `GET /photos/count` returns the total
  for the same filters as `GET /photos`; `GET`/`PATCH /me/photos-settings`
  stores the per-account "sort uploads into YYYY/MM" switch and returns the
  id of the root `Photos` folder (additive migration
  `20240101000015_add_photos_upload_settings.sql`); photo items gain `hidden`;
  `GET /photos/explore` gains `pending` (images whose camera/place details are
  still being read); `POST /files/batch-delete` moves up to 1000 files and
  folders to the trash atomically and returns the trash ids so the client can
  undo with `POST /trash/{id}/restore`.
- **Photo collections and categories (R-078 backend).** Albums (virtual: adding
  never moves or copies a file, deleting an album never deletes photos, a photo in
  the trash leaves its albums and returns on restore), smart albums (saved,
  self-updating filters), favorites, per-photo hide, and a per-folder
  `hide_from_photos` switch (`PUT /folders/:id/hide-from-photos`) that removes a
  folder's images from every Photos view while they stay in Drive. New
  endpoints under `/photos/albums*`, `/photos/favorites`, `/photos/hidden`,
  `/photos/explore` (categories, cameras, places, folders with counts and
  covers), `/photos/duplicates` (exact duplicates by SHA-256, read-only: nothing
  is ever deleted automatically) and `/photos/largest`; `GET /photos` and
  `/photos/timeline` gain `camera`, `place`, `category`, `favorite`, `hidden`
  and `album` filters, and items gain `favorite`, `camera`, `place`, `gps`,
  `animated`. Categories need no AI: On this day, Screenshots, Panoramas,
  Animated, Large. Camera, GPS, animated flag and content hash are read lazily
  in the background (one image at a time). Places come from an offline city
  table compiled into the program (GeoNames `cities15000`, CC BY 4.0, credited
  in `src/places/NOTICE.md`); coordinates never leave the machine. Strictly
  per-account; audit events and an SSE `photos.changed` event for every change.
  Additive migration `014`. No new dependencies.
- **Photos timeline and item details (R-077).** `GET /photos/timeline` returns
  per-day photo counts (`{"data":{"days":[{"date":"2025-07-01","count":12}]}}`,
  newest first) with the same `from`/`to`/`folder` filters and the same
  owner-scoped, trash-excluding query as `GET /photos`. Each photo item now has
  `taken_source` (`exif`, `mtime` or `upload`), stored by an additive migration.
  Older rows are re-read once by the startup backfill.
- **Subtitles (R-076).** `GET /files/:id/subtitles` lists the `.srt`/`.vtt`
  files next to a video with the same base name (optional language tag, e.g.
  `Trip.zh-CN.srt`); `GET /files/:id/subtitles/:sid` serves one as WebVTT
  (SRT converted on the fly). Owner-scoped. Public share pages and received
  shares do not get subtitles yet (they share a single file only).
- **Photos stream backend (R-077).** `GET /photos` returns the caller's own
  images from every folder (trash excluded, strict per-account scoping), newest
  first by date taken (EXIF `DateTimeOriginal`, then file modified time, then
  upload time), with keyset cursor pagination that stays stable while photos
  are added, `from`/`to`/`folder` filters, and per item `width`/`height`,
  `taken_at`, `folder_path`, `size_bytes`. Dimensions and the date are read
  once (at upload, or by a startup backfill for older images) and stored by an
  additive migration with a partial index; requests never open image files.
  "Image" is defined once by MIME prefix and shared with the thumbnail service.
  Thumbnails now also allow `size=2048` for the lightbox. New dependency:
  `kamadak-exif` (pure-Rust EXIF reader).
- **Registration ownership verification (R-024)** needed no new code: an email or
  phone given at registration is stored unverified and counts as verified only
  after the owner confirms the one-time code (`/me/identifier/verify/request` +
  `/me/identifier/verify`); OAuth linking already requires a verified local
  email. Added an HTTP test for it (including cross-account isolation) and
  corrected `spec/backend.md`.
- **Chat alerts (R-065).** Paired admins now get system alerts in the chat: a new
  version is available (with an "Install now" button that runs the same
  updater as `POST /admin/update/install`, same preconditions), the data drive
  was unplugged / plugged back, free space on the data drive fell below
  `CHAT_ALERT_DISK_FREE_PERCENT` (default 10), and repeated failed admin
  authentications (5 within 10 minutes). Each type has its own switch
  (`CHAT_ALERT_UPDATE`, `CHAT_ALERT_DRIVE`, `CHAT_ALERT_DISK`,
  `CHAT_ALERT_ADMIN_AUTH`, all default on) and is rate limited / deduplicated
  so a flapping drive or an attack cannot flood the chat. The install button
  token is single-use, bound to the admin and the version, and stored hashed
  (migration `…0011_add_chat_update_tokens.sql`). No new endpoint or dependency.
- Provider-neutral Google / Apple sign-in interface (no real client wired yet).
  `GET /auth/providers` reports `{enabled, providers}` so the UI can hide the
  "Continue with Google/Apple" buttons; `GET /auth/oauth/{provider}/authorize`,
  `POST /auth/oauth/{provider}/login` and `POST /auth/oauth/{provider}/link`
  sit behind the new `OAUTH_ENABLED` switch (default `false`; off means 404).
  Login follows the documented rules: only provider-verified emails are
  accepted, an existing account is joined only when its local email is already
  verified, and a third-party account is never moved between accounts. A new
  account created by sign-in follows the registration mode and approval flow:
  `closed` refuses it, `approval` returns `202 pending_approval` with no token
  or cookie (and notifies the admin chat), `open` enables it. The 409 cases
  carry distinct codes: `OAUTH_EMAIL_UNVERIFIED_LINK`,
  `OAUTH_ACCOUNT_ALREADY_LINKED`, `OAUTH_PROVIDER_ALREADY_LINKED`. Tested with
  an in-process fake provider, no network.
- **Device packaging (R-021).** `packaging/linux/install.sh` (creates the
  `cloudhome` user, installs a systemd unit with `Restart=always`) and
  `packaging/macos/install.sh` (launchd LaunchDaemon with `KeepAlive`) install
  the latest release: the manifest signature is verified with the `minisign`
  CLI against the public key embedded in the binary, the tarball sha256 is
  checked, and `/opt/cloud_home` is laid out with the `current` symlink so the
  updater is enabled. A unit test keeps the scripts' embedded key in sync with
  `update::PUBLIC_KEY`.
- **Shared with you (backend, R-071).** Shares can now be addressed to specific
  family members: `POST /shares` accepts `recipient_ids` (approved, active
  users other than the owner); such a share has no public link. New endpoints:
  `GET /shares/received` (newest first, with `seen_at`), `POST /shares/:id/seen`,
  `PATCH /shares/:id` (replace the recipients), read-only recipient access by
  session to the shared item and, for folders, its whole subtree
  (`/shares/received/:id/files[/:file_id[/raw|/thumbnail|/download]]`, Range
  supported, 404 for everyone who is not a recipient), and `GET /users/directory`
  (only `id` and `display_name`). `GET /shares` now lists each share's
  `recipients`; `token`/`url` are `null` for user-addressed shares. SSE gains
  `share.received` and `share.revoked`. New table `share_recipients` (migration
  `20240101000010`). Existing public links are unchanged.

### Changed
- **Breaking:** in `GET /photos` items `parent_id` is renamed to `folder_id`
  (same meaning: containing folder id, `null` at the root; the old name is gone).
- Photo `width`/`height` now follow the EXIF Orientation (swapped for
  orientations 5-8), and thumbnails are auto-rotated, so rotated phone photos
  display upright. Cached thumbnails of older photos are dropped by the backfill
  and regenerated.
- Internal cleanup, no behavior change: removed every `#[allow(dead_code)]` and
  the code behind it (unused `PayloadTooLarge` error variant, unused drive
  helpers, `ActivityTracker::wait_idle`, unread row fields); the upload form
  OpenAPI schema is now hand-written instead of a never-read struct.

### Fixed
- **Search treats `_` and `%` literally (B-011).** `GET /search?q=HIDE_` no longer also matches `Hideme`: the LIKE wildcards in the query are now escaped.
- **JSON request-body errors now use the standard error envelope (B-004).** Malformed JSON, wrong field types, a missing/wrong `Content-Type` and oversized bodies used to get axum's `text/plain` rejection. They now return `{"error":{"code","message"}}` as `application/json` with `INVALID_JSON` (400), `INVALID_BODY` (422), `UNSUPPORTED_MEDIA_TYPE` (415) or `PAYLOAD_TOO_LARGE` (413).
- **Interrupted uploads no longer leave orphan files on disk (B-002).** A client
  disconnecting mid-upload, a multipart error, or a cancelled request now deletes
  the partially written file; it is kept only once the database row is inserted.
- Two admins pressing Approve and Reject in chat at the same moment could both
  "win" (the approval silently overturned the rejection). A chat button can no
  longer overturn a rejection; only the admin endpoint can.

### Changed
- **Breaking:** new accounts now need administrator approval. With the new
  default `REGISTRATION_MODE=approval`, `POST /auth/register` answers
  `202 {"data":{"status":"pending_approval"}}` and issues **no token and no
  cookie**; the account stays inactive until approved. `REGISTRATION_MODE=open`
  keeps the old behaviour (`201` + token), `closed` answers
  `403 REGISTRATION_CLOSED`. The very first account is approved automatically
  (and gets `201` + token) only when the `users` table is completely empty and
  the caller is on loopback / a private network; the check and the insert run in
  one transaction. Logging in with the correct password on a pending or rejected
  account returns `403 ACCOUNT_PENDING` / `403 ACCOUNT_REJECTED` (a wrong
  password is still `401`). Existing accounts are migrated to `approved` and
  keep working. The web app is updated separately (R-062).

### Added
- Admin operations in chat (R-064, Phase C): paired admins can send `/users
  [pending|approved|rejected]`, `/status` (version, drive, account counts),
  `/restore <email|phone>`, and the destructive `/delete <email|phone>` and
  `/purge <email|phone>`. The destructive two reply with a short code first (`purge`
  states that it is irreversible) and only run on `/confirm <code>`; the
  confirmation is bound to the asking admin, the target account and the action,
  single-use, valid for 2 minutes and kept in memory only; a wrong code cancels it,
  `/cancel` drops it. Execution goes through the same service functions as
  `/admin/users/delete|restore` and `/admin/trash/purge` (new
  `services/admin_service.rs`; the audit events gain an `actor` field:
  `admin-endpoint` or `chat:<provider>:<sender-id>`). Listings mask identifiers like
  the registration messages; file names and contents are never sent. New audit
  result `chat.command` `invalid_confirmation`. No new API, migration or dependency.
- Admin chat core (R-063): new registration requests are pushed to paired
  administrators in a chat app, with **Approve / Reject** buttons.
  `CHAT_PROVIDER=none|telegram` (default `none`), `CHAT_BOT_TOKEN` (redacted in
  `Config`'s `Debug`, never logged), `CHAT_LANGUAGE=en|zh-Hans|zh-Hant`,
  `CHAT_MASK_IDENTIFIERS=true`. Telegram uses outbound-only HTTPS long polling (no
  webhook, no inbound port, no new dependency); the provider is a trait with an
  in-memory fake used by all tests. Pairing via `POST /admin/chat/pairing` (8-char
  one-time code, 10 minutes, stored hashed) and `/pair <code>`; `GET /admin/chat`
  and `DELETE /admin/chat/admins/{id}` (revokes immediately). Commands `/start
  /help /pair /pending /whoami`. Button payloads are opaque single-use tokens
  (24 h, bound to admin + account + action); the decision goes through the same
  `approval_service::decide` as the admin endpoints and the original messages are
  edited afterwards. Unpaired senders are silently ignored and audited
  (`chat.command`, rate-limited). Notifications go through a persistent outbox with
  exponential-backoff retries (chat outages never block or imply an approval), bursts
  (more than 5 in 10 minutes) collapse into one summary, and a daily reminder covers
  requests pending for over 24 hours. Migration `…0009_add_admin_chat.sql`
  (additive). What is sent to the provider is documented in `spec/admin_chat.md`.
- OTA admin API behind the existing `AdminGuard` (shared password, local
  network), listed in `/docs`: `GET /admin/update` (current version, available
  version + notes URL, phase `idle|checking|downloading|installing|restarting|failed`,
  settings, last error), `POST /admin/update/check`, `POST /admin/update/install`
  (`202`, runs in the background; `409 UPDATE_TRANSFERS_ACTIVE` while uploads or
  downloads are running unless `{"force": true}`; other `409` codes
  `UPDATE_DISABLED`, `UPDATE_NOT_AVAILABLE`, `UPDATE_IN_PROGRESS`) and
  `PUT /admin/update/settings` (partial update of mode, window, channel,
  check interval; validated, persisted to `update/settings.json`). Audit events
  `admin.update.check|install|settings`. `check_interval_hours` is now limited
  to 1..=720. CORS now allows `PUT`.
- Account approval via the private admin endpoints: `GET /admin/users` gains
  `?status=pending|approved|rejected|all` and returns `approval_status`,
  `approval_decided_*`, `approval_note`, `registered_ip` and `created_at`;
  new `POST /admin/users/approve` and `POST /admin/users/reject` (idempotent;
  reject-then-approve is allowed; rejecting an approved account is `409` naming
  the earlier decider). Audit events `user.register`, `user.approve`,
  `user.reject`, `user.expire` (the registration audit event `auth.register`
  is renamed `user.register`).
- Registration abuse limits: `REGISTER_RATE_PER_IP_PER_HOUR` (5) and
  `PENDING_MAX` (20) answer `429 REGISTRATION_BUSY`; a rejected applicant may
  register again at any time, with no cooldown and no cap on attempts: the same
  account goes back to `pending` (new password and name, still inactive, no
  token) and counts as a new request; pending requests
  older than `PENDING_EXPIRE_DAYS` (14) are rejected automatically by an hourly
  background task. Restoring a soft-deleted account never reactivates one that
  is not approved.
- One binary serves the API and the web UI. The built `ui/dist` is embedded in
  the `cloud_home` binary and served from the same origin as `/api/v1`, with
  SPA fallback to `index.html`. `/api/v1`, `/docs` and `/openapi.json` are never
  shadowed, unknown `/api/*` paths stay a JSON 404, and a missing `/assets/*`
  file is a 404 rather than `index.html`. `index.html` is `no-cache`, hashed
  assets are `immutable`, and every response carries
  `X-Robots-Tag: noindex, nofollow`. Debug builds read `ui/dist` from disk and
  compile without it; release builds fail unless `ui/dist/index.html` exists and
  the UI's baked-in version equals the crate version.
- `cloud_home --self-test` also verifies the embedded UI (index, referenced
  assets, version), so an update package with a broken UI is refused before it
  is installed. Updating the binary now updates the UI with it.
- The release workflow builds the UI first (frozen lockfile), then the binaries.
- `POST /admin/trash/purge` empties a single account's trash immediately,
  reclaiming the disk space without waiting out the retention window. This is
  the only way to clear a removed account's files: deactivating an account
  causes its own token to be rejected, so its `DELETE /trash` can no longer be
  called. Works on active accounts too, and touches only the trash, never live
  files. Irreversible — restoring afterwards yields a working but empty
  account.
- Online self-update. A tag-triggered GitHub Actions workflow builds
  `aarch64`/`x86_64` Linux (musl) and Apple Silicon binaries and publishes a
  minisign-signed `manifest.json` with each release. The device checks for new
  releases (`UPDATE_MODE=manual|auto`, install window, stable/beta channel),
  verifies the signature against a key compiled into the binary, checks the
  package sha256, self-tests the new binary, backs up the database, swaps the
  `current` symlink and restarts. A release that fails to start 3 times is
  rolled back automatically, including the database, and is never retried.
  Only runs from an install directory, never under `cargo run`. See
  `spec/update.md`. (The `/admin/update` API is not implemented yet.)
- The binary supports `--version` and `--self-test`.
- Graceful shutdown on SIGTERM/Ctrl-C: in-flight requests get up to 60 s to
  finish and SSE streams close themselves, so a restart no longer cuts them off
  abruptly. A new SSE `update` event announces an available version.

### Changed
- `GET /health` now returns JSON (`status`, `version`, `target`) instead of the
  plain text `ok`.

## [0.3.0] - 2026-09-21

### Added
- Accounts are now built on a `user_identities` table: every credential and
  identifier (password, email, phone, and later Google/Apple) is a row, so
  adding a login provider is purely additive. Email and phone are
  interchangeable login identifiers and at least one is required.
- Editable profile under `/me`: display name, password, and adding, changing,
  removing or verifying an email/phone. Changing an identifier requires both
  the current password **and** a one-time code sent to the existing
  identifier, which prevents a stolen password alone from taking over an
  account. Proving a new value is decoupled from setting it — new identifiers
  land unverified and can be verified at any time.
- One-time code support (`otp_codes`): 6 digits, 5-minute expiry, 5 attempts
  per code, 3 codes per hour per destination, stored only as an Argon2 hash.
  Delivery is currently a development placeholder that writes the code to the
  audit log; a real SMTP/SMS sender replaces a single function.
- Operator endpoints `GET/POST /admin/users*` to soft-delete and restore an
  account, guarded by a shared `ADMIN_PASSWORD` plus a loopback/private-network
  check. Deleting moves the account's files to the trash under the existing
  retention window and deactivates the account; the user row is never hard
  deleted, and restoring brings back only what the removal trashed.
- Structured logging and an audit trail: pretty console output plus a
  size-rotated JSON file, per-request correlation IDs, and audit events across
  authentication, file/folder/trash/share mutations, and background tasks.

### Changed
- **Breaking:** `username` is now a mutable, non-unique display name and can
  no longer be used to log in — `POST /auth/login` accepts an email or phone
  number as its `identifier`.
- **Breaking:** user-shaped API responses now expose `email`, `phone`,
  `has_password`, and a per-identity `verified`/`managed_by`, instead of a
  single flat `email` field.
- **Breaking:** the `users` table no longer stores `email` or `password_hash`,
  and the JWT no longer carries a username. Because the project is still
  pre-release, the original migration was rewritten rather than shipping an
  in-place upgrade, so existing development databases must be recreated.
- Uploading a file or creating a folder whose name already exists no longer
  fails; the name gets an OS-style index instead (`photo.jpg` →
  `photo(1).jpg`). Renaming and moving still reject duplicates.

### Fixed
- A deactivated user's existing token kept working until it expired (up to 7
  days), which allowed a removed account to keep acting and even restore its
  own files from the trash. Authentication now re-checks that the account is
  active on every request.
- `RUST_LOG` in `.env` was ignored because logging was initialised before the
  configuration was loaded.
- `jwt_secret` and `admin_password` are redacted when the configuration is
  printed with `{:?}`.

## [0.2.0] - 2026-09-14

### Added
- In-browser audio/video playback support: `.m4a`/`.m4v` uploads now get corrected,
  browser-standard MIME types (`audio/mp4`/`video/mp4`) instead of `mime_guess`'s
  non-standard defaults, so `<audio>`/`<video>` elements can play them directly via
  the existing `GET /files/{id}/raw` endpoint (HTTP Range already supported).
- Live storage change notifications via Server-Sent Events (`GET /events/stream`),
  plus `GET /usage` and `GET /usage/breakdown` endpoints for account/volume usage.
- `tar.gz` as an alternative batch-download archive format, selectable per-request
  alongside the existing ZIP format.
- File preview endpoint with HTTP Range support (206 Partial Content) for
  progressive loading of large files.
- OpenAPI-generated interactive API documentation (Scalar UI) at `/docs`.
- Core file storage API: multi-account isolation, folders, upload/download,
  rename, move, and search.
- Trash with 7-day retention, restore, and empty endpoints.
- Public file share links.

### Changed
- Upgraded backend dependencies to their latest major versions.

### Docs
- Added install and run instructions to the README.

[Unreleased]: https://github.com/cia1099/cloud_home/compare/v0.7.0-rc.1...HEAD
[0.7.0-rc.1]: https://github.com/cia1099/cloud_home/compare/v0.6.0...v0.7.0-rc.1
[0.6.0]: https://github.com/cia1099/cloud_home/compare/v0.5.0...v0.6.0
[0.5.0]: https://github.com/cia1099/cloud_home/compare/v0.4.0...v0.5.0
[0.4.0]: https://github.com/cia1099/cloud_home/compare/v0.3.1...v0.4.0
[0.3.1]: https://github.com/cia1099/cloud_home/compare/v0.3.0...v0.3.1
[0.3.0]: https://github.com/cia1099/cloud_home/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/cia1099/cloud_home/releases/tag/v0.2.0
