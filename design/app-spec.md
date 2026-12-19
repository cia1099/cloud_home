# Web app: implementation notes for the frontend engineer (R-002)

Read together with `design/system.md` Part 2 (tokens, type, components), `design/glossary.md` table E (strings; `design/mockups/app/assets/i18n.js` has the same keys) and the clickable mockup `design/mockups/app/index.html` (open with a static server; the **Review** tab on the right edge jumps to every screen and state, switches language, theme and phone/tablet frame). The mockup renderer (`app.js`) is throw-away; do not port it. Copy the CSS tokens and class names, and the state names below.

## 1. Build notes

- Stack per R-003: Vite + React + TypeScript. No UI kit; the components are small. Take `app.css` tokens (`:root` / `[data-theme=dark]`) as the starting stylesheet (CSS modules or one global file, your choice), replace the container queries by viewport media queries with the same numbers (phone < 700, tablet 700-1099, desktop >= 1100), or keep container queries if you want the sidebar to react to the window rather than the screen.
- Fonts: system stack only; set `<html lang>` to `en`, `zh-Hans` or `zh-Hant` (this selects the CJK face, see system.md section 15).
- Icons: copy `assets/icons.js` paths into a typed `Icon` component. Thumbnail artwork in the mockup (`ART`) is a placeholder: use the server thumbnail.
- All strings through i18n keys from glossary table E; dates, sizes and numbers through `Intl` for `en`, `zh-Hans-CN`, `zh-Hant-TW`. Sizes use decimal units (kB/MB/GB) like the mockup.
- Routes (hash in the mockup, real paths in the app): `/signin`, `/register`, `/pending` (after 202), `/files/:folderId?`, `/preview/:fileId` (opens over the folder it was launched from; Esc returns), `/shared` (tabs: `?tab=with` for Shared with You, section 12.3), `/trash`, `/storage`, `/settings`, `/admin`, `/s/:token` (public share page, no session, no shell). Status screens (`account-pending`, `rejected`, `closed`, `busy`) are not routes in the real app: render them from the error code of the response; the mockup only has routes so each one can be opened.
- Preserve state in the URL where it helps sharing and reload: folder id, search query (`?q=`), view mode is a preference (localStorage), sort is a preference.

## 2. Shell and navigation

- Desktop >= 1100: sidebar 248 px (Files, Shared, Trash, Storage, Settings, then the System group: System Update and Administration, both for every approved member; see `admin-update-spec.md`), storage mini card and account button at the bottom. Tablet: 76 px icon rail with small labels. Phone: 4-tab bar (Files, Shared, Trash, Settings); Storage and Administration live inside Settings. Tabs navigate, never act.
- The sidebar should be hideable (`HIG sidebars.md`: "Consider letting people hide the sidebar"): add a toggle in the toolbar (shortcut `Cmd/Ctrl+\`). The mockup does not draw it; collapse to the tablet rail is the intended hidden state on desktop.
- The account button opens a menu: language (three items by their own names), Settings, Sign Out. Language is also on the auth screens and in Settings.
- Large page titles (Settings, Trash, Storage, Admin) sit in the page; the same title fades into the toolbar after 48 px of scroll (`.bar.scrolled`). The toolbar copy is `aria-hidden`.

## 3. File browser (R-007)

State machine for the content area: `loading` (skeleton, same footprint as real items, `aria-busy`) -> `ready` | `error` (load error, drive missing, offline-with-nothing-cached). `ready` has sub-states: `empty` (folder has no items), `search` (query non-empty: results across the whole drive, header "Results for ..." + count; `no results` when none), `selecting` (>= 1 selected), `dragging` (files dragged over the window).

- **Click model.** Pointer (fine): click selects, Cmd/Ctrl/Shift-click extends, double-click or Enter opens, Space toggles, Cmd/Ctrl+A selects all, right-click opens the row menu. Touch (< 700 or coarse pointer): tap opens when nothing is selected; tapping the tick circle starts selection; with a selection, tap toggles. The tick has an 11 px invisible extension so its hit area is 44 px.
- **Selection bar.** Replaces the toolbar contents (accent tint): count, Download, Share (only for exactly one item), Move, Rename (one item), Move to Trash, Deselect. Phone: the actions float above the tab bar. Move opens the folder picker (section 13.2) and is the keyboard, touch and screen-reader path for what drag and drop does with the pointer (section 13.2). Rename is inline in the name cell (grid: under the thumbnail); `409` on rename or move shows an inline error "A file with this name already exists" (add the string) and keeps editing, because rename/move do not auto-rename (backend rule).
- **Delete** is a Move to Trash with an Undo toast (4.5 s); no confirmation alert. Only irreversible actions (Delete Forever, Empty Trash, Stop Sharing, forced update install) use the alert.
- **Sorting**: Name (natural, locale-aware, folders always first), Date Modified, Size; click a list header to toggle direction; the menu lists the same. Persist.
- **Breadcrumb**: every ancestor is a link; on phone only back chevron + current folder name. Drop target: dropping OS files on a folder tile or a breadcrumb segment uploads into it; dropping items from the app moves them (section 13.2).
- **Search**: `GET /search?q=` debounced 250 ms, field in the toolbar (phone: row above the list). Clear button, Esc clears. Results are a flat list (grid or list view) and show the parent folder name as secondary text (needs `parent_name`, see gaps).
- **Offline**: strip "Offline. Changes will wait." under the toolbar, loaded content stays, Upload is disabled, uploads in the panel show "Paused, waiting for connection" and resume automatically. If nothing is cached show the offline state with Try Again. "Live link lost" (SSE reconnecting) is a quieter blue strip with a spinner; it is not an error.

## 4. Upload (R-008)

- Entry points: Upload button menu (Upload Files / Upload Folder / New Folder), drag and drop of OS files anywhere on the file area, paste is not required. The dashed overlay below belongs to OS files only; an internal drag of items never shows it (section 13.2).
- Drag over: full-area dashed overlay + hovered folder highlight. Remove the overlay on drag leave/drop/Esc. Implementation: count dragenter/dragleave, do not re-render the page under the cursor.
- Panel: bottom-end card (above the tab bar on phone). Header ring = overall bytes progress; title "Uploading n items", subtitle remaining time and destination folder; minimise and close (close while active = cancel all, with the alert if more than one is running). Rows: per-file progress, percent and bytes, cancel; on finish the **name returned by the server** is shown, and if it differs from the local name show the `renamed_as` note. A failed row shows the reason and a retry button; cancelled rows stay greyed until cleared. At most 2 concurrent transfers visible as "uploading", the rest "waiting" (client queue; pick a limit that suits large files).
- Folders: upload as a tree; the panel shows the folder as one row with a file count.
- Large files: progress from `XMLHttpRequest.upload.onprogress` (fetch has no upload progress). Resumable chunks are a backend decision (see gaps); until then a failed large upload restarts.
- After completion, refresh the current folder without losing scroll or selection; the new items get a 1 s soft highlight (not animated in reduced motion).
- R-027: never auto-reload while the panel has active items; show the "will reload when your upload finishes" banner.

## 5. Preview (R-009)

- Opens as a layer over the folder (route `/preview/:id`): desktop and tablet with a visible margin and a blurred, dimmed backdrop that closes it, phone edge to edge (section 13.4). The folder stays mounted and inert behind it. Gallery order = images in the folder in the current sort. Left/right keys, arrow buttons (tablet/desktop), swipe (touch), thumbnail strip. Preload next and previous. Esc, the close button or a click on the backdrop returns to the folder with the same scroll and selection.
- Image: contain, no crop; double click/tap or pinch to zoom is a P2; keep the title and "n of m".
- Audio: native `<audio>` or a custom player over `Range` requests; custom controls as drawn (scrubber is an `<input type=range>` under a drawn track for keyboard and screen reader support, step 1 s, Page keys 10 s). Show title; artist and cover only if the backend provides them (see gaps), otherwise show the generic tile.
- Video: `<video>` with the drawn controls or the native ones (native is acceptable for v1; keep the dark stage and the unsupported-format state). Buffered range is shown as a lighter track.
- Unsupported or failing media (`error` event): the "can't be played here" state with a Download button.
- Share and Download are in the top bar. Non-media files (PDF, documents) have no preview in v1: Enter on them downloads (toast "Downloading…"); PDF inline preview is a possible P2 via the browser viewer.

## 6. Batch download (R-010)

- Selection bar Download: one file -> direct download; folders or several items -> dialog "Download n items": format radio (ZIP default / tar.gz) with one-line hints, summary "Includes n folders and everything inside them · About 3.6 GB", Cancel / Download. After pressing Download, show the "Preparing" phase of the dialog (indeterminate bar) and start the browser download through a normal navigation or hidden link to the archive endpoint (the server streams while packing, so no waiting screen is needed; the dialog can close as soon as the browser takes over). The dialog's second phase in the mockup exists to show copy for the slow case; the final UX may skip it if the response starts immediately.
- Size shown is an estimate (sum of sizes the browser knows); folders need a size from the API.
- Download progress is shown by the browser. R-027: block auto-reload while a download is running if the app can know (keep a counter for archive downloads it started).

## 7. Trash, sharing, storage (R-011)

- **Trash**: rows with icon, name, origin folder, size and the days-left chip (`expires_at` -> whole days left, 0 = "Deletes today"; amber with clock at <= 1 day). Restore (button) with an Undo toast "Restored to {folder}"; if the origin was deleted the backend restores to the root: toast says so. Delete Forever and Empty Trash use the alert. Empty trash state invites nothing (nothing to do). Bulk actions: not drawn; `Empty Trash` is enough in v1.
- **Share** (audience choice and the Shared with You tab: section 12.3; public page language switch: 12.4): Share on exactly one item opens the dialog: expiry (1 day / 7 days / 30 days / never) and Allow downloads (switch); Create Link -> second phase with the link, Copy Link and the reminder "Anyone with the link can open it". The list screen shows expiry, view-only/downloads, open count (`access_count`) and Copy Link / Stop Sharing; expired shares are red-chipped with Copy disabled. Public page `/s/:token` (no shell): preview thumbnail, name, "Shared by {name}", size, Download (hidden when `can_download` is false, with a "View only" chip), the expiry; link gone state when expired or revoked.
- **Storage**: big used number, segmented bar by kind with a legend that carries sizes, drive card with connected state; under 10 % free shows the amber warning with a link to the list view sorted by size. Live updates through SSE: the numbers tween (reduced motion: jump).
- **SSE**: refresh the visible folder, the trash, the shares and the storage numbers on matching events; if the connection drops show the quiet reconnect strip, retry with backoff, and after reconnect compare `GET /health` version (R-027).

## 8. Account, auth and approval (R-006, R-012, R-062)

- **Sign in** (`POST /auth/login`): identifier (email or phone with `+` country code, placeholder shows both forms), password with show/hide. `401` -> field-level inline error "The email, phone number or password is not right." on both fields (no hint which one; same message), focus returns to the identifier. `403 ACCOUNT_PENDING` and `403 ACCOUNT_REJECTED` -> the full-screen status screens (no session is created). Never display the administrator's contact details.
- **Register** (`POST /auth/register`): display name, email or phone (Email | Phone number segmented control; phone uses the country picker, section 12.5), password. Outcomes: `201` (auto-approved or first account) -> signed in -> Files; `202 pending_approval` -> the "Request submitted" screen with the three steps (Request sent / Administrator reviews / You can sign in); `REGISTRATION_CLOSED` -> closed screen; `REGISTRATION_BUSY` -> busy screen with Back to Sign In (also offer Try Again after a while). All four status screens have only one action, Back to Sign In.
- **Language switch** is visible on every auth screen (top-end) and remembered; first visit follows the browser (R-005).
- **Settings**: Display name (inline field + Save), Ways to sign in (email, phone: verified chip or amber "Not verified" + Verify; Change / Remove; keep at least one), Change Password, Language, Appearance, Storage cell, a System section with System Update and Administration cells (`admin-update-spec.md` section 1), Sign Out. Identifier changes go through the one-time-code dialog: `POST /me/identifier/challenge` -> six-digit field (`autocomplete=one-time-code`, `inputmode=numeric`) -> `PUT /me/identifier` / verify; resend with a countdown. Identifiers with `managed_by` are read-only with the "Managed by the administrator" caption (key in table E).
- Session: `GET /auth/me` on load; `401` anywhere -> sign-in screen with a toast "Please sign in again" (add string), keep the intended route.

## 9. Admin and update (R-013, R-020, R-027)

- **System Update** (`/update`, every approved member) and **Administration** (`/admin`, always in the drawer, explains itself when refused) are specified in `design/admin-update-spec.md` (R-111, R-112); do not restate them here. The update phases map to `GET /update` `phase`: idle, checking, downloading, installing, restarting, failed (+ last error); the endpoints are `GET /update`, `POST /update/check`, `POST /update/install`, `PUT /update/settings` (member session; changing settings and `force` still need the administrator password). `409` on install (transfers active) -> the "N transfers are running" dialog with Cancel / Install Anyway (`force`).
- One product version (no UI version). After Install: show progress steps; when the SSE stream closes or `/health` fails, show the **Updating, reconnecting** overlay (calm, not an error) and retry with backoff (1 s, 2 s, 4 s ... capped at 10 s, counter visible); when `/health` returns the new `version`, reload and show a "Updated to v..." toast. If it never returns within a few minutes, keep the overlay and add a "Try again" button; do not show a stack trace.
- **New version available** (the open tab's bundle version differs from `/health`): non-blocking glass banner "A new version is available / Reload to switch to {v}. Your uploads are not interrupted." with Reload and Later. Auto-reload only when the user is idle (no input for ~60 s) and no upload/archive download is active; while one is running show the second copy ("Will reload when your upload finishes"). A failed dynamic import triggers the same reload path.
- Settings: update mode (Manual/Automatic), window (the select lists 2-hour windows), channel (Stable / Pre-release with the caution text). Accounts waiting for approval: first group on the Administration page (Approve / Reject, `POST /admin/users/approve|reject`); count on the Administration badge.

## 10. Accessibility checklist for implementation

Skip link; focus ring everywhere; `listbox`/`option` semantics with `aria-multiselectable`; tick button named "Select {file}"; menu keyboard model (arrows, Esc, Home/End, typeahead); dialogs `role=dialog|alertdialog`, labelled, focus trap and return; toasts, banners and inline errors as live regions; progress bars with `role=progressbar`; `prefers-reduced-motion` (no shimmer, no bob, no sweeps, progress still updates), `prefers-reduced-transparency` (opaque surfaces), `prefers-contrast: more`; 44 px targets on touch; `lang` on the html element and on the language buttons; no color-only meaning (chips carry icon + word, charts carry legends with numbers); text up to 200 % zoom without horizontal scroll (the layout reflows; tab labels may wrap to two lines).

## 11. Backend gaps (data the design assumes that `/docs` does not provide)

1. **Thumbnails** for images and videos (`GET /files/:id/thumbnail?size=`) with cache headers; and a `kind` or `mime_type` field in the list response (the UI picks icons from it).
2. **Folder item count and size** in `GET /files` (`child_count`, `size_total`), and **parent name/path** in search results (`parent_id` and `parent_name`).
3. **Storage usage by kind** (photos, videos, audio, documents, other, trash) and drive capacity/free: `GET /storage` or extend `GET /drives`.
4. **Batch download size estimate** and a single endpoint that accepts several ids and a format (`zip` | `tar.gz`); today only `file.download_archive` is mentioned in audit logs. Response must stream (the design relies on it) and set `Content-Disposition` with a localized-safe filename.
5. **Audio metadata** (title, artist, cover art) for the player; fallback is the file name.
6. **Public share URL**: the share object should include the absolute path (`/s/<token>`), `can_download`, `expires_at`, `access_count`, and the public page needs a JSON endpoint for name, size, `shared_by`, mime type and (when allowed) a Range-capable download and a thumbnail.
7. **Resumable / chunked uploads** for very large files and an upload size limit value for the UI to show.
8. **SSE event vocabulary** documented for the UI: file created/renamed/moved/deleted, trash changed, share changed, storage changed, drive attached/detached, update phase changes, and `version` in a `hello` event on connect (R-027 compares it with `/health`).
9. **Update phase detail**: percent while downloading (`progress`), `installed_at`, release notes URL and the version to be installed, as in R-020; `GET /update` should also report running transfer count so the UI can warn before `409`.
10. **Account approvals count** for the admin badge (`GET /admin/users?status=pending` is enough; a lightweight count is nicer).
11. **Copy** (duplicate) is not offered in the UI because the API has no copy endpoint; add it if wanted (the glossary already has Copy).
12. **Rename/move conflict error code** (`409` today): add a machine-readable `code` (for example `NAME_TAKEN`) so the UI can show the localized inline message.
13. **Recent** (a "Recent" sidebar item) needs a "modified since" query; not designed. Add as a later requirement if the owner wants it.
14. **Shared with You (owner decision 3; built by R-071). Gap list as originally written: today shares are public links only** (`shares` has `file_id`, `owner_id`, `token`, `can_download`, `expires_at`, `access_count`, `is_active`; `GET /shares` lists only the caller's own; `/public/shares/:token` is anonymous; spec/backend.md). Nothing in the API can say "this share is for user X", so the tab cannot be built from what exists. Exactly what it needs:
    1. **Schema**: a `share_recipients` table (`share_id`, `user_id`, `created_at`, `seen_at` NULL until first opened; unique on the pair; cascade on share and user delete). A share with no recipient rows stays a public link; a share with recipients is user-addressed and has no token (or its token is not served publicly).
    2. **Create**: `POST /shares` accepts `recipient_ids: [user_id]` (alternative to a public link; same `can_download` and `expires_at`). Recipients must be approved, active users other than the owner.
    3. **List received**: `GET /shares/received` (JWT) returning for each share: `id`, file `id`, `name`, `kind`/`mime_type`, `size` (folders: `child_count`), `owner` (`id`, `display_name`), `created_at`, `expires_at`, `can_download`, `seen_at`. Expired and revoked shares are not returned. Newest first.
    4. **Access for recipients, authenticated by session, not by token**: metadata, thumbnail, Range-capable stream (preview) and download for the shared file; for a shared folder, listing its children and downloading them (and archive download, gap 4), read-only and limited to that subtree. Every one of these checks `share_recipients` for the caller, `is_active`, `expires_at`, `can_download` and that the file is not in the trash; audit log lines `share.received_view` / `share.received_download` with the recipient's user id.
    5. **Owner side**: `GET /shares` returns the recipients per share (id and display name) so "Shared by You" can show "Shared with Ming Li, Aunt Rose"; `DELETE /shares/:id` and an edit endpoint to add/remove recipients; revoking removes the item from the recipient's list immediately.
    6. **People picker**: `GET /users/directory` (JWT) returning only `id`, `display_name` and the avatar initial of other approved users (no email, no phone, no admin flags) so family members can be chosen without exposing contact details.
    7. **SSE**: `share.received` (recipient's stream) and `share.revoked`, plus an unseen count (or just `seen_at` in the list) for the blue dot; `POST /shares/:id/seen`.
    8. **Not needed in v1** (so not designed): copy-to-my-files, recipient re-sharing, comments.
    Fallback if the manager wants no schema change: keep public links only, drop the "Specific people" audience and the "Shared with You" tab, and let a family member paste a received link into the address bar (`/s/:token`).
15. **Phone numbers (owner decision 5)**: the API must store and compare identifiers as **E.164** (`+` and up to 15 digits). The server normalizes and validates (`400` with a machine-readable `code`: `PHONE_INVALID`, and `409 IDENTIFIER_TAKEN`), accepts an optional `region` (ISO 3166-1 alpha-2) next to a national-format number as an alternative to a full E.164 string, and returns the region with the account's phone so the UI can show national formatting and preselect the country. Text-message delivery of the verification code (R-012) needs an SMS provider; the one-time-code endpoints in section 8 are unchanged.

## 12. Owner decisions (final)

1. **File extensions are always shown**, in grid, list, search results, rename, trash, shares and the preview title. No "hide extensions" switch. Rename selects only the base name (not the extension) when it starts, so typing does not drop the extension. `HIG file-management.md` recommends hiding by default; this is a deliberate owner override, because the server's `name(1).ext` conflict rule makes the extension part of the identity.
2. **Appearance stays in Settings: Automatic / Light / Dark, default Automatic** (follows `prefers-color-scheme`, live while the page is open). The choice is stored in `localStorage` (`theme`); the `data-theme` attribute is applied before first paint to avoid a flash. Deliberate override of `HIG dark-mode.md` ("avoid offering an app-specific appearance setting"); Automatic as default keeps the system behaviour for everyone who never opens the control.
3. **Shared has two tabs: "Shared by You" and "Shared with You"** (segmented control under the page title; route `/shared` and `/shared?tab=with`; phone shows the same control). Design assumes shares can be addressed to a signed-in family member; see section 11 gap 14 for exactly what the backend needs. Details:
   - Shared with You rows: type icon or thumbnail, name with extension, "From {name}", "Shared {date}", size or item count, a "View only" chip when `can_download` is false, an amber expiry chip when 3 days or less remain, a blue dot plus screen-reader text "New" for items not yet opened. Actions: Open (preview or folder browse in a read-only folder view) and Download (hidden when not allowed). Recipients cannot rename, move, delete or re-share; they cannot stop a share (only the owner can). A recipient cannot "remove from my list" in v1.
   - Empty state: "Nothing has been shared with you" with the explanatory sentence, no action button (nothing the recipient can do).
   - The Share dialog gets an audience control: **Anyone with the link** (current behaviour, creates a public link) or **Specific people** (a checkbox list of other approved family members; no link is created; the primary button reads Share and is disabled until someone is ticked). Expiry and Allow Downloads apply to both. The confirmation phase says "Shared with {names}."
   - If the backend does not ship gap 14, the UI hides the segmented control and the audience control, and Shared remains the single "Shared by You" list.
   - The Shared tab/sidebar item carries no count badge; the blue dot on the "Shared with You" tab is the only new-item cue (SSE event `share.received` adds it).
4. **The public share page has a language switch**: the same three-way segmented control as the auth screens (English / 简体中文 / 繁體中文, each in its own name and `lang` attribute), top-end of the page, on the normal and the "link not available" states. First visit follows `Accept-Language`/`navigator.language` (`zh-TW`, `zh-HK`, `zh-MO`, `zh-Hant*` map to 繁體中文; other `zh*` to 简体中文; everything else English); the visitor's choice is remembered in `localStorage` (`lang`) and is independent of the sharer's language. Dates and sizes are formatted with `Intl` for the chosen language. `<html lang>` follows the switch.
5. **Phone numbers use a country-or-region picker.**
   - Control: a field row of `[CC +n]` button and the national-number input (`type=tel`, `inputmode=tel`, `autocomplete=tel-national`). The button shows the ISO code and dial code (not a flag; flags are not language-neutral and not reliably rendered), has `aria-haspopup=listbox`, `aria-expanded`, and an accessible name "Country or Region: {name} +{dial}". It opens an inline panel under the row (works identically in the 440 px dialog, the phone bottom sheet and the register page, so there is no nested modal): a search field, then "Suggested" (three entries picked from the UI language: English US/CA/GB, 简体 CN/SG/MY, 繁體 TW/HK/MO; hidden while searching), then "All Countries and Regions" sorted with `Intl.Collator` for the UI language. Search matches the localized name, the ISO code or the dial code with or without "+". The selected row is bold with a check; rows are 44 px; choosing a row closes the panel and returns focus to the button; Esc closes the panel first, then the dialog. No-match shows "No matching country or region".
   - The mockup lists 14 sample entries; the real list is the full ISO 3166 set with localized names from `Intl.DisplayNames` (Traditional uses Taiwan naming: 中國大陸, 香港, 澳門, 臺灣, 南韓). Default selection is the first suggested country; do not guess from IP.
   - Validation: format check with `libphonenumber`-style rules per country on blur and on Send Code, never while typing. Errors: "This number doesn’t look right for {country}. Check the digits." (field-level, `role=alert`, clears on the next keystroke) and "This number is already used by another account." The helper line "We’ll send a code by text message to confirm it." is replaced by the error and returns when it is fixed.
   - Where it appears: Settings > Ways to sign in > phone > Change (dialog "Change Phone Number", then the one-time-code phase shows the number in E.164 form); Register has an **Email | Phone number** segmented control above the identifier field, phone mode shows this control. Sign in keeps one free field (identifier is an email or a phone number) with the placeholder "name@example.com or +1 555 0134": a phone identifier must be written with its country code and `+`, because no country is known before sign-in. The UI sends the E.164 string (`+8613800138000`); display uses the national grouping for the number's country.
   - Backend needs: gap 15.

## 13. Direct manipulation layer (R-084 to R-087, rules in `system.md` section 24)

Mockup: `design/mockups/app/index.html`, Review tab, group *File browser* (New folder, New folder in an empty folder, Empty-area menu, Drag items onto a folder, Drag onto itself) and group *Preview* (Markdown, unsaved prompt). The mockup also runs the real gestures: click empty space, right-click empty space, press *New Folder*, drag a tile onto a folder or a breadcrumb segment (Chromium, desktop width), click the backdrop of a preview. Strings: glossary table E (`moved_*`, `drop_*`, `unsaved_*`, `discard`, `keep_editing`, `move_*`, `name_slash`, `sel_cleared`).

### 13.1 New folder is always available (R-084)

- **Where.** My Files only (every folder, grid and list, every width). Not shown in Trash, Shared with you, search results and Photos mode: those views cannot hold a new folder, so the button is absent, not disabled (Photos has *New Album*). Offline: disabled, like Upload (it needs the server).
  - Desktop and tablet (>= 700): a **tint** button *New Folder* (folder glyph 16, label 14/600, 36 px high) directly before the primary *Upload*; order in the toolbar: breadcrumb, search, view, sort, New Folder, Upload. Longest label checked: 新增資料夾 (5 characters, about 84 px), English *New Folder* (about 96 px); the breadcrumb is the element that shortens (ellipsis), never the buttons.
  - Phone (< 700): the `+` icon button (44 px) opens the add menu: *Upload Files*, *Upload Folder*, divider, *New Folder*. No separate button (the toolbar has no room; the add menu is one tap).
  - Empty area: right-click (or long-press 450 ms on touch) on blank file space opens the **area menu**: *New Folder*, divider, *Upload Files*, *Upload Folder*, divider, *Select All*. Right-click on blank space also clears the selection first (Finder behaviour), so the menu never describes a selection.
  - Empty folder: the empty state keeps *Upload Files* (primary) and adds *New Folder* (tint) beside it as a second entry; the hint text stays. The toolbar button is still there (rule 2).
  - Keyboard: `N` in My Files when no field is focused. (`Cmd/Ctrl+Shift+N` is reserved by browsers.) The menu items show no shortcut hint on touch.
- **Behaviour.**
  1. Pressing any entry puts a **placeholder** (a local row or tile, no request yet) at the start of the folder group: a folder icon and an inline name field, focused, the whole default name *Untitled Folder* selected (so typing replaces it). The field is the text-field component at 28 px, `--surface`, 2 px `--accent-fill` ring plus a 5 px 28 % halo; in list view it replaces the name in the first row. On phone the keyboard opens at once and the placeholder scrolls above it. Any current selection is cleared.
  2. **Enter** or leaving the field (click elsewhere, Tab) creates the folder: `POST` with the typed name; empty or whitespace falls back to the default name. **Esc** cancels: the placeholder is removed and no request is sent, so nothing needs cleaning up on the server. Typing `/` is refused with the inline hint `name_slash` (the field nudges 2 px, `--d1`).
  3. While the request runs the placeholder shows the folder with a small spinner in place of the item count (no blocking). On success the tile takes the **name the server returns**: a duplicate is renamed by the server and shown as it is (for example *Untitled Folder (1)*), without an error (R-084 "done when"). The new folder moves to its sorted place (folders first), scrolls into view (`scrollIntoView({block:'nearest'})`), is selected and focused, with the 1 s soft highlight used after uploads (static in reduced motion). Screen readers: polite status "Folder {name} created".
  4. On a failed request the placeholder returns with the field still holding the text, and a toast with the reason; no data is lost.
- **Tokens and components.** Reuses `.btn.tint`, `.menu`, `.input`; new class `.rename` (the inline name field) and `.nfp` (placeholder, pop-in with `--ease-spring`, `--d2`). The same inline field is used for **Rename** (selects the base name only, owner decision 12.1).

### 13.2 Move by dragging, and the folder picker (R-085)

**What can be dragged where.**

| | Drag source | Drop targets |
|---|---|---|
| My Files, grid and list | any file or folder tile or row; if the dragged item is part of the selection the whole selection moves, otherwise only that item (and it becomes the selection) | a folder tile or row, a breadcrumb segment (ancestors, including *Files*), the sidebar item *Files* (the root); the phone has none (touch keeps Move) |
| Search results, Trash, Shared with you, Photos | not draggable (read-only or not a folder context) | none; items from the app dropped there are refused (not-allowed cursor) |

(The sidebar lists no folders, so the root is its only drop target; a folder tree in the sidebar is not designed.)

**While dragging** (all on `dragstart` .. `dragend`; use native HTML drag and drop with `draggable`):

| Element | Look |
|---|---|
| Drag image | stack of up to three item thumbnails, 44 x 44 px, radius 10, each next layer offset 5 px right / 4 px down and rotated 3 deg, `0 6px 18px rgba(0,0,0,.28)` and a hairline; when more than one item, a red count badge (22 px, `--err`, white 12.5/700, 2 px `--bg` ring) at the top-end corner. The cursor hot spot is 18 px, 18 px. For one item the badge is absent |
| Source items | opacity 45 % while the drag lasts |
| **Valid target** | folder tile: `--accent-tint` fill, 2.5 px `--accent-fill` ring, the folder glyph scales to 1.05 (`--d2`, `--ease-spring`); row: tint and an inset ring; breadcrumb segment and sidebar *Files*: tint pill with ring. Ring #0071e3 on `--bg` is 4.7:1 light, #0a84ff 5.6:1 dark (graphic needs 3:1). A label *Move into {folder}* (`.dtip`: `--glass-pop`, 12.5/600, 14 px radius, `--sh-2`) appears above the target after 400 ms so colour is never the only cue; the same text goes to a polite live region. `dropEffect = move`. |
| **Invalid target** | no highlight and no `preventDefault`, so the browser shows the not-allowed cursor. Invalid: the dragged folder itself, any folder inside a dragged folder, the folder the items already sit in (the current breadcrumb segment), and any file tile. For self and descendants the label *Can't move a folder into itself* shows in `--err` after 400 ms |
| Empty space | nothing happens on drop (no highlight, not-allowed cursor); items stay |
| Cancel / refused drop | Esc, a drop outside the window or on an invalid target cancels with no change; the browser's drag image snaps back to the source, and the source items return to full opacity over `--d1` (`drag-and-drop.md`: feedback when a drop fails) |

**Drop.**

1. Dropped items leave the view at once (optimistic): fade and scale .96 over `--d1` (instant under reduced motion). The selection is cleared.
2. Toast (one line, `role=status`, **Undo**, 7 s, paused on hover or focus): *Moved 3 items to Family Photos* / *Moved "IMG_4821.jpg" to Family Photos*. **Undo** moves them back to their original folder, selects them and scrolls the first into view; if the person has since opened another folder, Undo navigates back to the original one first, so the result of the undo is always visible (`undo-and-redo.md`: "highlight the result of each undo"). If the original folder was removed meanwhile, they go to the root and the toast says so. `Cmd/Ctrl+Z` does the same for 30 s. There is no confirmation dialog.
3. Requests: use the existing move endpoint. If it takes one item per call, send them one by one (two at a time) and show **one** combined toast when all have settled. An item the server refuses stays or returns to the view (fades in over `--d1`) and is never lost. A name that already exists in the target is a `409` today (move does not auto-rename, backend rule): the toast reads *Moved 2 of 3 items to Family Photos* with a second line *1 not moved: the name already exists there.*, the unmoved item is selected and the action is **Show**. Offering *Keep both* would need the server to rename on move (backend gap 12; R-085 settles that the UI shows what the server does).
4. Spring-loaded folders (hovering 900 ms on a folder opens it so the target can be deeper) are P2, not designed.

**Does not clash with OS-file upload.** An internal drag puts the custom type `application/x-cloudhome-items` on the `dataTransfer`; the page shows the dashed upload overlay only when `types` contains `Files` and not that type, and counts `dragenter`/`dragleave` pairs for that case only. OS files dropped on a folder tile still upload into that folder (the tile gets the same ring with the label *Upload into {folder}*); OS files dropped on empty space upload to the current folder. Items dropped on the dashed overlay's area are ignored.

**Does not break text.** Only tiles and rows start a drag (the name field, search field and any input are excluded; while a name is being edited its tile is `draggable=false` and text inside the field can be selected and dragged as text). Tiles are already `user-select: none`; text elsewhere is unaffected.

**Keyboard, touch and screen reader (rule 7): the Move picker.** *Move* (selection bar and item menu) opens a dialog (centred 440 px; bottom sheet on phone) titled *Move 3 Items* / *Move "name"*: a path row (back chevron + current picker folder), a list of the folders in it (rows 44 px, folder glyph, name, chevron to go inside, the current folder of the items marked *Current folder* and disabled, a dragged folder and its descendants disabled with `aria-disabled`), *New Folder* (text button, adds the inline field of 13.1 inside the picker) and the primary **Move Here** (disabled until the chosen folder differs from the current one). Result: the same toast with Undo. Arrow keys move the list focus, Enter goes inside, Backspace goes up. Long-press then drag on touch is P2.

### 13.3 Click empty space to deselect (R-086)

- **Rule.** With items selected, a click or tap on empty space in the file area clears the selection and the selection bar returns to the normal toolbar. Esc does too (when no menu, dialog or layer is open). Announce "Selection cleared" (`sel_cleared`) through the polite live region.
- **Empty space exists.** The file area fills the visible height: the grid container has `min-height: 100%`, the list's wrapper too (the 120 px bottom padding is part of it). The gaps between tiles belong to the grid container, so clicks there deselect. The same applies to the Photos stream (gaps between justified rows and the area below the last row), Trash, Shared with you and search results.
- **Does not deselect.** Clicks on an item or its tick, the selection bar, toolbar buttons, the sidebar, menus, dialogs, the upload panel, toasts, banners, text fields, the preview layer. `Cmd/Ctrl`-click and `Shift`-click on empty space keep the selection. A press that starts on empty space and moves more than 4 px before release is not a click (it will become rubber-band selection, P2) and never deselects; a drag that started on an item never deselects either. Implementation: remember the `pointerdown` target and position; deselect on `click` only when the `pointerdown` was on empty space and movement was <= 4 px.
- **Touch.** A tap on empty space deselects; on phone the floating action bar leaves with it. In Photos' manual selection mode (after *Select*) an empty tap clears the set but the mode stays until *Done*.
- **Right-click on empty space** clears the selection and opens the area menu (13.1).

### 13.4 Preview is a layer (R-087)

| | Desktop >= 1100 | Tablet 700-1099 | Phone < 700 |
|---|---|---|---|
| Layer | margin 40 px top and bottom, 56 px sides; radius 20; max width 1480 px, centred | margin 28 px / 32 px; radius 20 | edge to edge, radius 0, no backdrop |
| Backdrop | the folder behind it dimmed `rgba(0,0,0,.42)` and blurred (28 px, saturate 1.15); reduced transparency: solid `rgba(0,0,0,.78)` | same | solid black |
| Layer surface | `#0b0b0d`, shadow `0 30px 80px rgba(0,0,0,.5)` and a 1 px `rgba(255,255,255,.08)` ring, both themes | same | none |
| Enter / exit | scale .96 to 1 and fade, `--d2` `--ease-spring`; exit fade `--d1`; reduced motion: fade only | same | slide up .35 s (`--ease`) as a push; reduced motion: fade |
| Closes with | backdrop click, close button, Esc, browser Back | same | close button, system Back, swipe down on **images** (follow the finger; commit at > 80 px or > 0.5 px/ms, the layer fades to transparent; otherwise spring back), never a tap on the picture |

- **What does not close it.** A click or tap on the media, its controls, the top bar, the thumbnail strip, arrows, the info panel and every menu. A press that **starts inside the layer** (seeking, panning, selecting text) and ends on the backdrop does not close it: close only when both `pointerdown` and `pointerup` targets are the backdrop. With a menu or popover open, a backdrop click closes that first (top-most layer first, same order as Esc).
- **After closing.** Back on the same folder: the folder stayed mounted (inert while the layer is open), so scroll position and selection are unchanged; focus returns to the tile that opened it (or to the tile of the image being shown, scrolled into view, after gallery navigation). Playback stops, PiP exits (R-088; player-spec 19).
- **Real full screen** (`F`, the full-screen button) hides margin and backdrop; Esc leaves full screen first.
- **Dirty Markdown (R-083).** The Markdown preview shows "Editing" and a dot under the title once something is typed. Any close path (close button, Esc, backdrop click, Back, moving to another file, route change) goes through `requestClose()`: clean, it closes; dirty, it opens the **unsaved-changes alert** (320 px `.alert`, stacked buttons): title *Save changes to "{name}"?*, text *Your changes are lost if you don't save them.*, **Save** (primary, default, Enter), **Discard** (destructive tint), **Keep Editing** (plain; Esc and a click outside the alert also mean Keep Editing). Save runs the save and then closes; a failed save keeps the layer and shows the error. A tab close or reload also triggers the browser's `beforeunload` prompt while dirty. The close button has the same prompt (it had none).
- **Accessibility.** The layer is `role=dialog`, `aria-modal`, labelled with the file name; the folder behind is `inert` and `aria-hidden`; focus is trapped; the backdrop is `role=presentation` and not in the tab order (Esc and the close button are the keyboard paths).
- **Tablet touch.** A tap on the backdrop closes; swipe down on an image works as on phone.

### 13.5 Smaller rules adopted from the audit (`design/reviews/interaction-audit.md`)

- Dialogs with typed text ignore backdrop clicks (nudge 1.02, `--d1`); clean dialogs close on it. Cancel and Esc always close.
- Undo toasts last 7 s and pause while pointer or focus is on them.
- Rename: click the name of the only selected item (after 500 ms, not part of a double-click) or `F2`.
- Same gestures everywhere: long-press opens the item menu (first row *Select*); selection, Shift range, right-click menu behave identically in My Files, Shared with you, Trash, Photos and search results (Trash and Shared rows get the selection model, R-086).

### 13.6 Backend gaps added by this section

1. Move: a batch endpoint (several ids, one call, per-item result) and an optional `on_conflict=rename` so *Keep both* is possible. Until then: one request per item and the refusal described in 13.2.
2. Create folder: the name returned in the response (already assumed), and `409`-free duplicate handling (server renames) as in R-084 "done when".
3. Update download cancel (audit A1).
