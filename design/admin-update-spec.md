# System Update page and Administration page (R-111, R-112; R-113, R-117, R-118 added 2026-12-20)

Mockup: `design/mockups/admin-update.html` (open from disk, or `cd design/mockups && python3 -m http.server 8090`, then http://localhost:8090/admin-update.html). It reuses `app/assets/app.css` and `app/assets/icons.js`; the `<style>` block in the page holds the only new CSS (`.au-*`). The **Review** tab on the right edge switches language, light/dark/auto, device frame (Window, Phone 390, Tablet 834) and jumps to every state. URL switches: `?lang=en|zh-Hans|zh-Hant`, `?theme=light|dark`, `?dev=phone|tablet`; the screen and state are in the hash, for example `#/admin?s=low`, `#/update?s=busy&d=force`. Strings: glossary table K (same keys as the mockup's `K`). Components and tokens: `design/system.md` section 26.

## 1. What changed and why (decisions)

1. **System Update is a page of its own, in the drawer, for every approved member.** Sidebar order (Drive mode): Files, Shared, Trash, Storage, Settings, then a short **System** group: **System Update**, **Administration**. The group label ("System") shows in the wide sidebar and becomes a hairline in the 76 px rail. Icon: a new original line icon `update` (circle with a downward arrow, 1.75 px stroke, like the others), accent blue like every sidebar icon. A **9 px blue dot** sits on the item while an update is available (also on the rail icon, on the phone Settings tab and on the System Update cell); it is the only badge, never a number. Administration keeps its count badge for accounts waiting for approval (as today).
   - Phone and tablet portrait have no sidebar for these two: they live in **Settings > System** (a cell list group under the account cell). The Settings tab carries the dot.
   - In Photos mode the sidebar is unchanged (no System items); the Drive/Photos switch is one tap away, as for Settings today. (Question Q-R111-designer-1.)
2. **Admin-only settings stay visible to members, locked and read-only.** On the System Update page the group **Update Settings** (mode, window, channel) shows the *current values* as plain text to everyone. For a member, the group ends with a grey row with a lock tile: "Only the administrator can change these." and an **Unlock…** button that opens the administrator-password sheet. After a correct password the same three rows become controls in place (segmented controls and a select), the footer row reads "Unlocked in this tab" with a **Lock** text button, and the unlock is kept in memory for this tab only (the same unlock as the Administration page; one password for both). Why visible and not hidden: (a) a member sees when the box will update on its own and on which channel, which is information they need, (b) a hidden group makes the owner ask the same question as for deletion ("where is it?"), (c) it is the same pattern as Apple's locked Settings panes: show, explain, ask for authorization. Why not an inline password field: it would repeat a password field on a page whose main job is one button. Hiding it would be right only if the box had no admin password at all (then the footer row says nothing is lockable; see 2.4).
3. **Install is open to members and asks once.** *Install Update* opens a small confirmation (it restarts the box for everyone and cannot be undone, which is the case where Apple's HIG allows an alert, `alerts.md`: "warn them when their action might destroy data / confirm an important action"). It says what happens (restart about a minute, for everyone) and what is true now ("No uploads or downloads are running right now"). Buttons: Cancel (left, focused), Install (right, primary blue, not red: it is not data loss).
4. **Install anyway** (while transfers run) is a locked secondary action inside the amber notice, never the primary button. It asks for the administrator password, then shows a red alert ("{n} transfers are running. Installing will interrupt them.", *Install Anyway* / *Cancel*, Cancel focused).
5. **Administration is always in the drawer for everyone signed in** and explains itself when the caller is refused (section 3.5). Before, the item vanished, so a person with a mis-set box saw nothing and could not tell why (Q-R112-designer-1).
6. **Administration redesign** = one storage overview, then people grouped by what needs doing: *Waiting for Approval* (first, with Approve and Reject on the row), *Members* (sorted by storage, with a menu on each row), *Rejected and Deleted* (a disclosure that is open by default, so Delete and Restore are findable).

## 2. System Update page

Page chrome: `.page` (760 px), title `h1` "System Update" (28 on phone), top bar title fades in on scroll like every page. Hero card (`.au-hero`) then content, then Update Settings, then one fine-print line.

### 2.1 States (all in the mockup; the *Review* tab lists them)

| State | Hero (mark, title, sub) | Action | Notes |
|---|---|---|---|
| Loading | grey mark, two skeleton lines | none | settings group hidden until status is known |
| Up to date | blue mark with green check; "Cloud Home is up to date"; "Version 0.4.0 · Last checked 09:12" | *Check for Updates* (grey) | |
| Checking | blue mark; "Checking for updates…"; "You have version 0.4.0." | spinner (role=status) | button replaced by the spinner, nothing else moves |
| Available | blue mark; "Cloud Home 0.4.1 is ready to install"; "You have version 0.4.0."; version path `0.4.0 ──── 0.4.1` (mono, the target node has an accent halo) | *Install Update* (primary, large) | card "What's New" with 3 notes and a link "Read the Release Notes" |
| Available, transfers running | same hero; *Install Update* disabled; amber notice "Transfers are running: {n} uploads or downloads are in progress. Install when they finish, so nobody loses work." | locked *Install Anyway…* + "Needs the administrator password." | the count is shown, never whose transfers |
| Confirm install | dialog "Install 0.4.1 now?" | Cancel / Install | |
| Downloading | title "Installing 0.4.1"; sub "You can keep using Cloud Home until it restarts. If anything goes wrong, it goes back to the version that worked."; determinate bar (`role=progressbar`, value) with "Downloading 62%" and "0.4.0 → 0.4.1" | none (cannot be stopped, see 2.3) | 3-step list: Downloading, Verifying and installing, Restarting (done = green check, now = amber number) |
| Installing / Restarting | same card; **indeterminate** bar (the true duration is unknown; no spinner next to a bar, `progress-indicators.md`: do not mix shapes) | none | |
| Updating, reconnecting | full-stage overlay (the existing R-027 `.updating`): logo, "Updating, reconnecting…", calm text, indeterminate bar, "Trying again in 8 s"; `aria-live=polite`; not red | none | appears for **every** open tab (the member who clicked Install and the others) |
| Updated | blue mark with green check; "Updated to 0.4.1"; "Installed by Mei Chen. Reload to start using it." | *Reload* (primary) | the R-027 "new version" banner does the same job on other pages |
| Failed, rolled back | blue mark with amber alert; "The update didn't finish"; "Cloud Home went back to the version that worked. Nothing was lost." | *Try Again* | no red: nothing is lost |
| Someone else is installing | as Downloading, sub reads "Started by Ming Li" | none | the audit actor, so the page is never a mystery (Q-R111-designer-2 asks whether names should show) |
| Can't check | amber alert mark; "Can't check for updates"; "Cloud Home couldn't reach the update server. Your files are fine. Try again in a moment." | *Try Again* | |
| Updates off | grey mark; "Updates are turned off"; "This Cloud Home was set up without updates. Ask the administrator." | none | settings group hidden |
| Offline (browser) | last known hero stays; Check and Install disabled; blue info notice "You're offline. Check and Install are available again when the connection returns." plus the app's offline strip | | |

### 2.2 Update Settings group (`.cell-list`)

- **Member (locked):** rows show label and value as text (`Update mode: Manual`, `Update window: 02:00 – 04:00`, `Channel: Stable`, with each row's hint), then the lock row (`.au-lockrow`: grey tile with a lock, text, tinted **Unlock…** button, 44 px target on touch).
- **Unlocked:** mode = segmented control (Manual / Automatic), window = select, channel = segmented control (Stable / Pre-release) with the pre-release hint; each change saves at once and shows the toast "Saved" (no Save button). The footer row: green lock tile, "Unlocked in this tab", **Lock**.
- **Wrong password:** the field keeps the text, gets the red ring and the line "That password is not right." (`role=alert`); the sheet stays open. Never show how many tries remain.
- The password sheet is the existing **Dialog** (centred 440 px; bottom sheet with grabber on phone): title "Administrator Password", one sentence about what unlocking does and how long it lasts, one field (`type=password`, never pre-filled), the line "Ask whoever set up Cloud Home for the administrator password." (so a member who does not know it learns what to do), Cancel / Unlock. Enter submits, Esc and a click on the scrim cancel (nothing is lost; if the field has text the sheet still closes, it is only a password).

### 2.3 What a member cannot do, and why the design is honest about it

A member cannot change mode/window/channel and cannot force an install (`Q-R111-manager-1`). There is no rollback action, so there is no control for it. A running update **cannot be stopped from the page** (the box restarts); this deviates from "nothing runs out of sight without a visible stop control" (rule 5) for a stated reason: it is a one-way system restart that rolls itself back on failure, and cancelling half a download would add nothing. The page says it plainly: "If anything goes wrong, it goes back to the version that worked." A backend that could cancel the *download* step would let us add a Cancel there (gap B-5).

### 2.4 Edge cases

- **No admin password on this box** (admin endpoints answer "off"): the Unlock button still appears, the sheet's submit shows the refusal sentence from 3.5 instead of "wrong password" (gap B-3). The page works for members otherwise.
- **Update finishes while the page is open:** the page moves to *Updated*; the global R-027 banner/Reload stays the single place that reloads the app.
- **Two members press Install together:** the second gets the "Started by …" state, not an error.

## 3. Administration page

Page chrome: `.page.wide` (980 px), `h1` "Administration" with a **Lock** button at the end of the same row (plain, lock icon) once unlocked. Everything below needs the administrator password (kept in memory per tab, shared with System Update settings).

### 3.1 Locked

Centred state (`.state`): shield tile, "Administrator Password", sentence ("Enter the administrator password to manage members and storage. Cloud Home stays unlocked in this tab until you lock it or close the tab."), one field, a full-width *Unlock* button, the line "Ask whoever set up Cloud Home for the administrator password." The same text is used for the sheet variant when System Update asks for it (one component, two containers).

### 3.2 Storage overview (`.au-stor`)

- Headline: **"1.12 TB free"** (36 px, tabular numerals) and "of 2 TB". Under it one segmented bar (16 px, 2 px gaps, rounded): **Files** (accent), **Trash** (accent hatched at 135 degrees, so it reads without colour), **Other on the drive** (grey), the rest is the track = **Free**. Legend in 4 columns (2 on phone): swatch + word + size.
- "Other on the drive" is what the disk holds that Cloud Home does not count (= total − free − all members' files − all members' Trash). It stops the bar from lying when the disk is shared with other things.
- **Low space** (free under 10 %): an amber notice with the exact sentence ("Less than 10% of the drive is free.") sits above the headline; same threshold as the Storage page banner.
- The bar has `role=img` and an `aria-label` that lists every figure; the legend repeats them as text.

### 3.3 Members

These groups follow Storage and New Accounts and come **before** Chat Apps (R-125 review). Three groups, each a `.cell-list`; the status is the group heading **and** a chip on rows in the third group (never colour alone).

| Group | Row content | Primary actions on the row | `⋯` menu |
|---|---|---|---|
| **Waiting for Approval · n** (only if n > 0; first) | avatar, name, amber chip *Pending* with a clock, "Requested Dec 19" | **Approve** (primary), **Reject** (grey). On phone they sit full-width side by side under the name (44 px) | none |
| **Members · n** | avatar, name (+ chip *You* on the own row), "48,210 files · Trash 18 GB", storage column: bold size, "% of the drive", and an 8 px bar (files solid, Trash hatched) | the `⋯` button (44 px) | Create Reset Link…, Remove Chat Link (only if a chat is linked), Empty Trash… (only if Trash is not empty; red), divider, **Delete Member…** (red). On the own row Delete Member is disabled with the reason "You can't delete the account you're signed in with." |
| **Rejected and Deleted · n** (disclosure, open; phone: name on its own line and never cut, chip under it, the buttons in the last line, R-125 AU-17) | grey avatar, name, chip *Rejected* (red, x) or *Deleted* (grey, trash); a rejected row says "Rejected Dec 14"; a deleted row says "Deleted Dec 18. Files are kept until Dec 25." with the bar of what is still in Trash, or "Deleted Dec 2. The files were removed, so restoring brings back an empty account." (no bar) | rejected: **Approve** (tinted) + `⋯`; deleted: **Restore** (tinted) | deleted with files still in Trash: Erase Files Permanently… (red). Rejected: Approve, divider, Delete Member… |

- **Sort** (the *Members* header): a text button "Sort by: Storage Used ▾" opens a menu with radio items **Storage Used** (default, descending), **Number of Files**, **Name**. It sorts the *Members* group; the other groups are small and keep their order. The choice is remembered per device (`localStorage`), like the file view.
- **Bar scale:** the share of the **whole drive** (the same scale as the overview), with a 0.6 % minimum so a tiny member is still visible. The label prints the exact size and percent ("< 1%" under one percent). One scale on the page means the bars can be compared with the overview and with each other.
- **Row gestures (rule 6, 8):** these rows are not a selectable collection (there is no batch action), so the selection model of R-105 does not apply; what does apply is the same *right-click / long-press = the row's menu* as in Drive. Click on a row does nothing; the controls are the buttons. A click on empty space closes the open menu (rule 3).
- Approve and Reject act at once and show a toast ("{name} was approved and can sign in now" / "was rejected"). No Undo: the backend cannot return an approved account to pending; a rejected row offers **Approve**, which is the way back.

### 3.4 Dialogs

**Delete Member** (`Delete {name}?`, a dialog, not an alert: it has three facts to read). Three lines with icons, then one fine-print line, then Cancel (left, focused) / **Delete Member** (red fill):
1. *{name} can no longer sign in.* (lock)
2. *{n} files ({size}) move to Trash and are removed for good after 7 days.* (trash)
3. *Their share links stop working, and come back if you restore the account.* (share)
Fine print: *You can restore {name} until {date}. After that the account still comes back, but empty.*
After confirming: the row moves to *Rejected and Deleted* at once (result visible, rule 4) and the toast "{name} was deleted" with **Undo** appears for 4.5 s; Undo calls Restore. (We keep the confirmation because the owner asked for one and because it cuts a person off from their files; the Undo toast is the fast way back. `alerts.md` says to avoid alerts for common undoable actions; this one is rare, consequential, and also has the toast, which is why it is a plain dialog and not an alert.)

**Restore** needs no dialog: the row's **Restore** button acts at once; toast "{name} was restored". Files that are still in Trash return to use; if the retention (7 days) has passed the account returns empty, which the row already said before the click.

**Erase Files Permanently… / Empty Trash…** (the purge endpoint, empties only the Trash): red-tinted info box "This removes {size} ({n} files) from the drive right away. It can't be undone." then one line ("The account stays deleted. If you restore it later, it will be empty." for a deleted member; "Their files in use are not touched." for an active one), then the **typed confirmation**: label "Type **{name}** to confirm", a text field (no autocorrect, no autocapitalize), and the red *Erase Permanently* button, disabled until the text equals the member's name (case-insensitive, trimmed). Enter in the field never submits. Toast "Freed 18.6 GB".

**Create Reset Link** and **Remove Chat Link** are unchanged from R-092 / R-103 (the mockup shows the first step of the reset dialog for context).

### 3.5 States

| State | What is shown |
|---|---|
| Loading | skeleton of the overview card and 4 rows (same footprint); `role=status` "Loading…" |
| Load error | `.state` with a red tile, "Couldn't load the members", "Your files are fine. Try again in a moment.", *Try Again* |
| Offline | the app's offline strip; what was loaded stays visible; actions are disabled (not hidden) |
| Locked | 3.1 |
| **Refused: not on the home network** (`not local`, including a reverse proxy that hides the address; **updated by R-118, section 11**) | amber shield tile; "Administration isn't available from here"; "For safety, Cloud Home only opens Administration to devices on your home network, and this connection looks like it comes from outside. If you are at home, a proxy in front of Cloud Home may be hiding your address."; small line "Cloud Home sees this connection as 203.0.113.24."; the *At home, open this address* card (section 11); buttons **Open Setup Help** (primary, external link) and *Try Again* |
| **Refused: no administrator password set** (admin endpoints off) | grey lock tile; "Administration is turned off"; "No administrator password is set for this Cloud Home. Add this line to its settings file, then restart Cloud Home and come back."; a copyable mono block `ADMIN_PASSWORD=…` with a **Copy** button; the same address card (section 11); **Open Setup Help** |
| Only you | the list has one row; no extra state needed (the *Waiting* and *Rejected and Deleted* groups simply do not render) |

Copy rules: say what is wrong, why, and the next step; no error codes on screen (the code is in `aria-describedby` text for support only if the engineer wants it).

## 4. Intuitive-interaction rules applied

1. **Direct manipulation:** rows answer right-click / long-press with the same menu as `⋯`; Approve/Reject/Restore are on the row (no detour to a detail page); the unlock happens where the locked thing is. Dragging does not apply (no files here).
2. **Global actions never hide:** *Check for Updates* is always there (also when up to date), Lock is always in the header when unlocked, Delete Member is in the row menu in every state (it is only disabled for the own account, with the reason shown).
3. **Click away to let go:** a click on the scrim closes every sheet and dialog; a click outside a menu closes it; Esc closes the top layer; scrolling closes a menu. Dialogs keep an outer margin of 20 px (phone: a sheet with grabber, tap above to close). The unlock sheet has no unsaved work, so it closes without asking.
4. **Show what will happen:** the Delete dialog lists the consequences before the click; the row moves at once after; **Undo** toast. The purge dialog states the exact bytes and "can't be undone", and the typed field is the only irreversible step in the product.
5. **Nothing runs out of sight:** the update is the only long process; its phase, progress and (when the connection drops) the reconnect countdown stay on screen, and every page-level timer (the install animation, the retry countdown, toasts) stops when the page is left (mockup: `clearTimers` on `hashchange`; product: effect cleanup). Exception (no stop control) is written in 2.3.
6. **Same gesture, same meaning:** right-click / long-press = menu; Esc = close; click empty = let go; the dot, the lock, the toast and the dialog patterns are the ones used in Settings, Trash and Shares.
7. **Keyboard and touch:** every control is a button or a link; menus use arrow keys (the existing Menu component), Esc closes; targets are 44 px on phone and coarse pointers (36 px on desktop). The storage figures are real text, not only a drawing.
8. **One selection model:** not applicable, with the reason in 3.3 (no multi-item collection or batch action here).

## 5. Responsive behaviour

- **Desktop (>= 1100 px):** wide sidebar with the System group; Administration rows in four columns (avatar, name and subline, 240 px storage column, actions).
- **Tablet (700 to 1099):** 76 px rail (System items are rail icons with the dot; a hairline replaces the label); rows use a 190 px storage column below 900 px container width.
- **Phone (< 700):** tab bar unchanged (Files, Shared, Trash, Settings); **Settings > System** holds both entries; hero stacks (mark, title, then a full-width primary button); the storage legend is 2 x 2; each member row becomes 3 rows (name; bar; Approve/Reject for pending); dialogs become bottom sheets; the `⋯` menu opens as a popover anchored to the button (clamped 8 px from the edges); toasts sit above the tab bar.
- Longest strings checked: English `up.busy_x`, `ad.remote_x`; Chinese `ad.del_foot`, `ad.deleted_gone`, `ad.remote_x`; the 42-letter member name truncates with an ellipsis and keeps the *You*/status chip visible. A scripted pass over all 40 states in three languages in the Window and Phone frames found no horizontal overflow, clipped cards, overlapping siblings or `undefined` text.

## 6. Accessibility

- Contrast (computed from the tokens; text 4.5:1, non-text 3:1): text-2 on surface 5.07 (light) / 6.61 (dark); text-2 on grey surface-2 4.66 / 5.42; amber notice 6.20 / 9.72; red text on red tint 4.89 / 6.04; green on green tint 5.10 / 6.43; white on primary blue 4.70; white on delete red 4.59; the update dot against the page 4.54 / 4.66; focus ring 4.70 / 7.77. **"You"** is a neutral chip (accent-on-tint was 4.47 in dark and was dropped).
- Pre-existing, not changed here: the selected sidebar item uses accent text on the 16 % accent tint, 4.33:1 in light (15 px medium). Recommend a darker accent text token for that one pair (reported to the manager, not an owner question).
- Colour is never the only signal: Trash is hatched, statuses are words plus icons, the dot has an accessible name ("Update available") and the tab/rail items include it in their label.
- Focus: the app's 3 px ring everywhere; dialogs move focus to the safe control (Cancel) or the field and return it to the opener; the destructive button is never the default.
- Live regions: update phase changes and the reconnect overlay are `role=status`/`aria-live=polite`; wrong password and errors are `role=alert`; toasts `role=status`.
- Progress bars have `role=progressbar` with value (determinate) or none (indeterminate) and a label.
- **Reduced motion:** the spinner and the sliding indeterminate bar stop (a static tinted bar), bar widths and the dialog spring become instant; **reduced transparency:** menus, dialogs, sidebar fall back to solid `--surface`, as the app already does. Text scales to 200 % without clipping because rows grow.

## 7. API data the design assumes, and backend gaps

Existing and used: `GET /update/status` (phase, current, available, last_checked_at, last_error), check, install, and the settings fields; `GET /admin/users` with `approval_status`, `chat_linked`, `created_at`; approve, reject, delete, restore, `reset-link`, `DELETE /admin/users/{id}/chat`, `/admin/trash/purge`.

**Gaps (for the backend engineer; each is needed by a state above):**
- **B-1 per member figures** on `GET /admin/users`: `bytes_files`, `bytes_trash`, `file_count`, and a way to tell deleted accounts (`deleted_at` plus the date the Trash batch expires, `trash_expires_at`) because the page prints "Files are kept until {date}". For a deleted member `bytes_files` is 0 and everything is in `bytes_trash`. One query, no per-row scan (as R-112 says).
- **B-2 drive figures**: `drive_total_bytes`, `drive_free_bytes` (same numbers as the Storage page; "Other on the drive" is computed on the client).
- **B-3 coded refusals** on the admin endpoints: distinguish `ADMIN_NOT_LOCAL` (403) from `ADMIN_DISABLED` (today a plain 404, which the UI cannot tell from "no such route") from a wrong password (401); and for `ADMIN_NOT_LOCAL` return the client address Cloud Home saw (`client_ip`) so the page can print it (helps to debug a proxy; it is the caller's own address).
- **B-4 member-readable update status**: mode, window and channel in `GET /update/status` for every approved member (read-only display); `last_installed_by` and `last_installed_at` (audit) for the fine-print line "Last update installed by {name} on {date}" and `started_by` while an install runs ("Started by Ming Li"); the number of running transfers `busy_transfers` so the notice shows the count without revealing whose; the release-notes URL and 2 to 3 note lines for "What's New" (the page falls back to just the link).
- **B-5 (optional)** a cancel for the download step; without it the page offers no stop control (2.3).
- **B-6** the setup-help target: a stable URL or in-app route for the Setup section (Q-R112-designer-2).

## 8. Notes for the frontend engineer

- Reuse: `Dialog`, `ConfirmDialog` (alert variant), `Menu`, `Switch`-free; `StateView` for locked, refused, error; the existing `UpdateWatcher` overlay for "Updating, reconnecting…" (do not build a second one); the existing `PasswordGate` becomes the sheet/section component for both pages and moves the unlock into `AdminProvider` (already per tab, in memory).
- New: sidebar items (`NavItems`: add `SYSTEM_ITEMS` after `settings`, with the group label), the `update` icon path from the mockup (`CUSTOM.update`), `UpdateDot`, `StorageBar` (props: files, trash, other, total; used twice with two sizes), `MemberRow`, `MemberMenu`, `TypedConfirmDialog`. All class names are `.au-*` in the mockup; rename freely, keep the tokens and measurements.
- Update status for members and settings for admins use different auth (member session vs `X-Admin-Password`); the Settings group sends the password only when unlocked.
- i18n keys: glossary table K; keep the `{placeholders}`. Dates use `Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric' })`; sizes use the existing size formatter (TB from 1000 GB).

## 9. As built (merge e7fffe6, 2026-12-20)

Endpoints now: `GET /update`, `POST /update/check`, `POST /update/install`, `PUT /update/settings` (member session; settings and `force` keep the administrator password). Section 7 above names `GET /update/status`; read it as `GET /update`. Defaults taken for Q-R112-designer-1 (item always shown) and Q-R112-designer-2 (Setup help opens the wiki Setup page) shipped as designed.

**Accepted deviations**
- Byte sizes use the app formatter ("1.1 TB", one decimal), not two decimals. One formatter everywhere beats a special case.
- Tablet rail hides the "System" group label and has no hairline. The 76 px rail has no room for the label and the icons (update, shield) are distinct enough; accepted.
- Setup help links to the wiki Setup page (a non-blocking default; revisit if the box is used offline).

**Accepted for now, open follow-up**
- Install progress bar is indeterminate because the status has no percentage. Accepted; if the backend adds `progress`, switch to determinate (the bar already has both modes, section 6).
- Purge confirmation shows no file count until the backend adds `trash_file_count`; then the dialog reads "Delete N files permanently".

**Design follow-ups from the screenshots** (`reports/media/R-111-*`, `R-112-*`; ui/ not changed)
1. Administration, storage card: the "Storage" eyebrow sits about 14 px right of the headline and the bar (text x 338 vs 324 on desktop). Align it to the card's inner padding.
2. System Update, locked settings footer: the "Unlock..." pill is light-blue text on a light-blue fill. Check it reaches 4.5:1 (`--accent` text on the tint); if not, use `--accent` text on `--fill-2` grey or a solid fill.
3. Administration desktop: a member with no storage (lee) shows no bar while the others do, so the right column looks ragged. Show an empty track with "0 byte".
4. Phone, Waiting for Approval row: the name truncates ("Alexandria Konstantin...") because the "Pending" chip sits on the name line. On phone move the chip under the name, next to the date, so the full name can wrap to two lines.
5. Phone tab bar now has five tabs (Files, Photos, Shared, Trash, Settings). That follows the Photos mode switch; it is the maximum, and no further tab may be added. System Update and Administration stay in Settings.
6. The sidebar update dot and the Administration badge are the only attention marks; keep them out of the tab bar except on Settings (dot or count), so a member sees there is something to do.

## 10. Registration switch on the Administration page (R-117)

Mockup: `admin?s=populated` (default), `&reg=open`, `&reg=closed`, `&d=regerr`.

- **Where:** a group **New Accounts** on the Administration page only, directly under the storage overview and above *Waiting for Approval* (it decides who lands in that list). Behind the admin password and the home network like everything on the page. System Update never shows it.
- **Control:** a radio list (`.cell-list`, `role=radiogroup`, each row `role=radio` + `aria-checked`), not a segmented control, because every mode needs its own sentence next to it and all three sentences stay visible. A check mark in the accent colour at the row end marks the current one. Rows are 60 px tall (44 px target on touch).

| Mode | Label | Plain line (who can join) |
|---|---|---|
| open | Open / 开放 / 開放 | Anyone who can reach this Cloud Home can create an account and sign in at once. |
| approval | Needs Approval / 需要批准 / 需要核准 | Anyone can ask for an account. They can sign in once you approve them. |
| closed | Closed / 已关闭 / 已關閉 | No one can create an account. People who already have one are not affected. |

- **While the mode is open:** an amber notice (`.au-note`, `role=status`, alert icon) sits between the group title and the list: "Registration is open. Anyone who can reach this Cloud Home can create an account. Choose Needs Approval once your family has joined." Calm, no red, it is a state and not an error. It is also the only place the product shows the word "anyone who can reach" in warning colour.
- **Footer line (all modes):** "A new Cloud Home starts open and changes itself to Needs Approval as soon as the first account exists. Only you can change this, from the home network." So the owner is never surprised that the switch moved on its own.
- **Switching to Open asks once (owner's answer to Q-R117-designer-1); every other change: no confirmation dialog, an Undo toast.** The change applies at once, the check mark moves, and the toast "New accounts: Needs Approval" with **Undo** stays 4.5 s. Reasons (rules in `system.md`/the brief): rule 4 says the result is visible at once and undoable "instead of a confirmation dialog"; the setting is fully reversible (nobody is locked in or out for good: an account created while open stays, and the toast puts the old mode back); the page already needs the admin password and the home network, which is the real guard; and a dialog on every change would make the one control a parent uses to close the door after the family joined feel heavier than it is. The riskiest move (to Open) is covered by the amber notice that appears with it.
- **Closed with requests waiting:** the *Waiting for Approval* list keeps showing them and their Approve / Reject buttons; closing only stops new requests.
- **States:** loading = the existing page skeleton (group not drawn until the value is known); change failed = the check does not move and an inline red line under the list, `role=alert` "Couldn't change this. Nothing was changed. Try again."; offline = rows disabled (not hidden) under the page's offline strip; refused = the whole page is the refused state (section 11).
- **Keyboard / touch:** Tab into the group, arrow keys move between the radios (roving tabindex), Space/Enter selects. Whole row is the target. No hover-only information.
- **Sign-in/Register screens** keep the existing status screens (`approval.closed_*`, `approval.submitted_*`); nothing new there.

## 11. Refused Administration page: "At home, open this address" (R-118)

Mockup: `admin?s=remote` and `admin?s=off`, both phone and window, light and dark.

- **Two reasons, two pages.** The title, sentence and tile differ; the address card below is the same component, because in both cases the next step is "open the box from a device at home".
  1. **Not at home** (`ADMIN_NOT_LOCAL`): amber shield tile, "Administration isn't available from here", the existing sentence (a proxy may hide the address), "Cloud Home sees this connection as {ip}.", then the card, then **Open Setup Help** and *Try Again*.
  2. **No administrator password set** (`ADMIN_DISABLED`): grey lock tile, "Administration is turned off", the sentence with the copyable `ADMIN_PASSWORD=…` block, then the card, then **Open Setup Help** and *Try Again*. This page does not blame the network.
- **Card** (`.au-home`, 600 px max, surface + 1 px shadow like other cards, radius `--r-l`): heading "At home, open this address"; **Home address** in 17 px mono semibold, `http://<hostname>.local:<port>`, with a text **Copy** button; "If that doesn't open, use" the IP form `http://<lan-ip>:<port>` (15 px mono, Copy); one line: "This address is plain HTTP and works on the home network only. The public web address does not count as home, because anyone on the internet can reach it."; **QR code** of the home address on the right (164 px; white tile with a 4-module quiet zone, black modules in both appearances so scanners work; `role=img` + `aria-label` "QR code for the home address. Scan it with a phone on the home network."). Addresses are real text (`user-select: all`, `overflow-wrap: anywhere`), never only in the QR.
- **Phone (< 700):** one column; address, IP, why-line, then the QR centred at 188 px. The primary button and *Try Again* stack full width.
- **Open Setup Help** is an **external link** (`target=_blank`, `rel=noopener`) to the report site's Setup guide, with a small external-link glyph and an `aria-label` that says it opens the report site (Q-R112-designer-2, owner decision). The page has no offline fallback; the card already holds the one thing needed.
- **Why the address is shown even though the caller is refused:** it is the box's own LAN address (not secret on the home network, and the page is served from the box); see gap B-7.
- Rules: 1 (the QR and Copy are the shortcuts; the address is selectable text), 2 (Try Again and Open Setup Help never hide), 6/7 (every control is a button or link, 44 px on touch).

## 12. Settings: "Download as archive above" and the two download flows (R-113)

Mockup: `settings` (the row), `dl` (a Files page with six selected items and a **Download** button; the button starts the phone flow when the frame is narrower than 700 px and the desktop flow otherwise), plus `dl?d=prep|ready|pick|run|done|fail`.

### 12.1 The Settings row
Group **Downloads** > cell "Download as archive above" with the hint "Smaller sets are saved as separate files. This device only." and a select: 250 MB, 500 MB, **1 GB (default)**, 2 GB, 5 GB. Saves at once ("Saved" toast), stored per device in `localStorage` (`downloadArchiveAbove`, in GB). Meaning: a selection (several files, no folder) whose total size is **at or below** the limit is saved file by file (so photos and videos can go to the library or a folder); a larger selection, and any folder in the selection, arrives as one ZIP. This is the only time a ZIP is chosen for the person. A single file is never archived. Phone: the group sits above System in Settings; the select is a native picker.

### 12.2 Phone: saved through the share sheet
1. **Download** with N items under the limit opens a bottom sheet **Preparing N items** (determinate bar, "5 of 12 items · 88 MB of 212 MB", fine line "Keep this page open until it is ready."), button **Cancel** (rule 5: preparing stops, the downloaded bytes are dropped).
2. If the browser still allows opening the share sheet (the tap is recent), it opens by itself and the sheet closes. If the preparing took long and the browser needs a fresh tap (`navigator.share` needs user activation), the sheet changes to **Ready to save N items** with "Your device needs one more tap to open its share sheet. Choose where to save them there." and a primary **Share** button (accent, 44 px+, large) and **Cancel**. Focus goes to Share.
3. After the share sheet resolves the sheet closes and a toast "Shared N items" appears. If the person dismisses the system sheet, nothing is shown as an error: the *Ready* sheet stays, so Share can be tapped again (no repeated preparing). A click on the scrim closes it (Cancel; the prepared files are discarded; nothing unsaved of the person's own).
4. Not supported (`navigator.canShare` false for files): the app does not fall back to a ZIP. It downloads the files one by one (see 12.4).

### 12.3 Desktop (Chrome / Edge): Choose a folder
1. **Download** with N files under the limit opens **Save N files to a folder** with "Choose a folder on this computer. Each file is saved there as soon as it arrives.", primary **Choose a Folder…** (calls `showDirectoryPicker({ mode: 'readwrite' })`), plain **Cancel**, text button **Download as ZIP Instead**. Browsers without the API (Safari, Firefox) never see this dialog; they download the files one by one (12.4). The ZIP button is the person's own choice, never an automatic fallback.
2. **Saving to "Trips"**: an overall bar with "2 of 6 files", then a list (max 280 px, scrolls): one row per file with an icon, name (ellipsis), and a second line: size (waiting, clock), a 6 px bar with percent (current), size (saved, green check). Every state is icon + word (hidden text for screen readers), never colour alone. **Cancel** aborts the current file at once and removes its partial file (no half file is left); line "Files already saved stay in the folder."
3. **Done**: title "Saved 6 files to "Trips"", all rows green, primary **Done**.
4. **Some failed**: title "2 files could not be saved", sentence "The other 4 were saved to "Trips"."; each failed row shows a red alert, the reason ("Connection lost", "Couldn't write to the folder") and a tinted **Retry** button; the footer has **Done** and primary **Retry Failed**. Retry runs only the failed rows again and ends in *Done*.
5. Esc / scrim click while saving behaves like Cancel (same abort and removal of the partial file).

### 12.4 Where the picker or share sheet is missing: one by one
Phones that cannot share files and desktop browsers without `showDirectoryPicker` download each file of a set at or below the limit on its own (no ZIP). Browsers may block a burst of downloads, so the existing "didn't start" list appears for files the browser did not start, with one button per file to start it. Archive only for a folder in the selection, or a total above the limit (12.1).

### 12.5 Rules applied (R-113 and all sections above)
- **Rule 1 / 4 (show what will happen, undo):** every step names the count and the destination; the setting hint says what "above" means; the registration switch has an Undo toast instead of a dialog.
- **Rule 2 (global actions never hide):** Download stays in the toolbar of every state; the ZIP option stays on the folder dialog as the person's choice; a browser without the folder picker is never stuck, because it downloads the files one by one.
- **Rule 3:** scrim click and Esc close sheets and dialogs; the preparing sheet cancels the work, so nothing continues out of sight.
- **Rule 5 (nothing runs out of sight):** preparing and saving each have Cancel; timers stop when the layer closes or the page is left.
- **Rule 6 / 7:** all new controls are buttons, selects or links; arrow keys in the radio group; 44 px targets on touch (`pointer: coarse` raises the list buttons to 44).
- **Rule 8:** the six selected files are shown as selected context only; no new multi-select surface is introduced.

## 13. Backend gaps for R-113, R-117, R-118
- **B-7 box address for refused callers:** the refusal body (or an unauthenticated `GET /system/address`) returns `hostname`, `port`, `lan_ips` (first private IPv4) and `mdns` (true when `.local` is announced), so the page can print `http://<hostname>.local:<port>` and `http://<lan-ip>:<port>` and draw the QR. Both are the box's own LAN address.
- **B-8 registration mode:** `GET` and `PUT /admin/registration` `{ mode: "open" | "approval" | "closed" }` (admin password + home network), and the mode readable by the register screen as today. The first-account auto-switch is backend behaviour; the page only explains it.
- **B-9 (frontend)** write each file under a temporary name and rename when complete (File System Access API), so a cancelled or failed save leaves no half file.
- **B-10 Share sheet size:** none from the API; the frontend needs each file's size and MIME type in the list response (already present).
- **Setup guide URL** is a fixed report-site address in the front-end config (owner decision on Q-R112-designer-2).

## 14. apple-design review of sections 10 to 12 (2026-12-20)
Found and changed: (1) the first draft used a three-way segmented control with one shared sentence; replaced by radio rows so every mode explains itself and the current choice is not colour-only (`toggles.md`/`entering-data.md`: prefer choices that show their options). (2) The refused page offered only the address text; added the IP fallback and a QR and kept real text for screen readers (`accessibility.md`: do not convey by image alone). (3) The QR is always black on white in dark mode (a dimmed QR fails to scan; `color.md`/`dark-mode.md` allow content that must keep its colours). (4) "Open" mode uses amber, not red, and no dialog: it is a state, not data loss (`alerts.md`: avoid alerts for undoable actions). (5) The failed-file rows carry word + icon + a Retry per row so nothing depends on red (`color.md`). (6) Share needs its own large button because the browser needs a fresh tap; the sheet explains why in one line instead of a silent second step (`feedback.md`). Not changed: the registration group sits high on the page; judgement, it controls what feeds the Waiting list below it.
