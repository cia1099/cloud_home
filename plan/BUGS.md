# Bugs found by the tester

## B-001 (P1, security/correctness) A chat button can overturn a concurrent decision; two decisions on one account

**Status: fixed** on `agent/B-001-decide-race`. `approval_service::decide` takes `overturn_rejection: bool`
(admin endpoint `true`, chat button `false`); the approve UPDATE only matches `rejected` when it is true, so a
losing chat Approve gets 0 rows -> `Conflict` -> "Already decided". Unit test
`chat_style_approve_cannot_overturn_a_rejection` added. The 200-iteration loop is recorded in the report.

Found while diagnosing the flaky `chat::flow_tests::simultaneous_presses_produce_exactly_one_decision`
(fails about 1 run in 4, `assertion left == right: left 0, right 1` on `losers.len()`).
The test is correct; the product code violates spec/admin_chat.md §8 item 7 ("two simultaneous presses -> one decision")
and §5 ("two admins tapping at once -> exactly one wins").

**Where:** `src/chat/dispatch.rs`, `on_button` (the block that starts with `if user.approval_status == APPROVAL_PENDING`),
together with `src/services/approval_service.rs`, `decide`, `Decision::Approve` branch.

**Cause (verified by measurement, below):** `on_button` reads the account (`user_service::get`), checks
`approval_status == pending` on that snapshot, then calls `decide(..)`. Between the read and the UPDATE another press
can commit. For a **reject** that is harmless (its UPDATE is `WHERE approval_status = 'pending'`). For an **approve** it is not:
the approve UPDATE is `WHERE approval_status IN ('pending', 'rejected')`, because the admin endpoint is allowed to
overturn a rejection ("reject then approve is allowed", spec section 8 item 4). So when admin 2's Reject commits first
and admin 1's Approve already passed the stale `pending` check, the Approve succeeds (`rows_affected == 1`, `changed = true`):
- both presses "win": two audit events (`user.reject` then `user.approve`) for one account, the rejection is silently reversed
  and the account ends **approved**;
- nobody gets the "Already decided ..." reply (the test's `losers == 0`);
- the message edits are refreshed from the final state, so the rejecting admin sees "Approved by <other admin>".
A rejection made in chat can therefore be reversed by a concurrent chat tap that the rejecting admin never intended
to compete with. Overturning is meant to be a deliberate action through the admin endpoint, not a race outcome of a button.

**Evidence:** temporary instrumented copy of the test (not committed), 40 iterations, two admins pressing
Approve and Reject through `tokio::join!`:

    final=approved by=chat:telegram:1 already_decided_msgs=1 audit_approve=1 audit_reject=0   x31
    final=approved by=chat:telegram:1 already_decided_msgs=0 audit_approve=1 audit_reject=1   x9   <- the bug

(An earlier 60-iteration run gave 12 of 60 with `already_decided_msgs=0`; in every case the final state was `approved`.)

**Not covered by a committed regression test** because the window is a few microseconds and cannot be forced from
outside the crate; the committed `simultaneous_decisions_from_chat_and_http_produce_exactly_one`
(`tests/chat_fake.rs`) uses same-direction decisions (approve vs approve), which is deterministic and passes.
`chat::flow_tests::simultaneous_presses_produce_exactly_one_decision` is the regression test once fixed.

**Suggested fix (no parallel versions, per CLAUDE.md):** give `approval_service::decide` an explicit parameter for whether a
rejection may be overturned (admin endpoint: yes; chat button: no), and make the approve UPDATE's status list depend on it:
chat passes `false`, so it only matches `approval_status = 'pending'`; 0 rows then falls through to the existing
`AppError::Conflict` arm in `on_button`, which already maps to "Already decided ..." and sets `won = false`.
Equivalent alternative: make `on_button` do the whole transition in one conditional UPDATE keyed on `pending`
and drop the read-then-check. Expiry (`expire_pending`) already only touches `pending`.
After the fix run the flaky test in a loop (for example 200 iterations) to confirm it never fails.

## B-002 (P2, data safety / disk leak) An upload interrupted midway leaves its bytes on disk with no database row

**Status: fixed** (branch `agent/B-002-upload-orphan`: drop guard deletes the partial file unless the row is inserted). Found by `tests/api_http.rs::upload_interrupted_midway_leaves_no_orphan_file_on_disk`
(the only test in the suite that fails today; it passes once the bug is fixed).

**Repro (against a running server, any account, token in `$T`):**
1. Open a TCP connection to the server and send
   `POST /api/v1/files/upload` with `Authorization: Bearer $T`, `Content-Type: multipart/form-data; boundary=B`,
   `Content-Length: 1000000+...`, then the multipart header of a `file` part named `half.bin` and 100 000 bytes of body.
2. Close the connection without sending the rest (a browser tab closed or a dropped Wi-Fi link does the same).
3. `GET /files` shows nothing and `GET /usage` shows `used_bytes: 0`, but
   `find <drive>/cloud_home_data/users/<user_id> -type f` lists one file (the partial upload, named by its random id).

**Expected:** a failed upload leaves nothing behind (the comment in `handlers/files.rs` says so: "失败时清理已写入的物理文件，避免孤儿").
**Actual:** the partial file stays forever. It is not in `files`, so it is invisible to usage numbers, the trash cleaner and
account purge; it only costs disk space (repeated failed uploads of large files fill the drive silently).

**Where (read, not speculated about further):** `src/handlers/files.rs` `upload`. The `remove_file(&physical_path)` cleanup
only runs when `finalize_upload` returns `Err`. Errors raised earlier, inside the `while let Some(..) = multipart.next_field()`
loop (`field.chunk()` -> `BadRequest("文件流读取失败")`, `out.write_all(..)?`), return with `?` before that cleanup, and a client
disconnect that drops the handler future skips it as well.

## Notes (not bugs)

- Removing the last identifier (`DELETE /me/identifier` for the only email/phone) is rejected, but only after the one-time code
  was verified and consumed, so the user must request a new code (it also counts toward the 3-per-hour limit). Harmless, listed
  because `tests/api_http.rs` has to request a fresh code after that attempt.
- `GET /usage/breakdown` returns every account's username and byte totals to any logged-in user. That is what the spec says
  ("任意已登录用户可见"); the isolation test asserts it contains no file names. Flagging it in case the owner considers per-account
  byte totals private.

- `cloud_home` is a binary-only crate and `FakeProvider` exists only under `cfg(test)`, so the integration tests in
  `tests/` cannot link against it. `tests/chat_fake.rs` therefore re-compiles the same sources with `#[path]` (see the
  header comment there). Splitting `src/` into `lib.rs` + a thin `main.rs` would remove that boilerplate
  and also stop the mirrored unit tests from running twice.
- `cargo test` reports `lifecycle.rs: method wait_idle is never used` (a pre-existing idle-code warning, R-070).

## B-004 (P2, API contract) Malformed or ill-typed JSON bodies get a `text/plain` axum rejection, not the JSON error envelope

**Status: fixed** (branch `agent/B-004-json-envelope`: one `ApiJson` extractor in `src/error.rs` replaces `axum::Json` for request bodies; codes `INVALID_JSON` 400, `INVALID_BODY` 422, `UNSUPPORTED_MEDIA_TYPE` 415, `PAYLOAD_TOO_LARGE` 413; the probe test now requires the envelope). Originally: Found by the R-030 second round (`malformed_json_bodies_are_client_errors_and_change_nothing`,
`tests/api_http.rs`; it asserts only "4xx, nothing changed", so the suite stays green until this is fixed;
then tighten it to require the envelope).

`spec/backend.md` line 298 says every error is `{ "error": { "code", "message" } }`. Every JSON endpoint uses the stock
axum `Json` extractor, whose rejection bypasses `AppError` (no `JsonRejection` handling anywhere in `src/`).

**Repro** (server running on `$PORT`, `$TOKEN` = any account's Bearer token):
```
curl -si -XPOST localhost:$PORT/api/v1/folders -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{not json'
curl -si -XPOST localhost:$PORT/api/v1/files/download -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"ids":["<uuid>"],"format":"rar"}'
```
**Expected:** 400 (or 422) with `Content-Type: application/json` and body `{"error":{"code":...,"message":...}}`.
**Actual:** `400`/`422` with `Content-Type: text/plain; charset=utf-8`, e.g.
`Failed to deserialize the JSON body into the target type: format: unknown variant `rar`, expected `zip` or `tar.gz` at line 1 column 15`.
Measured on `POST /folders`, `/shares`, `/files/download`, `PATCH /me`, `POST /me/password` with `{not json` (400),
`[]` and `{"name": 5}` (422): all `text/plain`. A client that parses every error as JSON breaks on these.

## B-005 (P0, UI regression) Photos mode is unstyled: `photos/photos.css` is no longer imported anywhere

**Status: fixed** (verified by the R-078 browser run on 165590a; the album, wall and largest-photos journeys pass). Originally: Found by the R-078 browser run on `agent/manager` (588a335).

Commit `0a2d3e8` (wip: R-078 collections UI) replaced the stylesheet import in `ui/src/shell/AppShell.tsx` (it used to
carry `import '../photos/photos.css'`, added in `09a9c1d`) with `import '../collections/collections.css'`.
`grep -rn "photos.css" ui/src` now finds nothing, so none of the R-077 gallery rules reach `ui/dist`.

**Repro:** `cargo build && (cd ui && bun install --frozen-lockfile && bun run build)`, start the server with a throwaway
`DEV_DRIVE_PATH`, register, upload a few JPEGs, open `/photos` in a 1280x800 browser.
**Expected:** the justified wall (several photos per row, scrubber at the right edge, styled Drive | Photos switch).
**Actual:** one huge photo per row, no scrubber, the Drive/Photos switch is two bare icons above their labels.
`grep -c pscroll ui/dist/assets/*.css` prints `0`. Evidence: `plan/media/R-078/B-005-photos-wall-unstyled.png`.
Consequence: 7 of the 19 R-077 browser tests in `e2e/ui/photos.test.ts` fail (wall layout, scrubber, selection,
lightbox, Show in Folder, phone tab bar, scroll performance).
The other R-078 browser tests were run against a copy of `ui/` in a scratch directory with only that import line added
back (product source untouched), so the collections screens could be judged on their own.

## B-006 (P0, UI/API contract) Albums page, Add to Album and Largest Photos crash to a blank page: list responses are bare arrays, the UI reads `.items`

**Status: fixed** (verified by the R-078 browser run on 165590a; the album, wall and largest-photos journeys pass). Originally: Found by the R-078 browser run on `agent/manager` (588a335).

`ui/src/api/collections.ts` reads `api<{ items: Album[] }>('/photos/albums').then((r) => r.items)` and
`api<{ items: Photo[] }>('/photos/largest?limit=N').then((r) => r.items)`, but the backend answers both with
`{"data": [ ... ]}` (a bare array; `spec/backend.md` and `tests/api_http.rs`, which does `data().as_array()`, agree with the backend).
`r.items` is `undefined`, the next `.filter` / `[0]` throws and React unmounts the whole app.

**Repro:** server as in B-005 (with the stylesheet import restored or not, it does not matter), register, upload one JPEG, open
`/photos/albums` and `/photos/library/largest` in a browser.
**Expected:** the album grid (or "No Albums Yet") and the largest-photos list.
**Actual:** an empty `<div id="root"></div>`; page errors `Cannot read properties of undefined (reading 'filter')` on
`/photos/albums` and `Cannot read properties of undefined (reading '0')` on `/photos/library/largest`.
Raw API for comparison: `GET /api/v1/photos/albums` -> `200 {"data":[]}`; `GET /api/v1/photos/largest?limit=12` -> `200 {"data":[{...}]}`.
Also affects every screen that lists albums (the Add to Album picker from the selection bar and the lightbox).
The unit tests did not catch it because they mock the API with the shape the UI expects. The other R-078 browser tests ran
against a scratch copy of `ui/` with both `.then((r) => r.items)` removed (product source untouched).

## B-007 (P0, UI) Opening a manual album that contains photos throws "Invalid time value" and leaves a blank page

**Status: fixed** (verified by the R-078 browser run on 165590a; the album, wall and largest-photos journeys pass). Originally: Found by the R-078 browser run on `agent/manager` (588a335); reproduced with B-005 and B-006 worked around in a scratch copy of `ui/`.

**Repro:** register, upload three JPEGs with EXIF dates, `POST /api/v1/photos/albums {"name":"A"}`, `POST /api/v1/photos/albums/<id>/items {"file_ids":[3 ids]}`
(both 2xx), then open `/photos/albums/<id>` in a 1280x800 browser.
**Expected:** the album wall with 3 tiles and the subtitle "3 photos · date range".
**Actual:** requests `GET /photos/albums/<id>` and `GET /photos?album=<id>&limit=500` both return 200, then the page error
`Invalid time value` is thrown and the page stays blank (0 `.ph` elements). Evidence: `plan/media/R-078/B-007-album-with-photos-blank.png`.
Same result right after "Add Photos" in the album UI, so the album journeys (add, arrange, rename, delete from the album page)
could not be completed in a browser. Cause not verified.

## B-008 (P3, UI) New Album dialog: Enter on an empty name does nothing

**Status: fixed (merged in session 13).** `design/collections-spec.md` section 2 says an empty submit shows the inline `al.name_required` error. The Create button is
disabled while the name is empty, so pressing Enter in the empty field does not submit and no error appears; the error only shows after typing and
clearing the field. Repro: Albums > New > New Album..., press Enter with the field empty.

## B-009 (P1, UI, phone) Photos selection actions are positioned above the screen and cannot be tapped

**Status: fixed (merged in session 13).** Found by the R-078 browser run (`e2e/ui/collections.test.ts`, test "phone: the selection actions sit inside the screen above the tab bar (B-009)", currently failing on purpose).

**Repro:** register, upload a JPEG, open `/photos` in a 390x844 touch browser, tap Select, tap a photo.
**Expected:** the action bar (Favorite, Add to Album, Hide, Trash, More) floats above the tab bar, as `app.css` (`.selbar .acts { position: fixed; bottom: calc(var(--tab-h) + ...) }`) intends.
**Actual:** `.selbar .acts` has `position: fixed` and a bounding box of y=-74, height 64 (bottom edge at -10), so it is completely off-screen; Playwright reports "element is outside of the viewport" when clicking Favorite. The only way to use it is a synthetic click.
Observed, not verified as the cause: the parent `.bar` has `backdrop-filter`, and a filtered ancestor becomes the containing block of `position: fixed` children.

## B-010 (P3, UI, accessibility) Phone "New" button on the Albums page has no accessible name

**Status: fixed (merged in session 13).** On a phone (<700px) `.photos .bar .btn.tint .btn-label` and the plain/primary variants are `display: none`, so the icon-only
`button[aria-haspopup=menu]` (plus + chevron) has no text and no `aria-label`; `getByRole('button', { name: 'New' })` finds nothing at 390px width, a screen reader announces an unnamed button.
**Repro:** open `/photos/albums` at 390x844, inspect the button in `.bar`. **Expected:** name "New" (aria-label). **Actual:** none.

## B-011 (P2, API) `/search` treats `_` and `%` in the query as SQL wildcards

**Status: fixed (merged in session 13).** Repro with a fresh account: create the folder `Hideme` and the file `HIDE_1.jpg`; `GET /api/v1/search?q=HIDE_` returns both
(`HIDE_1.jpg` and the folder `Hideme`; `_` matched `m`); `q=HIDE%25` (a literal `%`) also returns both. `q=HIDE_1` returns only the file.
**Expected:** a literal substring match, so `HIDE_` finds only names containing `HIDE_`. Only the user's own files are returned, so this is not an isolation issue.

## B-012 (P3, UI) Photos: Escape does not clear the selection while the day tick has the focus

**Status: fixed**, confirmed 2026-12-31: its test in `e2e/ui/photos.test.ts` passes in the full run.
**Repro:** register, upload a JPEG with an EXIF date, open `/photos` in a 1280x800 browser, hover the day header, click its round tick ("Select all photos from ..."); the selection bar appears with "1 selected". Press Escape.
**Expected:** the selection is cleared (Escape does this when a tile has the focus). **Actual:** the selection bar stays. `document.activeElement` is the `button.dtick`; in `ui/src/photos/Gallery.tsx` the Escape handler is `onKeyDown` on the `.ptiles` listbox, and the day tick lives in the sibling `.phdrs`, so it never sees the key (read from the source, not otherwise verified).

## B-013 (P4, UI, phone) Photos viewer closes when a swipe starts in the first instant after the tap that opened it

**Status: open, low.** Seen with synthetic touch only (CDP `Input.dispatchTouchEvent`), cause not verified.
**Repro:** 390x844 touch browser, `/photos` with 300+ photos, tap the first tile, wait for the dialog and its `.lb-slide` elements (2), then immediately send a left swipe (touchStart x=330, moves to x=40, touchEnd). **Actual:** the URL goes back to `/photos` (viewer closed, 2 of 2 tries). With 200 ms, 500 ms or 1000 ms between the tap and the swipe the viewer steps to the next photo (`?p=` changes). **Expected:** the swipe steps to the next photo at any time.
Also seen: a keyboard ArrowRight pressed while the neighbour photo is still loading (`older === 'pending'`) is ignored, not queued, so holding the key down skips presses.

## B-014 (P2, UI, phone and tablet) Library list: the count and the chevron overlap the row labels

**Status: fixed (verified 2026-12-11 against the build at 60c28c1: the same e2e test passes).** `e2e/ui/collections.test.ts` test "phone width > tab bar, albums grid, ..." fails at the Library step (`getByText('Favorites').visible()` never becomes visible, because the label box has zero width).
**Repro:** register, open `/photos/library` in a 390x844 browser (or press the Library tab). **Expected:** each row is icon, label, count, chevron, with the count and the chevron at the right edge (`ui/src/collections/collections.css` `.lrow { display: flex }` ... `.lrow .nm { flex: 1 }`). **Actual:** "Favorites" and "Hidden" have the count "0" drawn on top of their letters, the chevron sits right after "Duplicates", "Largest Photos" and "Photos Settings" wrap to two lines. Evidence: `plan/media/ui-session-14/B-014-library-phone-overlap.png`.
Verified: `LibraryRow` uses the class `lrow`, which `ui/src/styles/app.css` also defines for the Files list view (`.lhead, .lrow { display: grid; grid-template-columns: 28px minmax(0, 1fr) 130px 170px 100px 36px }`, `.lrow .nm { grid-column: 2 }`); both rules apply to the Library rows.

## B-015 (P1, test harness) `scripts/e2e_update.sh` aborts: "server A did not come up"

**Status: fixed in the harness (tester, 2026-12-20): `scripts/e2e_update.sh` now mounts a fake external drive, a directory under `VOLUMES_WATCH_PATH` that the macOS detector accepts, and drops `DEV_DRIVE_PATH`; run result 100 passed, 0 failed. The script needs macOS (the Linux detector only reads `/proc/mounts` under `/media`). Found 2026-12-20 by backend-engineer, confirmed by the manager on agent/manager.** Since 05539d1 (R-108 c) an installed appliance (`UPDATE_ROOT/current` is a symlink) never falls back to `./dev_drive` and answers `503 DRIVE_UNAVAILABLE` until a real external drive appears. The OTA e2e lays out exactly such an install and gives it no drive, so server A never becomes healthy and every update scenario is skipped. Consequence: the e2e_update run required by the release rule was not green on v0.4.0-rc.2 (it last passed on rc.1, 100/100). Fix belongs to the test harness: give the installed copy a fake external drive the detector accepts (e.g. a mount-like directory under `VOLUMES_WATCH_PATH`), not a product fallback.

## B-016 (P1, backend, data loss) Trash: an item trashed before its folder is erased together with the folder, or erased after the folder was restored

**Status: fixed (36dc0fa, merged 2026-12-29; HTTP tests for both cases, nested rows, restore of an account, and an upgraded drive).** Found by backend-engineer while working on R-125, reproduced by the manager over HTTP on a throwaway server, 2026-12-29. The same code is in the released v0.5.0.
**Case A:** trash `inner.txt` in folder F, trash F, *Delete Forever* on F. **Expected:** `inner.txt` keeps its own Trash row until its own date. **Actual:** the row and the file are gone. Expiry of F does the same.
**Case B (worse):** trash `inner.txt`, trash F, restore F. **Expected:** `inner.txt` stays in the Trash. **Actual:** it is live again in F **and** still has its Trash row; deleting that row, *Empty Trash* or its expiry after 7 days erases the live file (download answers 404 afterwards).

## B-017 (P2, backend) Uploading several files of the same name at once: one fails with an internal error, or two files end up with the same name

**Status: fixed (agent/B-017-upload-names).** Reproduced and tested over HTTP against the real binary (`tests/api_http.rs`: `parallel_uploads_of_one_name_all_succeed_under_their_own_names`, `parallel_folder_creation_rename_move_and_restore_never_share_a_name`; 16 requests at once, in a folder and at the top level, names free and taken). Before the fix: a 500 in a folder, and 11 distinct names for 48 uploads at the top level. Fix: one lock (`file_service::NAME_LOCK`) is held from the name check to the write by create, rename, move and restore. No migration; same-name rows an old database already holds are left as they are. Seen once by the designer (second look, 2026-12-29: three uploads at once into a folder that already held the names, "Upload failed", "Cloud Home had a problem"). Not reproduced yet; the manager read the cause in the code: `file_service::dedupe_name` looks for a free name and `insert_entry` inserts it later, with nothing in between that keeps the name. In a folder the unique index refuses the second insert (internal error); at the top level `parent_id` is NULL, which the index never compares, so both rows may keep the same name. Phones often name every photo `image.jpg`.
**Expected:** every upload succeeds, each under its own name.

## B-018 (P1, web app, account isolation) Signing in as somebody else in a second tab sends the first account's waiting uploads into the new account

**Status: fixed (verified 2026-12-31 by tester on the build of 8d22df3).** The test below passes. Also checked by hand, each with a second account signing in: a drop of five folder trees of which most are not made yet (second tab signs out and in; cookie replaced with and without live events), and a Google Photos import while files are sent and while albums are written. The second account stayed empty (files, Trash, photos, albums); after signing in again as the first account in the stale tab and dropping the same again, every file, folder, album and favorite was there once. With the `X-Account-Id` header removed in the page, the same script shows a folder and albums arriving in the second account.
**Repro:** two accounts A and B on one box. Tab 1: signed in as A, open `/files`, add several loose files into My Drive so that some are still waiting (large files, or a slow link). Tab 2 (same browser): Sign Out, sign in as B. Leave tab 1 alone until it ends.
**Expected:** nothing of A reaches B; tab 1 stops and shows sign-in. **Actual:** tab 1 goes on; with 6 files of 6 s each, all 6 (`private0.txt` to `private5.txt`) are in B's My Drive.
**Scope seen:** loose files into My Drive. A dropped folder and a Photos import, whose folders already existed in A, failed all 6 items instead (the box answers 404 for A's folder ids) and put nothing into B. Not tried: a drop of several folders of which some are not made yet.

## B-019 (P3, web app) `a(1).txt` next to `a.txt`: after a stop the second file is counted "already there" and never sent

**Status: fixed (verified 2026-12-31 by tester on 8d22df3).** `e2e/ui/migration_real.test.ts` "... (B-019)" passes.
**Repro:** upload folder `Docs` with `a.txt` (3 bytes). Then drop `Docs` with `a.txt` (6 bytes) and `a(1).txt` (6 bytes, other content). Close the tab after `a.txt` has arrived and before `a(1).txt` is sent. Drop the same folder again.
**Expected:** `a(1).txt`'s content arrives, and no second copy of the new `a.txt`. **Actual:** the box's `a(1).txt` (which holds the new `a.txt`) has the same name and size, so the dropped `a(1).txt` counts as already there; the new `a.txt` is sent once more as `a(2).txt`. The content of `a(1).txt` is nowhere on the box, and the panel says the upload is complete. Needs two files of exactly the same size with these two names.

## B-020 (P3, backend) Power loss or a killed process during an upload leaves the half-written file on the drive for good

**Status: fixed (verified 2026-12-31 by tester on 8d22df3).** `e2e/ui/migration_real.test.ts` "... (B-020)" passes (server killed during the upload and started again: no item, no half-written file).
**Repro:** send `POST /api/v1/files/upload` with `Content-Length: 8000000`, write 3,000,000 bytes, `kill -9` the server, start it again.
**Expected:** neither an item nor a file. **Actual:** no item, but the partial file stays under the user's folder on the drive. No start-up clean-up was found in `src/`; the space is never given back and no page counts it.

## B-021 (P4, web app) Two tabs that drop the same new folder at the same moment make `Work` and `Work(1)`

**Status: open, low.** Nothing is lost. **Repro:** two tabs of one account on `/files`, drop the same folder (10 files in two subfolders) into both at once. **Actual:** the box holds `Work/` and `Work(1)/` with its subfolders, not one merged folder. A second tab started after the first has made the folder merges correctly.

## B-022 (P3, backend, chat) A tap on a superseded or expired sign-in request gets no answer at all

**Status: fixed** (R-068): every tap is acknowledged, and an unclaimed tap from a linked member chat is answered "This button is no longer valid"; strangers get nothing.

**Repro (two-app harness of `src/chat/multi_app_tests.rs`; on a real box the same with the buttons):**
1. Account linked on Telegram (T1) and LINE (L1), Approve New Devices on; `request_approval` for a new device. Keep the button tokens.
2. Either (a) wait 30 s and `resend_approval`, or (b) let 5 minutes pass and poll `approval_state` once (the sign-in page does this).
3. Press the first message's Approve: `handle_update(LN, press("L1", token))`; for (a) also from Telegram.

**Expected:** the reply "This button is no longer valid (used, expired or not yours)."; the Telegram tap acknowledged.
**Actual:** (a) and (b) send 0 messages; Telegram `acks=[]` (checked for (a)). `send_with_actions` and `end_pending` delete the token rows, so `on_session_button` no longer knows the token and the tap falls through to the stranger path. LINE keeps the old buttons on screen, so this is where a family member is likely to tap.

## B-023 (P3, backend, chat/security) A chat that was just unlinked still receives the 4-digit sign-in code

**Status: fixed** (R-068): an edit or follow-up only reaches copies whose chat is still linked to the account; unpairing also drops the in-flight queue rows and the cached alert recipient.
1. Account linked on Telegram (T1) and LINE (L1), Approve New Devices on; `request_approval` for a new device.
2. Before answering, unlink LINE (`disconnect_member(user, Line)`, the same as `DELETE /me/chat/line` or an admin's `/unlink`).
3. Tap Approve in Telegram.

**Expected:** nothing more goes to L1.
**Actual:** L1 gets the follow-up "Approved. Type this code on the new device to finish signing in: 6075 ... Approved in Telegram" (on real LINE, a new push to the unlinked chat). The copy recorded for L1 is not removed on unlink and `edit_copies` only checks that the app is enabled. L1's own buttons are correctly refused.

## B-024 (P2, backend) Pulling the data drive kills the process with SIGBUS

**Status: fixed** on `agent/B-024-drive-pulled`: the database uses the rollback journal (`PERSIST`, `synchronous=FULL`), so no file on the drive is memory-mapped; connections with dead handles are replaced; the API answers 503 while the drive is gone. The repro below passes 3 of 3 runs, and 3 of 3 with a replug faster than the monitor. Not a chat fault: it happens with no chat app configured. Seen on macOS with a force-detached disk image; **not** tried with a real USB drive or on Linux (before or after the fix).

**Repro:**
1. `hdiutil create -size 60m -fs APFS -volname x <tmp>/d.dmg; hdiutil attach <tmp>/d.dmg -mountpoint <tmp>/drive -nobrowse`
2. Run `target/debug/cloud_home` with `DEV_DRIVE_PATH=<tmp>/drive`, a throwaway `JWT_SECRET`, temp `LOG_DIR` and `UPDATE_ROOT`; register one account.
3. `hdiutil detach <tmp>/drive -force`, then `curl localhost:$PORT/api/v1/health`.

**Expected:** the process stays up and answers `503 DRIVE_UNAVAILABLE`; the "drive unplugged" chat alert goes out.
**Actual:** the connection is closed without a response and the process is gone within 2 s (exit by SIGBUS). macOS crash report: `EXC_BAD_ACCESS SIGBUS` in `_platform_memmove` <- `walIndexTryHdr` <- `sqlite3WalBeginReadTransaction` <- `sqlite3_step`. With a chat app on, the last log line is `drive.detached`. After reattaching and starting again, sign-in works (200). The installed services restart the process (systemd `Restart=always`, launchd `KeepAlive`), but a box waiting for its drive has no database and no chat, so the unplug alert can be lost.

## B-025 (P3, web app) A page that was open when the drive went stays on "The drive is not connected" after the drive is back

**Status: fixed** (merged, 9f59113; checked by the tester with a force-detached disk image). A page showing the state asks the box every 5 s (only from a shown tab) and loads again once the drive is back; browser check in `e2e/ui/drive_gone.test.ts` (renamed data folder, not a disk image). The red line on the sign-in and share pages stays until the next press, as allowed. Seen on 9fa2fa2, Chromium 1280 and 390, en and zh-Hans, with a force-detached disk image.
**Repro:** signed in, open `/files`. Detach the data drive (`hdiutil detach <mountpoint> -force`, or rename `cloud_home_data`), open a folder (or Albums, or Settings > Devices). Attach again at the same path and wait.
**Expected:** as the page says, "Plug the drive back in and Cloud Home will pick up where it left off." **Actual:** the folder, Albums and Devices pages still show the message 90 s later (25 s for Albums and Devices); *Try Again* brings them back at once, without a new sign-in. Pages *opened* while the drive was gone do come back by themselves, and so did an open Trash page when a finished upload sent a live event. Nothing is lost.
**Related, same repro:** `/signin` and the public share page keep their red "not connected" line until the button is pressed again, which then works.

## B-026 (P4, backend) The half-written file of an upload cut off by a pulled drive stays until the box restarts

**Status: fixed** (merged, 36bb2e7): the box remembers the uploads it could not delete while the drive was away and removes them a few seconds after it is back (checked every 5 s, so a replug faster than the drive monitor counts too). Seen with a force-detached disk image; **not** tried with a real USB drive or on Linux. Before the fix (9fa2fa2): since B-024 the box stays up, and the clean-up of B-020 (`sweep_leftovers`) ran at start only.
**Repro:** upload 6 MB at about 700 KB/s, force-detach the data drive after 3 s, attach it again and let the upload finish (it does, by itself). `find <mountpoint>/cloud_home_data/users -type f`.
**Expected:** only the stored file. **Actual:** also the cut-off copy (2,129,536 bytes) and its marker in `.uploading/`; no page counts it. After a restart of the box both are gone. One such copy per upload that was running when the drive went.

## B-027 (P3, web app/backend) With 6 or more Cloud Home tabs in one browser on a plain-http address, the next page does not load

**Status: fixed** (merged, 9f59113; checked by the tester with 8 real tabs in a headed Chromium). Cause confirmed by measurement (Chromium and WebKit, plain HTTP, one browser context): tabs 1 to 6 load in 69 to 133 ms with one `GET /events/stream` each, tab 7 does not load within 8 s, and arrives 66 to 90 ms after one other tab is closed. Now a hidden tab holds no stream and loads again when shown (`e2e/ui/many_tabs.test.ts`, visibility set by the test). Left: 7 or more windows that are all visible at once. Noticed by the tester on 9fa2fa2, not repeated on purpose: with 6 tabs open over plain HTTP a 7th page did not load within 8 s, and in one 390 px run with 7 tabs a paused upload never went on (with 5 tabs all arrived). Likely cause: each tab holds one connection for live events and browsers allow 6 per host over HTTP/1.1. Older versions should have it too (not checked).
