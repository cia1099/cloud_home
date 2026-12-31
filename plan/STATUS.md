# STATUS — maintained by the manager

_Last updated: 2026-12-31T02:55:34Z (UTC)._

## Overall
2026-12-31 (session 69): owner issues #161-#169 processed: v0.6.0 stable approved (A-030), no v0.5.1 (A-031), R-120/R-121/R-127/R-128 added, LINE + Telegram checks all worked. **v0.6.0 tagged LOCALLY on 9c3cd2b (not pushed; owner: `git push origin main`, then `git push origin v0.6.0`)**; cargo 583, clippy 0, ui 715, update 100, install 460, drive 126 on that commit; browser suite not re-run (873 on rc.2, same product code). Report 2026-12-31-1130-v060-stable. Release v0.5.0 fine; wiki current.
2026-12-30 (session 68): resumed after the usage limit; no open owner issues. Merged R-125-round6 and R-123-dialog-esc; designer pass; R-123..R-126 to review. **v0.6.0-rc.2 tagged LOCALLY on 133abcd (not pushed; owner: `git push origin main`, then `git push origin v0.6.0-rc.2`; rc.1 stays local, skipped)**; product code = 08c8d2a. cargo 583, clippy 0, ui 715, e2e_ui 873, update 100, install 460, drive 126, relay 28. A-030 rewritten. Wiki published dd7e793. main = agent/manager. Report 2026-12-30-0200-v060-rc2.
2026-12-29 (session 67): resumed after the usage limit; no open owner issues; release v0.5.0 fine; wiki has 4 pending pages (unreleased behaviour, publish with rc.2). Recovered and merged the tester's finished branch (812bcc7: full browser suite 844 pass, 2 fail = one product bug, the country list on a phone). Emptied target/ (62 GB) and rebuilt.
2026-12-29 (session 66): resumed after the usage limit; no open owner issues; release v0.5.0 fine; wiki waits for rc.2. Recovered and merged: layout round 3 and the R-123/R-124 browser tests (ui 698 pass). Stopped 8 leftover review servers. Running: designer second look, tester, B-017.
2026-12-29 (session 65): resumed after the usage limit; no open owner issues; release v0.5.0 run fine; wiki has 4 pending pages (unreleased behaviour, publish with rc.2). B-016 (Trash data loss, also in v0.5.0) fixed and merged, A-031 asks wait or v0.5.1; interim report 2026-12-29-0545. Three frontend engineers on layout round two.
2026-12-29 (session 64): resumed after the usage limit; no open owner issues; release v0.5.0 fine; wiki has one pending page (API-overview, publish with R-123). R-124 strip and the R-125 menu fix merged; designer rejected five areas (25 blocks, 38 polish); two engineers fix, designer reviews the rest.
2026-12-28 (session 63): no open owner issues; release v0.5.0 fine; wiki current. Owner tested v0.6.0-rc.1 on a dev build, found bugs: **do not push rc.1**; R-123 reopened, R-124 added, three workers running, A-030 rewritten to wait for rc.2.
2026-12-28 (session 62): no open owner issues; release v0.5.0 fine; wiki was current. Owner task **R-123 built, verified, in review**: backend (1ae1590, 8f05399), web app (b738fc2, df9ae84), design (699e973), tests and media (eb5e8c5, e90b295, 2ac6205). My own probe: 138 requests outside the folder all 404; tester found no way out; upgrade stops downloads-off shares. **v0.6.0-rc.1 tagged LOCALLY on f75d77b (not pushed; superseded in session 63: will NOT be pushed)**, cut on the Breaking entry. All suites ran on that commit: cargo 566, clippy 0, ui 639, e2e_ui 431, update 100, install 460, drive 126. Wiki published 3e2a7f0. A-030 (stable v0.6.0) added. Report 2026-12-28-1130-shared-folders. Known limits: simultaneous Download All race when nearly full; >4 GiB ZIPs not readable by `ditto`; empty subfolders not in the ZIP; a stalled visitor's connection still counts as an active transfer for auto-update (older behaviour, also for single files). Not tested: real iPhone/Safari.
**RELEASE: stable v0.5.0 is out: the owner pushed the tag, release run 51816594297 succeeded (2026-12-25T16:44Z; asset list not checked, `gh release view` refused).** v0.5.0-rc.1 skipped by the owner (A-027 denied); its failed run 51091149756 will not be re-run.
2026-12-25 (session 61, local date 2026-12-26): no open owner issues; wiki already up to date. Owner task: **WeChat research and plan published** (report 2026-12-25-1840-wechat-plan; notes with source URLs in plan/proposals/wechat.md). Recommendation: one-week trial of Tencent's personal bot (iLink) with a throwaway script, then decide. A-029 and Q-R122-manager-1..4 filed; R-122 is a reserved proposed number, NOT in SPEC.md. No WeChat code, config key, Setup or wiki page. WebSearch was not permitted; nothing tested on a real WeChat account. cargo 559, clippy 0, ui 604 + build ok, relay 28, manager-site 36. Report site phone overflow (every report page with a table) fixed and merged (5c8483c; 79 pages fit at 390 and 320 px, EN + zh). Last tag v0.5.0; 0 requirements changed → no rc.
2026-12-25 (session 60, later): R-068 quota CHG merged (88f3ec4 backend, 1ff06e5 UI/docs; cargo 559, clippy 0, ui 604, site 36), wiki published 026d01d, tester shots 12ba0ec + read-only live check on the owner's dev box (LINE ok, 9/200, reserve 5; Telegram temporary_failure, 0 admins; told the owner). A-028 added (hands-on checks). Report 2026-12-25-1730-line-reserve-built. main = agent/manager.
2026-12-25 (session 60): owner issues #152-#160 processed and closed: R-113, R-114 done; A-026 approved → v0.5.0 tagged (code = rc.1 + Setup guides; cargo 553, clippy 0, ui 594, self-test ok 0.5.0); A-027 denied; A-025 approved (live checks with the owner's keys via run_dev.sh only) → R-068 doing; Q-R068-designer-1/2 change the LINE reserve (2/member, 5..10 %) and the 80 % notice (to members); Q-4/Q-5 as built. New Q-R068-manager-1 (which checks the owner did). Stray local tag `origin` (f8dad74, not ours) reported to the owner. Backend + frontend quota work delegated in parallel. main = f5eb8aa.
2026-12-25 (session 59): no open owner issues; release run 51091149756 still failed (A-027); wiki already up to date. Owner task: **Google Drive + Google Photos migration proposal published** (report 2026-12-25-0050-google-migration-proposal). Cloud Home facts in plan/proposals/google-migration.md re-checked against agent/manager (no upload-code commits since 5510c84): 9 of 11 hold, 2 corrected (no-EXIF photos land on the upload day, not the export day; a drop onto Photos keeps subfolders). 6 owner questions filed as Q-R120-manager-1..3 and Q-R121-manager-1..3; R-120 (migration-safe folder upload) and R-121 (Google Photos Takeout import) are reserved proposed numbers, NOT in SPEC.md. cargo 553 (0 failed), clippy 0, manager-site 36. Last tag v0.5.0-rc.1; 0 requirements changed → no rc.
2026-12-25 (session 58): no open owner issues; release run 51091149756 still failed (A-027). **Owner news: LINE admin pairing works for real** (2026-12-24, source run on the owner's Mac; Telegram token still revoked, Telegram untested); recorded on A-025/R-068 (still to test: member link, approvals in both chats, reset link, unlink, quota card). The owner's four setup problems fixed on the LINE page (pairing body also on Telegram): pairing needs `{"app":…}` + `:8080`, DNS check at Google DNS + parent-DNS CNAME fix, workers.dev note, webhook-not-delivering troubleshooting (4c93758); tester read-through found 8 more (page overflow, stale status, plain-words DNS, order, details), fixed (e240a63). New guard `tests/setup_guides_http.rs` sends all 17 wiki API curls to the real binary (ca4b982). cargo 553 (one known api_http flake on first run), clippy 0, manager-site 36. Wiki published e6fed84. Report 2026-12-25-0035-line-setup-experience. Last tag v0.5.0-rc.1; 0 requirements changed → no rc.
2026-12-24 (session 57): no open owner issues; release run 51091149756 still failed (A-027). Owner request: LINE Setup page + wiki: database_id is not a secret (find it with `bunx wrangler d1 list` or dashboard D1), type only the secret name (6e4e4bd); tester read-through 6/6 pass, 2 wording nits + wrangler.toml comment fixed (5841d7b). manager-site 35/35. Wiki published a39cb80. Report 2026-12-24-2217-line-id-secret-hints. Last tag v0.5.0-rc.1; 11 commits since (docs/plan), 0 requirements changed → no rc. Waiting on A-027, A-025, A-026, A-024, A-014.
2026-12-23 (session 56): owner issue #151 (A-023 deny) recorded and closed. Owner request: LINE Setup page + wiki Cloudflare part rewritten step by step (8 steps: account/active zone, D1, secrets, deploy, find Worker at account level / Compute (Workers), Custom Domain way A dashboard / way B wrangler routes, webhook, check; 2 troubleshooting entries), tester read-through passed, 3 findings fixed (site inline `**bold**` now renders on all Setup pages). manager-site 35/35. Report 2026-12-23-1608-line-cloudflare deployed (live 200). Wiki published 57791ee. Last tag v0.5.0-rc.1 (2026-12-22); since then 7 commits (docs/plan only), 0 requirements changed status → no new rc. Nothing else actionable without the owner (A-024, A-025, A-026, A-027, A-014).
2026-12-22 (session 55, end): **R-068 multi-app rework done with two fake providers** (backend cbb18c0+005f65a, UI fe59983+62bb2d9, Setup/wiki 2d6ac4d+fe59983, design 71af06b+ab3e49a, tests f1f8bc1..867d031); R-068 → blocked on A-025 (asked again). **v0.5.0-rc.1 tagged LOCALLY on 5417c3b (not pushed; owner: `git push origin main`, then `git push origin v0.5.0-rc.1`)**: 109 commits since v0.4.0; rule met by the Breaking chat-key entry. A-026 (stable v0.5.0) added; A-023 superseded. Tests on the tag: cargo 550, clippy 0, ui 594/65, e2e_ui 386/386, e2e_update 100, e2e_install 460, e2e_drive_setup 126. Wiki published 546770b. main = agent/manager = 5417c3b+.
2026-12-22 (session 55): owner correction of A-018 (commit 9fc1b10): R-068 goes to the multi-app model. No open owner issues; release v0.4.0 run 50915018494 success; wiki already up to date. Q-R068-designer-3 withdrawn, A-025 on hold until the rework passes with two fake providers. Delegated in parallel: backend core rework, designer (Settings and Administration with several apps), frontend Setup pages + wiki. main = c49afe6 (behind agent/manager; fast-forward after verified merges).
2026-12-22 (session 54): owner issues #149 (R-117 done) and #150 (A-018 approved → R-068 todo/doing, rewritten). v0.4.0 pushed by the owner, release run 50915018494 success (asset list not checked: gh release view refused). R-119 built, merged, to review (cargo 487→503 with LINE slice 1, ui 535, e2e_ui 266 + r119 24). R-068: design done (eed5b1c), slice 1 box-side provider merged (e28e1a5); relay Worker and Connect LINE UI running. New A-024 (Cargo.lock untracked; releases resolve crates on the day). Wiki published 951cec7. main = c49afe6.
2026-12-21 (session 53): processed owner issues #129-#146 (11 accepted → done; R-025a dropped; A-019 approved; R-114 reopened; R-117 Open confirmation). **Stable v0.4.0 tagged LOCALLY on e20d528 (rc.4 code + version bump; not pushed: owner runs `git push origin main`, then `git push origin v0.4.0`).** R-114 real cause fixed (Google loader waits for its `callback`) and R-117 confirmation merged, both review (ui 523). Wiki/Setup facts reviewed by tester (16 findings), fixed (cc8af25), GitHub wiki published ("GitHub wiki published (e065e25, from cc8af25)"). Shared source for Setup pages + generated wiki kept. Next rc (v0.4.1-rc.1 with R-114/R-117) does not meet the 5-requirement rule; ask the owner (A-023).
2026-12-20 (session 52, resumed after the usage limit): recovered the tester's uncommitted R-117/R-118/R-111 browser tests (27/27, committed 0e9fd92); all suites pass on the merged tree; R-111/R-113/R-117/R-118 to review; R-118 phone address-card fix merged (e665006). **Release: v0.4.0-rc.4 tagged LOCALLY on e927e3e (not pushed; owner pushes main, then the tag)**; 37 commits, 4 requirements since rc.3. A-019 now points at rc.4. main = agent/manager. New owner question Q-R025-manager-1 (R-025a). Nothing else actionable without the owner.
2026-12-20 (session 51): the owner pushed v0.4.0-rc.3; release run 50567698078 succeeded and the release lists all three packages (R-116 check). Owner answered 8 questions (#121-#128): R-117 and R-118 added, R-111 and R-113 changed. Three workers running (see Active tasks).
2026-12-20 (session 50, resumed after the usage limit): the six owner improvements from the rc.2 test are built, merged and in review (R-110..R-115, plus R-116). Release: v0.4.0-rc.3 tagged LOCALLY on 78eda13 (not pushed; owner pushes main, then the tag); 51 commits and 8 requirements since rc.2. Stable v0.4.0 waits for A-019 (updated to rc.3). main = agent/manager = 78eda13+.
SPEC 2026-12-20: 82 requirements, 62 done, 12 review, 3 todo (standing process rows R-025, R-025a, R-050), 3 blocked, 2 doing (R-040 rule, R-072 brand). Tests on the tag: cargo 464 (357+85+15+7), clippy clean, ui 468/57 files, build ok, e2e_ui 222/222, e2e_update 100/100, e2e_install 416/416, e2e_drive_setup 126/126.
Open for the owner: Q-R110/R111/R113-manager-1, Q-R111-designer-1/2, Q-R112-designer-1/2/3; A-014, A-018, A-019. Report 2026-12-19-2135-owner-improvements published.
Known flake (tester, once): journey tests saw the New button disabled (`!online`) in 3 of 6 runs of one full suite; not seen in 4 later runs.

## By area
| Area | Done | Next |
|---|---|---|
| Backend | API, auth/approval, chat admin and member links, devices/sessions, Photos (albums, places, map data), ffmpeg/transcoding, Firebase sign-in, OTA updater and release pipeline, R-106 | none open; R-093 in review |
| Frontend | web app (drive, Photos and map split view, player, previews, settings, devices), report site with Setup and Questions pages | zh titles R-096..R-106 |
| Design | design system, Photos/map/selection/security specs, brand rounds | brand icon decision (A-014); owner questions in plan/questions |
| Tests | cargo 335 + 83 + 12 + 7 (437), UI 426, browser e2e suites | click-through of Trash/Shared selection; real Google/AMap keys; real phone |
| Report site | published and current | next report after the next milestone |

## Active tasks
- DEPLOY PENDING: report 2026-12-31-1130-v060-stable is built and committed, NOT live: `scripts/deploy_report.sh` failed on 2026-12-31, ssh to the report server timed out (the old site is still up) · next: run the script again, then check the live page
- Merged and verified 2026-12-31 (71b147c): R-120/R-121/R-128 backend, R-126 `memory/`, R-127 Settings; design 111e515. cargo 593, clippy 0, ui 727, site 36, browser r127 + r125_layout 92/92
- Merged 516443c R-127 polish (ui 734, browser r127/r125_layout/r125_menus/r093 307/307); ec013d9 R-129 server part + stricter `/me/reauth` (cargo 604, clippy 0)
- R-127: designer pass on the second look (e50871c), left: SE-8..10
- R-129 dialog + SE-8..10 · frontend-engineer · state: NOT started (new worktrees fail until the Xcode license is accepted) · next: give it to the R-120 engineer in its existing worktree when R-120 is merged
- TOOLS: Xcode was updated on the owner's Mac 2026-12-31 and its license is not accepted (only the owner may: `sudo xcodebuild -license`). Until then prefix commands with `export DEVELOPER_DIR=/Library/Developer/CommandLineTools;`; do not change xcode-select
- Merged 0d9efde: R-121 camera date within 24 h, R-120 507 on a full drive (cargo 597, clippy 0)
- R-128 first page, then R-120 folder upload · frontend-engineer · branch agent/R-120-folder-upload · worktree (Agent isolation) · state: delegated · next: verify, merge, layout review
- Wiki: 4 changed pages describe unreleased behaviour (API-overview, Configuration, Setup-ffmpeg, Video-and-audio-formats): publish with the next version, after v0.6.0 is out
- Queue: R-121 UI (after R-120 is merged), Setup/wiki how-tos + LINE page "tested" text, tester (incl. R-068 real look)
- Note for A-024: a fresh checkout resolves rustls 0.23.49 and shows 3 deprecation warnings that the main checkout (0.23.46) does not
- Session 55 results: see Overall. Known gaps: a late tap on an old LINE button is answered with a push (relay has no reply token); an old .env with CHAT_BOT_TOKEN starts with chat off silently (documented). Stray dir .claude/worktrees/agent-a03d24f2b185bab57 (not a registered worktree, only ui/) left alone.
- Session 54 results: cargo 530 (416+89+18+7), clippy 0, ui 577/64, relay 28/28, e2e_ui 332/332 (tester cd79adc). R-119 review; R-068 blocked on A-025. Pre-existing UI nit (not a requirement): dark-mode sidebar Drive segment icon dim on grey.

- Session 53 results: cargo 476 on v0.4.0 (one known flake on the first loaded run), clippy clean, ui 523/61, e2e_ui 266/266 (after the tester fixed the Google stub to call its URL callback, 4a0ca93/0d3e7fe/c8e3f16). e2e_update/install/drive_setup not re-run (no backend or packaging change since rc.4).

- Session 52 results: cargo 476 (362+89+18+7; two different timing flakes seen once each under full parallel load: handlers::security_tests::google_sign_in_that_joins_an_existing_account_also_gets_the_not_me_notice and api_http batch_delete_is_atomic_isolated_and_undoable; both pass alone and on reruns), clippy clean, ui 521/61, e2e_ui 263/263, e2e_install 460/460, e2e_drive_setup 126/126, e2e_update 100/100.
- Not run anywhere: e2e_install avahi branches (this Mac has apt-get/avahi stubs in PATH → SKIP); needs a Linux box without them.
- Known: manager-site questions parser only accepts numeric R ids (R025a → filed as Q-R025-manager-1 with "(R-025a)" in the title). APPROVALS "Update" bullets are not rendered on the site; put changes in What.

## Waiting on the owner
See SPEC.md section 6 and the site's approvals queue.

## Owner decisions (2026-11-25, answers to design/app-spec.md section 12)
1. File extensions: **show** them (do not hide by default).
2. Appearance: **keep** the Automatic / Light / Dark control in Settings; the default is Automatic (follow the system).
3. "Shared with me" view: **yes**, add it (the mockup only has "shared by you").
4. Public share page: **yes**, add a language switch.
5. Phone numbers: **yes**, add a country picker.
Record these in SPEC.md and design/app-spec.md, and carry them into R-002 follow-up and R-003.

## Owner requests (2026-11-26) — do these on the next run
The owner's answers to the open questions in SPEC.md section 6 (already recorded there):
1. **Google/Apple sign-in (R-023): interface first.** The owner has developer accounts but no time to fetch credentials now. Build the interface only (see the R-023 row); real credentials come later.
2. **Telegram bot token (R-063): interface first.** Keep building and testing with the fake provider; the live check waits for the token.
3. **Single admin vs several: the owner does not understand it yet and wants an explanation on the report site before deciding.** Do this: (a) write a plain-language explanation page or section on the report site (English + 简体中文, in the `/decisions/` area, linked from the pending decision), covering what changes day to day for each option — who gets the Approve/Reject message, what happens when two admins tap at once (first tap wins, the other sees "already decided by …"), what happens if the one admin loses the phone (re-pairing needs the private `/admin` endpoint and the admin password from the home network), whether admins have equal power (yes, all equal), how pairing works, and a recommendation with the reasoning; use a small diagram or example conversation; (b) add an approval request in `plan/APPROVALS.md` offering the options so the owner can answer with a button; (c) until answered, keep the default (whoever pairs). Source facts: `spec/admin_chat.md` sections 2, 4 (Pairing) and 9.
4. **Brand (R-072): the designer designs a new brand for Cloud Home.** Show 2–3 directions on the report site `/decisions/` with an approval request, then apply the chosen one.
5. **R-073: once the interfaces of R-023 and R-063 are complete, tell the owner how to get the tokens and authorizations from the third parties, and help implement the real wiring.** Publish step-by-step guides on the report site (Telegram BotFather token; Google OAuth client; Apple Sign in with Apple), with the exact config keys, file path and a way to check it works; the guides are public, so no secrets, and the owner must never paste a secret into chat, an issue or the repo (credentials go in `~/.config/cloud_home/`). Add an approval request "Credentials ready?" in `plan/APPROVALS.md`. After the owner confirms, wire the real providers and run the live checks. Details: SPEC.md R-073.
Only the items above plus R-072 and R-073 are new; continue the rest of the plan as before. Deploy the report site after the explanation and brand directions are built.

## Notes for the team (2026-11-26)
The report site works now (https://report.cia1099.cloudns.ch/). If a live check fails, check DNS first: compare `dig +short @8.8.8.8`, `@9.9.9.9` and `@1.1.1.1` for `report.cia1099.cloudns.ch`, and tell the owner which ones fail. Do not change DNS and do not keep retrying the deploy.

## Owner answers on GitHub (2026-11-27)
Read the open issues (#1–#4) and handle them. How to read them:
- **#1, #2 `[DEL R-001]` / `[DEL R-002]`**: the reason says "Well done. I had reviewed it". This means *reviewed and accepted*: mark R-001 and R-002 done. Do **not** delete the report site or the design, and do not remove their code.
- **#3 A-002 approve**: several equal admins. Also: a rejected member may register again, with no limit on the number of tries; drop the cooldown after a rejection (keep the other abuse limits unless they conflict, and ask if they do).
- **#4 A-001 deny**: do not use directions A, B or C. Base the new brand on the report site's cloud icon (header logo and favicon in `manager-site/`) and make it feel more like Apple design, elegant. The issue body has the owner's reference images.
Close each issue after you have acted on it.
- **Owner asked (2026-11-30): R-079, log language.** `LOG_LANGUAGE=en|zh-CN`, default English; event names and fields stay English; no zh-TW. Do not touch the API error texts (the UI translates by error `code`, so they are not shown to users). **Small UI fix for the frontend engineer, next to R-079:** these backend error codes have no `error.<CODE>` translation in `ui/src/i18n/messages/` (en, zh-Hans, zh-Hant), so the UI shows the generic unknown-error text for them: `INVALID_BODY`, `INVALID_JSON`, `UNSUPPORTED_MEDIA_TYPE`, `UPDATE_TRANSFERS_ACTIVE` (check whether `UPDATE_X` is a real code or only a placeholder in the source). Add the three translations for each real code, with a test that every code the backend can send has a translation. **R-080 (log retention) is postponed by the owner: do not start it.**
- **Owner asked (2026-11-28): R-078, photo collections and categories.** Builds on R-077 (Photos mode). Owner decisions: Photos shows all folders by default with a per-folder hide switch; uploads from Photos go to a root `Photos` folder. Design R-077 and R-078 together, build R-077 first, then R-078. No AI in this requirement. Offline place names need a dataset with a permissive license; credit it.
- **Owner asked (2026-11-28): R-077, Photos mode.** A second mode next to Drive that shows only the account's image files as a photo gallery (details in the R-077 row). Server thumbnails already exist (`src/services/thumbnail_service.rs`, jpeg/png/gif/webp only); there is no cross-folder image listing and no EXIF date yet. Independent of R-076: design first, then backend and frontend in parallel, tester last. HEIC/AVIF decoding needs an approval request first.
- **Owner asked (2026-11-28): R-076, Google Drive-like media playback.** Basic playback already exists (R-009: native `<video>`/`<audio>` over Range). Build the rest as described in the R-076 row. For part (d) (transcoding with `ffmpeg`) write an approval request first and ship everything else without it. It is independent of other open work: run it in parallel (designer and frontend first, backend for posters/tags/subtitles, tester last).
- **Owner asked (2026-11-28): R-075, a product-style README.** The GitHub page should look like an official product page for future customers, link the live report site, and keep all install and setup text in wiki pages under `wiki/`. See the R-075 row in SPEC.md. The owner also wants outside contributors to feel welcome: a Join-us part in the READMEs plus CONTRIBUTING, CODE_OF_CONDUCT, SECURITY and issue/PR templates (details in the same row); do not break the report site's pre-filled issue buttons. Wiki: the owner cloned the wiki repo as `cloud_home.wiki/` (git-ignored); keep the page sources in `wiki/` and copy them there with `scripts/sync_wiki.sh`; never run git inside it, never push. Issue policy (owner, 2026-11-28): only the owner's issues become requirements; you may reply to other people's issues with a `**[manager]**` comment but never close them; only the owner does. See "Issues from other people" in your agent file. The old README has a JWT test token in its "Test" section: it expired on 2026-09-15 but it is in public history; the rewrite must drop it. Start it once the cloud-icon choice (A-004) is known or use the recommended icon; it is independent of the other open work, so run it in parallel with the next task.
- **Owner asked (2026-11-27): work in parallel.** The roles are independent, so start up to 3 workers at once in total (never more than ONE tester at a time, and the tester starts only after the workers whose work it tests have finished and are merged) on independent requirements (disjoint files, no dependency), each in its own worktree, and merge them one by one after verifying. Do not wait for one worker to finish before delegating the next independent task. See the new text in your agent file.
- **FIRST THING THIS SESSION (owner, 2026-11-27): publish A-004 and deploy now.** The owner cannot see the new icon designs. Do not wait for anything else and do not hold back for lack of a browser: variants C and D in `design/brand/` were already rendered and checked by the owner's session (C recommended, see the Log). Create approval request A-004 in `plan/APPROVALS.md` (Approve/Deny only; the owner writes the chosen variant in the issue note), replace `/decisions/brand/` with C and D, rebuild the report site, run `scripts/deploy_report.sh`, and check the live URL. Only after it is live go on with the backlog.
- **Owner asked (2026-11-27): deploy a report before the 5-hour limit hits.** The owner wants to see what you did this round. Deploy a report after each verified task (at least every second task or once an hour), not only at the end; a short report is fine. Details: the new paragraph "Never save the report for the end" in your agent file.
- **Owner changed their mind (2026-11-27): no option buttons.** Remove the *Choose A / Choose B* buttons that were added with R-074 (`manager-site/src/shared/issue.ts`, the Decisions renderer, i18n strings, tests, the `plan/APPROVALS.md` format text, the docs and the manager's agent file): a decision card has only **Approve** and **Deny**. When a request lists options (A-003: cloud icon A or B), the owner names the option in the issue's note when approving, and the Deny note says what to change. Reword A-003 so that Approve means "I choose the variant named in my note". Keep the Accept button (R-074). Leave nothing behind (CLAUDE.md idle-code rule), then deploy.
- **Owner asked (2026-11-27): do not stop early.** After these two, keep going through the backlog by priority (R-064, R-066, R-070, R-003, R-071, then R-073 when its interfaces are ready) without waiting for answers. Owner questions go to `plan/APPROVALS.md` and you continue.
- **R-074 (new, owner asked for it): Accept button.** Until it ships, treat a `[CHG R-nnn]` or `[DEL R-nnn]` issue whose text says accepted / reviewed / well done as *accepted*: mark that requirement `done` (never delete work) and close the issue. Also: the owner reported seeing no update on the report site. Render and check the two new cloud icon variants, publish them on `/decisions/` with a fresh approval request, verify and merge R-060 (cargo is on PATH when the owner starts you from their terminal), then build and deploy the site and write the report.

## Log
- Earlier active-task notes (sessions 1-48) were moved to plan/status-history.md on 2026-12-20.
- 2026-11-28 — owner's session fast-forwarded `main` to `agent/manager` (it was 172 commits behind origin/main) so the owner can push; from now on you advance `main` yourself after each verified merge and at the end of a session (see "Keeping `main` current" in your agent file). Pushing and tagging stay with the owner. A-006 (stable v0.3.1) is still waiting for the owner's answer.
- 2026-11-27 — owner decisions: (1) workers may run any Bash except the deny list (`Bash(*)` is now in the allow list; the deny list is unchanged), so shell denials should stop; (2) R-031: DO the patched-copy build for the happy-path update test (extra full compile is fine). Restart point: R-021 runtime check against a throwaway signed mirror (incl. tampered artifact), R-031 `scripts/e2e_update.sh`, then R-030, the R-003 live check, R-026 and the UI tasks. Deploy a report after each verified task.
- 2026-11-27 — owner's session rendered R-072 variants C and D with `qlmanage -t -s 400 -o <dir> <svg>` (now allowed, with `sips`): both render. C (house inside a cloud outline, SF Symbols style) reads clearly; D's roof stroke looks detached from the cloud and the door slot is odd; in all variants the tile outline is slightly uneven rather than a clean squircle. They are fine to publish on `/decisions/brand/` as A-004; recommend C. Check 16 px for the favicons yourself. Do not wait for more rendering; continue with the backlog.
- 2026-11-27 — owner's session: deleted tests/chat_fake.rs (cargo test 143+12+7 pass, clippy no warnings); CLAUDE.md and the agent files now say bun (not npm) for the web app; the owner answered A-003 in GitHub issue #5 — process it.
- 2026-11-27 — R-060 (no rejection cooldown) merged into agent/manager by the owner's session: 131 tests pass, clippy only the known `wait_idle` warning (R-070); live curl check of re-registration still outstanding. Earlier note that R-060 was unmerged is obsolete.
- 2026-11-19 — team and SPEC.md created.
- 2026-11-25 — R-020 merged; R-002 follow-up (owner decisions) delivered; R-071 added. R-002 web-app design delivered (abccdae); R-020 verified but unmerged; owner answered the 5 design questions (see Owner decisions).
- 2026-11-25 — R-060/R-061 approval flow merged into agent/manager (84 tests, no new clippy warnings); live curl check outstanding.
- 2026-11-24 — report site design committed; report site first edition built (8 pages, English + 简体中文, light/dark, phone width), first report written from the repo, published.

## Site data (read by manager-site, keep it valid JSON)
The report site renders the Overview from this block. Every field is optional; whatever is missing is shown as an honest
"no data" state. Format: `manager-site/README.md`.

```json site-status
{
  "updated": "2026-12-31T02:55:34Z",
  "chip": {
    "tone": "ok",
    "text": {
      "en": "v0.6.0 ready for you to push",
      "zh": "v0.6.0 等你推送"
    }
  },
  "headline": {
    "en": "Stable v0.6.0 is tagged on this Mac, as you approved. Publish it with `git push origin main`, then `git push origin v0.6.0`. It fixes the Trash fault of v0.5.0. Work on the Google Drive and Google Photos move has started.",
    "zh": "按你的批准，稳定版 v0.6.0 已在本机打标签。先运行 `git push origin main`，再运行 `git push origin v0.6.0` 即可发布。它修复了 v0.5.0 的回收站问题。Google 云端硬盘和 Google 相册的迁移工作已开始。"
  },
  "lede": {
    "en": "Last tag: v0.6.0 (2026-12-31, local only, not pushed), no product change since. Last release: v0.5.0. Counted from SPEC.md: 93 requirements, 76 done, 5 in review (R-119, R-123, R-124, R-125, R-126), 7 doing (R-120, R-121, R-127, R-128, R-068, R-040, R-072), 2 todo (process rows R-025, R-050), 2 blocked (R-022, R-080), 1 dropped. Open for you: push v0.6.0; A-029 and Q-R122-manager-1..4 (WeChat), Q-R120-manager-1 and Q-R121-manager-2..3 (size and videos of your Google data), A-024, A-014.",
    "zh": "最新标签：v0.6.0（2026-12-31，仅本地，未推送），此后产品没有改动。最新发布：v0.5.0。按 SPEC.md 统计：93 项需求，76 项完成，5 项待验收（R-119、R-123、R-124、R-125、R-126），7 项进行中（R-120、R-121、R-127、R-128、R-068、R-040、R-072），2 项待办（流程行 R-025、R-050），2 项阻塞（R-022、R-080），1 项取消。等你处理：推送 v0.6.0；A-029 和 Q-R122-manager-1..4（微信）、Q-R120-manager-1 和 Q-R121-manager-2..3（Google 数据的大小和视频）、A-024、A-014。"
  },
  "built_before_plan": {
    "backend": 10
  },
  "roles": {
    "manager": {
      "working": true,
      "task": {
        "en": "v0.6.0 tagged; running the next four requirements",
        "zh": "v0.6.0 已打标签；推进接下来的四项需求"
      },
      "at": "2026-12-31T02:55:34Z"
    },
    "backend": {
      "working": true,
      "task": {
        "en": "Upload dates, photo dates and places, first-account flag (R-120, R-121, R-128)",
        "zh": "上传日期、照片日期和地点、首个账户标志（R-120、R-121、R-128）"
      },
      "at": "2026-12-31T02:55:34Z"
    },
    "frontend": {
      "working": true,
      "task": {
        "en": "Settings in the new order (R-127)",
        "zh": "设置的新顺序（R-127）"
      },
      "at": "2026-12-31T02:55:34Z"
    },
    "designer": {
      "working": true,
      "task": {
        "en": "Folder upload and Google Photos import (R-120, R-121)",
        "zh": "文件夹上传和 Google 相册导入（R-120、R-121）"
      },
      "at": "2026-12-31T02:55:34Z"
    },
    "tester": {
      "working": false,
      "task": {
        "en": "Waits for the next merge",
        "zh": "等待下一次合并"
      },
      "at": "2026-12-31T02:55:34Z"
    }
  },
  "checks": [
    {
      "name": {
        "en": "Release",
        "zh": "发布"
      },
      "state": "ok",
      "detail": {
        "en": "v0.6.0 is tagged locally, not pushed; v0.5.0 is the latest release",
        "zh": "v0.6.0 已在本地打标签，未推送；最新发布为 v0.5.0"
      }
    },
    {
      "name": {
        "en": "Backend tests",
        "zh": "后端测试"
      },
      "state": "ok",
      "detail": {
        "en": "583 passed, 0 failed, 2026-12-31",
        "zh": "583 项通过，0 失败，2026-12-31"
      }
    },
    {
      "name": {
        "en": "Web app tests",
        "zh": "网页应用测试"
      },
      "state": "ok",
      "detail": {
        "en": "715 passed, 0 failed, 2026-12-31",
        "zh": "715 项通过，0 失败，2026-12-31"
      }
    },
    {
      "name": {
        "en": "OTA, install, drive e2e",
        "zh": "更新、安装、硬盘 e2e"
      },
      "state": "ok",
      "detail": {
        "en": "e2e_update 100/100, e2e_install 460/460, e2e_drive_setup 126/126, 2026-12-31",
        "zh": "e2e_update 100/100、e2e_install 460/460、e2e_drive_setup 126/126，2026-12-31"
      }
    },
    {
      "name": {
        "en": "Browser e2e",
        "zh": "浏览器 e2e"
      },
      "state": "ok",
      "detail": {
        "en": "873 passed, 0 failed, on rc.2 (same product code), 2026-12-30",
        "zh": "873 项通过，0 失败，基于 rc.2（产品代码相同），2026-12-30"
      }
    },
    {
      "name": {
        "en": "GitHub wiki",
        "zh": "GitHub wiki"
      },
      "state": "ok",
      "detail": {
        "en": "Published 2026-12-30 (dd7e793)",
        "zh": "2026-12-30 已发布（dd7e793）"
      }
    }
  ]
}
```
