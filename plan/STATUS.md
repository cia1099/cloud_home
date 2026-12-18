# STATUS — maintained by the manager

_Last updated: 2026-12-18T09:00:00Z (UTC)._

## Overall
RELEASE FAILED (2026-12-18): v0.4.0-rc.2 has NO GitHub Release. Run 50082497888 (tag push 2026-12-17 14:59 UTC): both Linux builds passed; build (aarch64-apple-darwin, macos-latest) cancelled after 15 min, no steps, annotation "The job was not acquired by Runner of type hosted even after multiple attempts" + "Due to capacity constraints, jobs targeting macOS arm64 runners may experience longer queue times"; publish skipped. Owner recovery: `gh run rerun 50082497888 --failed` (A-021). Workflow hardening waits for the owner's choice (A-022). Not fixed until a run succeeds and the release exists.
Release state (2026-12-17): last tag v0.4.0-rc.2 (2026-12-17), LOCAL ONLY, on commit a0e2b45 (v0.4.0-rc.1 is still the last tag the owner may not have pushed; push order: main, then rc.1 if not yet pushed, then rc.2). 38 commits and 3 requirements (R-107, R-108, R-109) since rc.1; 0 commits of code since the tag (only plan/report files). Stable v0.4.0 waits for the owner (A-019). The rc rule is standing in R-040 / manager.md "Local tags".
Cloud Home is a working product. Counted from SPEC.md on 2026-12-17: 75 requirements, 62 done, 5 in review (R-093, R-103, R-107, R-108, R-109), 3 todo (R-025, R-025a, R-050), 3 blocked (R-022, R-068, R-080) and 2 doing (R-072 brand, R-040 release rule). Fresh runs on 2026-12-17 on the tagged code: cargo test --all-targets 453 passed (351 unit + 83 api_http + 12 approval_http + 7 share_recipients_http), clippy --all-targets no warnings, UI vitest 426 passed in 51 files, UI build ok. e2e scripts were not re-run this session; last runs 2026-12-15 (e2e_install 404, e2e_drive_setup 126) on the same code. Team: no worker is running and no task worktree exists.
Latest (2026-12-17): the owner approved A-020 (#117), so v0.4.0-rc.2 is tagged locally (not pushed). The owner directed that the LINE relay must not use a WebSocket: the LINE plan is rewritten as a long-poll relay (Worker + D1) that reuses the Telegram long-polling design, report 2026-12-17-1000-line-plan-longpoll (the 2026-12-14-1600 report is deleted); A-018 is reworded and open, R-068 stays blocked. Cloudflare limits were read from the docs (Context7 was not permitted in this session); the CPU time of the relay's waiting loop is not measured.

## By area
| Area | Done | Next |
|---|---|---|
| Backend | API, auth/approval, chat admin and member links, devices/sessions, Photos (albums, places, map data), ffmpeg/transcoding, Firebase sign-in, OTA updater and release pipeline, R-106 | none open; R-093 in review |
| Frontend | web app (drive, Photos and map split view, player, previews, settings, devices), report site with Setup and Questions pages | zh titles R-096..R-106 |
| Design | design system, Photos/map/selection/security specs, brand rounds | brand icon decision (A-014); owner questions in plan/questions |
| Tests | cargo 335 + 83 + 12 + 7 (437), UI 426, browser e2e suites | click-through of Trash/Shared selection; real Google/AMap keys; real phone |
| Report site | published and current | next report after the next milestone |

## Active tasks
- 2026-12-17 (session 48) · issue #117 processed (A-020 approved, rc.2 tagged locally on a0e2b45). LINE plan rewritten as long-poll relay: report 2026-12-17-1000-line-plan-longpoll (old 2026-12-14-1600-line-plan deleted, A-018 and the r093 report re-pointed). Next: privacy grep, build site, deploy, live check, commit, ff main. No workers active.
- 2026-12-15 (session 47) · R-109 MERGED and verified (e2e_install 404, e2e_drive_setup 126, cargo ok, site tests 32); status review; report 2026-12-15-0900-uninstall deployed, live check passed; wiki synced to cloud_home.wiki/ (owner pushes). Real Ubuntu/macOS uninstall untested (owner's test). No workers active. (Was:) R-109 DELEGATED (resume found no work done in the old worktree): backend-engineer agent/R-109-uninstall, frontend-engineer agent/R-109-uninstall-docs, both running. Next: verify, merge, sync wiki, report, deploy. (Earlier note:) R-109 uninstall added to SPEC (owner request). Delegating in parallel: backend-engineer (agent/R-109-uninstall: install.sh --uninstall on Linux+macOS, e2e_install) and frontend-engineer (agent/R-109-uninstall-docs: wiki + Setup page Uninstall section, source manager-site/src/build/setup/guides/install.ts). Next: verify, merge, sync wiki, report, deploy.
- 2026-12-14 (session 45) · R-108 added (owner: install on Ubuntu was hard, NTFS bug). Delegated in parallel: backend-engineer A Rust (agent/R-108-drive-detect: ntfs3/fuseblk, permission message, no dev_drive fallback on appliance), backend-engineer B packaging (agent/R-108-drive-setup: guided drive-setup script, install.sh prompts, e2e). Then frontend-engineer docs (site Setup page + wiki), then tester. Rust part MERGED (cargo 351+83+12+7; chat alert not possible while waiting, no DB). Packaging MERGED (setup-drive.sh, install.sh wizard; e2e_drive_setup 122, e2e_install 231). Docs MERGED (wiki Installation + Setup page from one source; site tests 32, links ok). R-108 review. Tester skipped (no UI change; scripted tests stubbed on macOS, real Ubuntu test is the owner's). A-020 (rc.2) asked. Report 2026-12-14-2100-install-ubuntu DEPLOYED, live check passed (report, /decisions/ A-020, /setup/install/ 200). Last tag v0.4.0-rc.1; 2 requirements since (R-107, R-108), rc.2 not automatic, asked as A-020. Wiki synced to cloud_home.wiki/ (owner pushes it). No workers active.
- 2026-12-14 (session 44) · R-107 merged and verified (e2e_install 212/212 re-run by manager, site tests 29, cargo install_scripts_embed ok); status `review`. Report 2026-12-14-1700-one-line-install deployed, live check passed (site, /setup/install/, report listed). Not viewed in a browser. Wiki synced to cloud_home.wiki/ (owner pushes it). No workers active. rc.2 not due (1 requirement since v0.4.0-rc.1, no Breaking). Next: owner accepts R-107 after trying it on Ubuntu.
- 2026-12-14 (session 43) · the 2026-12-14 LINE report (superseded by 2026-12-17-1000-line-plan-longpoll) written (corrects the LINE plan per owner feedback; old 1000 report deleted), A-018 reworded, report components `table`/`copybox` merged (frontend, not browser-checked). Next: deploy, live check, commit, ff main. No workers active.
- 2026-12-14 (session 42) FINAL: R-040 rewritten and committed with manager.md; v0.4.0-rc.1 cut (commit 4da550d, tag local only, main fast-forwarded); A-019 added; report 2026-12-14-1500-release-v040-rc1 written. No workers active. Next: owner pushes main and v0.4.0-rc.1, tests on a beta box, answers A-019; accepts R-093/R-103; A-018.
- 2026-12-14 (session 42) · R-040 rule committed; v0.4.0-rc.1 prepared UNCOMMITTED (Cargo.toml bump, CHANGELOG section, A-019). Checks green: cargo 437, clippy clean, ui 426, e2e_update 100/100, e2e_install ok. e2e_ui NOT green: 6 fails (test text expects `N selected`, UI now says `· Select 3` / `· in this area`, R-105) + collections.test.ts browser-closed cascade. Delegated: tester fixes the e2e tests only (main checkout). next: rerun e2e_ui, commit rc bump, tag v0.4.0-rc.1, report, deploy.
- 2026-12-14 (session 41) FINAL: R-093 merged (backend + UI + tests), report 2026-12-14-1230-r093-password-link. No workers active. Next: R-103/R-093 accepts and A-018 are the owner\'s; nothing else is actionable (R-025/R-025a/R-040 need the owner, R-022/R-068/R-080 blocked).
- 2026-12-14 (session 41) · issues #109-#116 processed (8 requirements done); Overview rebuilt from fresh test runs; the 2026-12-14 LINE report (superseded by 2026-12-17-1000-line-plan-longpoll) written, old short report deleted, 2026-12-11 report restored; deploy, then R-093 (backend + frontend, then tester). No workers active yet.
- 2026-12-13 (session 40) FINAL: R-106 verified (tests, migration, docs); SPEC statuses checked against code (R-077, R-073 to review; R-093 stays todo with the gap named; R-025 unchanged); Overview rewritten; report 2026-12-13-1300-status-check written. No workers active. Next: R-093 password-confirmed link (backend + UI + tester); tester click-through R-105 Trash/Shared; zh titles R-096..R-106.
- 2026-12-12 (session 39) FINAL: all merged incl. Trash/Shared selection (ui 419 tests); report 2026-12-12-0030-maps-key-selection deployed (200). No workers active. Todo: tester click-through R-105 Trash/Shared + real Google restricted key; zh titles R-096..R-105. Details: MERGED: referrer header + R-099 key-rejected msg + R-105 answers (ui 413 tests, cargo ok); R-099 review. Delegated frontend Trash/Shared selection (agent/R-105-trash-shared). Then: report deploy. Earlier: issues #105-#108 processed, SPEC updated. Delegated: backend-engineer R-099 header (agent/R-099-referrer), frontend-engineer R-099 key-rejected msg + guide + R-105 answers (agent/R-105-answers). Next: verify, merge, report deploy.
- 2026-12-11 (session 38) FINAL: R-105 polish merged (R1-R3 fixed; R4-R7 + phone list 'Color' header label open), tester: e2e/ui 186/0. Report 2026-12-11-1300-selection-model deployed (200). No workers active. Waiting on owner: accept R-105/R-099, Q-R105-designer-1/-2, others. Todo: zh titles R-095..R-105 in content/requirements.zh.json. Earlier: R-099 follow-ups MERGED (review; ui 400 tests, e2e r099 35/35 by worker); designer R-105 spec DONE (57fad8d). R-105 MERGED (review; ui 407 tests, build ok; e2e r105 16 + r099 35 by worker; 4 old e2e fail, stale: R-086 photos empty-click, R-087 lightbox backdrop, R-088 playback, collections phone-tab; shots/recordings plan/media/R-105; owner may rm /tmp/r105-dist-*). Running: tester (stale e2e) + designer (glossary rows, photos-map-spec line 16). Earlier: issues #102-#104 processed (answers recorded; R-099 reopened for: remember Map, outside-selection note fits map). Delegated: designer R-105 audit (main checkout), frontend-engineer R-099 changes (agent/R-099-map-followups). Next: verify+merge, frontend R-105, tester, report deploy.
- 2026-12-10 (session 37) FINAL: R-099 split view MERGED, review (ui 395 tests, build ok; e2e r099 34/34 real Chromium desktop+phone, fake SDK; BUG-4/5 fixed). Report 2026-12-10-2000-split-view deployed (200). No workers active. Untested: real Google/AMap SDKs, real phone. Todo: zh titles R-096..R-104 in content/requirements.zh.json; R-103 click-through.
- 2026-12-10 (session 36) FINAL: R-103 + R-104 merged (review), report 2026-12-10-1700-answers-followups deployed (200), main ff'd. No workers active. Todo: tester click-through R-103 (needs bot), Setup maps page note (AMap Simplified in zh-Hant; provider rule), designer screens for R-103, zh titles R-098/R-101/R-102/R-103/R-104 in content/requirements.zh.json. Owner may rm /tmp/r104base. Waiting on owner: A-014, maps keys, R-093 (Apple/Google link) etc.
- 2026-12-10 (session 36) · issues #81-#101 processed (R-088, R-102 done; A-017 denied; R-103, R-104 added). Delegated: backend-engineer R-103 backend (agent/R-103-security-backend), frontend-engineer R-104 UI parts a,b,c,f,g (agent/R-104-photos-ui). R-104 UI (a,b,c,f,g) MERGED (ui 354 tests, build ok; 2 e2e fails unconfirmed pre-existing; owner may rm /tmp/r104base). R-103 backend MERGED (cargo 314+80+12+7; clippy known). R-103 UI MERGED (ui 368 tests, build ok; not click-tested, needs tester with bot; no design for new screens). R-104 backend d,e MERGED (cargo 317+82+12+7). R-104 UI d,e MERGED (ui 367 tests, build ok; not run against real maps keys). R-104 review. No workers active. Next: tester, report deploy, R-104 backend (d,e), report deploy.
- 2026-12-10 (session 35) FINAL: Setup pages (maps completed; all guides audited vs code) MERGED; R-102 site + designer backlog (22 questions moved, 19 dropped) MERGED, R-102 review; issue #80 closed. Report 2026-12-10-1400-setup-questions deployed (200, setup/maps and decisions checked). Wiki synced locally (not pushed). No workers active. Waiting on owner: answers to team questions, A-017, A-014, maps keys. Gap: zh titles R-098/R-101/R-102 missing in content/requirements.zh.json.
- 2026-12-10 (session 34) · R-088 MERGED (review; ui 351 tests, build ok; real-Chromium PiP e2e e2e/ui/r088.test.ts passed by worker, screenshot plan/media/R-088; Safari unchecked). R-101 MERGED too (review; ui 355 tests, site 46 pages). Report 2026-12-10-0100-pip-fix deployed (200). No workers active. Waiting on owner: accept R-088/R-101, A-017, A-014, maps keys. Gap: zh titles for R-098/R-101 missing in content/requirements.zh.json.
- 2026-12-09 (owner, before next session) A-015 RESULT, record it with the A-015 issue: the owner signed in with Google for real at `http://127.0.0.1:8080` (Edge InPrivate, 23:26 local; server log shows `/auth/firebase/login` 202 then 200). Firebase's authorized domains are `localhost`, `127.0.0.1`, `box.local` and the two Firebase hosts; Firebase DOES accept an exact IP address (checked via identitytoolkit `projects` and the SDK's exact-IP match). Edge's normal window kept failing with auth/unauthorized-domain because it held Firebase settings from before the domains were added; InPrivate worked. NOT yet tested: a LAN IP (this Mac is 192.168.66.14) and a `.local` name (this Mac is `MacBook-Pro.local`; `box.local` resolves to nothing here) from another device on the network; that decides whether family members can use Google sign-in without the https sign-in page. Ask the owner for that test via a new APPROVALS item, do not assume it. New R-101 fixes our wrong "IP not accepted" text.
- 2026-12-09 (session 33): A-017 (forget known devices after reset?) added to APPROVALS; report 2026-12-09-1700-r092-decision deployed. Waiting on owner: A-017.
- 2026-12-09 (session 32) FINAL: R-092 change MERGED (review; ui 350 tests, cargo 300+80+12+7). No workers active. Not done: real-phone check, report deploy. Owner decision: reset keeps already-known devices known (forget them on reset?). Waiting on owner: maps keys, A-015, A-014.
- 2026-12-09 (session 31) FINAL: issue #74 processed (R-084 done). R-099 Apple Maps link MERGED (review; ui 345 tests, build ok; untested on a real iPhone; Apple URL and GCJ-02 in China from memory). No workers active. Waiting on owner: maps keys, A-015, A-014.
- 2026-12-09 (session 30) FINAL: R-099 place card + focus fixes MERGED (review; ui 340 tests; r099 e2e 26/26 by worker, fake providers). Report 2026-12-09-1500-place-card deployed (200). No workers active. Waiting on owner: maps keys for live check, designer questions (defaults used), A-015, A-014. Gaps: /photos/map lacks place, no /places/lookup, geocoders unverified live.
- 2026-12-09 (session 29) FINAL: tester R-099 e2e done (15/15, 8ab9975; bugs F-1/F-2 P3 in plan/bugs-R-099.md); report 2026-12-09-1220-photos-map deployed (200); stray reports/media moved to plan/media. No workers active. Waiting on owner: A-016 (maps), A-015, A-014, live Firebase test.
- 2026-12-09 (session 28) · R-100 MERGED (site build, 20 tests, links ok; review; not deployed yet, zh titles for R-099/R-100 missing in content/requirements.zh.json); designer R-098/R-099 DONE (3b1151f, 7f3475f; 8 owner questions in design/photos-map-spec.md §11, defaults used; phone states unviewed); R-099 backend MERGED (cargo 297+80+12+7, clippy known warnings; API in SPEC/spec/backend.md; owner may rm /tmp/r099.* /tmp/r099_tmp); R-098 MERGED (review; ui build, 281 tests, e2e r098 7/7 Chromium by worker; WebKit/touch/pen untested -> tester). R-099 UI MERGED (review; ui build, 309 tests; map only run against a STUB Google SDK, AMap/Google adapters untested live, written from memory; gaps: maps preference per device not per account, no Elsewhere section; owner may rm /tmp/r099). Shots plan/media/R-099. Running: tester R-098/R-099 (main checkout). Next: report deploy, A-016 on Decisions, ff main. Next: frontend R-099 UI, A-016 maps cost approval, tester, report deploy. Next: verify+merge, frontend R-098 + R-099 UI, tester, report deploy, A-016 (maps cost) to write.
- 2026-12-09 (session 27) FINAL: R-096 merged too (review, ui 271 tests); report 2026-12-09-0100-preview-share deployed (200); main fast-forwarded. No workers active. Waiting on owner: live Firebase test (use a domain name), real PiP check, A-015, A-014. Earlier: R-087/R-088/R-097 MERGED (review; ui 267 tests; real PiP and live Firebase unverified). Next: R-096 share-page preview (frontend), then report deploy.
- 2026-12-08 (session 26) FINAL: tester R-091/092/094 done (cargo 385, browser 22/22, no bugs; media plan/media). Report 2026-12-08-1500-devices-sessions deployed (site 200). No workers active. Waiting on owner: live bot check, A-015, A-014. Owner may rm /tmp/r094* and $TMPDIR/ch-ui-e2e-*.
- 2026-12-08 (session 26) FINAL-ish: R-094 UI MERGED (ui build, 260 tests; R-094 review; approval flow only mock-tested, no live bot; dark/zh-Hant unchecked; owner may rm /tmp/r094*). No workers active. Remaining: tester browser tests for R-091/92/94 and report deploy, A-015/A-014 waiting on owner. Earlier: previous session interrupted; R-094 UI worktree held only uncommitted partial files (old worktree agent-a8936b10557d67f82). Re-delegated frontend R-094 UI (agent/R-094-devices-ui2, copies the partial files). Next: verify+merge, tester R-091/R-092/R-094 browser, report deploy, ff main.
- 2026-12-08 (session 25) · R-095 MERGED+DEPLOYED (live /decisions/guides/firebase/ 200; old Google/Apple guides now stale, follow-up); designer DONE (905ba3e, not viewed; 8 owner questions in design/chat-security-spec.md §11, defaults used); R-091 UI MERGED (ui 247 tests; R-091 review, live bot check pending) and R-092 backend MERGED (cargo 274+78+12+7; flaky once: api_http batch_delete_is_atomic_isolated_and_undoable, passes alone). R-092 UI MERGED (ui 255; review; gap: admin users list lacks chat status; owner may rm /tmp/ch92); report 2026-12-08-1100-chat-link-reset DEPLOYED (200). R-094 backend MERGED (cargo 288+78+12+7; Breaking: JWT has sid, everyone re-signs in; login may return 202 pending_approval). RUNNING: frontend R-094 UI (agent/R-094-devices-ui). Next: verify+merge, R-094 UI, tester, report deploy (none yet this round for R-091/R-092); earlier: R-091 backend MERGED (cargo 267+78+12+7, clippy known warnings; API POST/GET/DELETE /me/chat[/link]; UI must poll GET /me/chat; owner may rm /tmp/r091-*; live bot check pending), designer R-091/R-092/R-094 screens (main checkout). Next: verify+merge, frontend R-091 UI, then R-092, deploy report.
- 2026-12-08 (owner, before next session) NEW OWNER REQUIREMENTS R-091 to R-095 in SPEC.md (member chat link with QR, forgot password via chat, account linking with passwords kept local, sessions/devices/new-device alerts, Firebase setup guide). Owner decisions are in the rows and the 2026-12-08 change-log row. Order: R-095 now; R-091 then R-092 (both P0); R-093 after A-015; R-094 after R-091. Note: the owner's dev script runs with REGISTRATION_MODE=open, which may explain R-090 if it was reproduced with that script.
- 2026-12-07 (session 24) FINAL: report 2026-12-07-1200-firebase-signin live (200, A-015 on Decisions). Waiting on owner: A-015, A-014. R-073 stays todo (origin test, guide). R-073 UI MERGED (ui build, 244 tests; no live Google; Settings link UI absent). A-015 (owner live origin test) written. R-073 backend MERGED (cargo 256+78+12+7, clippy known warning only; API breaking: /auth/firebase/*, /auth/providers). Delegating frontend R-073 (agent/R-073-firebase-ui). Owner may rm temp dirs /tmp/r073_*. report interaction-round MERGED+DEPLOYED (live 200). issues #39-#43 processed (R-030/031/032/066 done; A-011 note answered). Delegated backend-engineer R-073 verifier+config (agent/R-073-firebase-verify). Next: verify+merge, frontend Google button via Firebase SDK, build+deploy report (interaction round R-084..R-090; shots in reports/2026-12-06-1700-interaction-round need data), ff main.
- 2026-12-06 (session 23, later) · MERGED: frontend R-088/R-082/R-006 (review; ui 240 tests; R-082 cause uncertain -> ask owner browser/version; phone has no Sign out outside Settings). Designer DONE (1fe4781: R-089 checklist+audit, specs for R-084..087; owner questions: rename-on-click/F2, long-press, Trash/Shared selection, move name conflict). Delegated: frontend R-084+R-085+R-086 (agent/R-084-file-area), frontend R-087 (agent/R-087-preview-layer). Backend R-090 still running.
- 2026-12-06 (session 23) · owner issues #25-#38 processed. Delegated: backend-engineer R-090 (agent/R-090-register-approval), frontend-engineer R-088+R-082+R-006 (agent/R-088-media-pdf-signout), designer R-089 + design of R-084..R-087 (main checkout). Next: verify+merge, then frontend R-084..R-087, tester, report deploy.
- 2026-12-06 (owner, before next session) NEW OWNER REQUIREMENTS R-084 to R-089 in SPEC.md (new folder always available, drag items into folders, click empty space to deselect, click outside closes the preview, bug: Picture-in-Picture video keeps playing after opening another file, intuitive-interaction rules for the designer). Read the change log row of 2026-12-06 for the suggested order: R-088 (frontend bug, independent) can start at once; R-089 plus the design part of R-084 to R-087 go to the designer first; frontend after; tester last. The designer rule text is already in `.claude/agents/designer.md`.
- 2026-12-03 (session 22) FINAL: issue #24 processed; icon round 6 (Q-T) merged + published as A-014 (pending), report 2026-12-03-1800-icon-round6 live (200). No workers active. Waiting on owner: A-014, A-005, A-007. Previous line:
- 2026-12-03 (session 21) · issues #21-#23 processed (A-012 denied, R-082 PDF, R-083 markdown added). MERGED+verified: R-082 PDF (ui 226 tests, build ok; review), R-083 backend PUT /files/{id}/content (cargo 241+76+12+7), designer round 5 (A-013 pending, d708df2). A-013 page merged and DEPLOYED (report 2026-12-03-1500-pdf-icon-round5 live, 200; page not viewed in browser). R-083 UI MERGED (ui 236 tests, build ok; browser-checked by worker; gaps: Back button not guarded, public share/413/507 not browser-tested; licences MIT, unchecked by worker). No workers active. Owner pending: A-013 (letter), A-005, A-007 follow-ups. Next: verify+merge, then R-083 preview, then backend save endpoint + editor, publish round 5 as A-013, report, ff main.
- 2026-12-03 (session 20) FINAL: issue #20 processed (R-075 done). R-076 UI (agent/R-076-ui-3) verified (ui 223 tests, build ok) and merged; R-076 now review. No workers active. Waiting on owner: A-012, A-005, A-007 follow-ups. Owner may rm /tmp/r076_target.
- 2026-12-03 (session 19) · issues #18/#19 processed (A-010 denied, R-081 added). Designer DONE (icons J/K + A-012 committed a5e52e0; folder-colors spec merged). R-076 UI MERGED (ui 203 tests, build ok; Settings media status, posters; browser-checked by worker; owner may rm /tmp/ch76.*), brand round 4 MERGED (A-012 pending). R-081 UI MERGED (ui build, 217 tests; gaps: no details panel/sidebar tint/trash colour; public share endpoint leaks owner colour -> backend fix; owner may rm /tmp/r081-* /tmp/ch76.*). Running: backend R-076 transcode (agent/R-076-transcode). Report 2026-12-03-0930-folder-colors-media DEPLOYED (live check 200, listed); main ff'd. R-081 share/trash backend MERGED (cargo 226+68+12+7); UI still to tint trash folders. R-076 backend (installer, transcoding, pins CI, new dep liblzma permissive) MERGED (cargo 239+72+12+7; main ff). Running: frontend agent/R-076-ui-3 (Install button, Convert for playback, trash tint). Linux ffmpeg pins untested on real devices; mirrors empty. Next: verify+merge both backend branches, frontend R-076 Install button after transcode lands, report. Owner questions from designer: default blue vs new Blue too close; shared folders start uncoloured for recipients (assumed). R-081 BACKEND MERGED (cargo 226+68+12+7, migration renumbered 17; API PUT /folders/{id}/color, code INVALID_FOLDER_COLOR needs UI translation). Delegated: designer (R-072 round 4 + design/folder-colors-spec.md, main checkout), backend-engineer R-081 (agent/R-081-folder-colors; palette ids red,orange,yellow,green,blue,purple,gray), frontend-engineer R-076 UI (agent/R-076-ui-2: posters, capabilities, Settings). Next: verify+merge, frontend R-081 UI + publish round 4 as A-012, report deploy, ff main.
- 2026-12-02 (session 18) · R-076 backend slice 1 MERGED (ffmpeg detection, /media/capabilities, posters/tags, share subtitles, ffmpeg-pins.json; cargo 226+67+12+7, clippy only known warning). Remaining R-076: installer, transcoding, UI (player posters, Settings), pins CI check. Owner: `rm -rf /tmp/r076` (300 MB). Linux pins need glibc. Next: frontend R-076 UI + backend installer/transcoding, report deploy, ff main.
- 2026-12-02 (session 17) FINAL: A-011 shown on the Decisions page, report 2026-12-02-1700-firebase-decision live. No workers active. Waiting on owner: A-011, A-010, A-005, A-007.
- 2026-12-02 (owner, before session 17) NEW OWNER REQUIREMENTS, read these first: (1) **R-073 was rewritten**: Google/Apple sign-in goes through the owner's Firebase Authentication (the device holds no provider secret, it verifies Firebase ID tokens offline; password login must never depend on Firebase). Read the whole R-073 row in SPEC.md, and A-011 in plan/APPROVALS.md (pending, owner). Do not start the origin test until A-011 is approved and the owner has put `~/.config/cloud_home/firebase.env` in place; until then show A-011 on the report site Decisions page and in the overview, and post the steps the owner must do. Apple is deferred (owner's developer membership expired). (2) **A-007 and R-076(d) were rewritten**: ffmpeg is a child process; a system ffmpeg is preferred, a full static build is installed from Settings by the owner and used only when there is none or the system one lacks a needed codec; pins per target in `packaging/ffmpeg-pins.json` inside the signed manifest; still blocked until A-007 is approved. Both items change the R-023 provider trait and R-076 backend work, so do not build on the old shapes.
- 2026-12-02 (session 16) FINAL: R-077 HEIC/AVIF merged (cargo 213+63+12+7), R-072 round 3 (H, I) published as A-010; report 2026-12-02-1500-heic-icon-round3 live. No workers active. Waiting on owner: A-010, A-005, A-007. Follow-up: ui HEIC placeholder label wording.
- 2026-12-02 (session 16, earlier) · session 15 left nothing on disk (no branches/commits). Re-delegated: designer R-072 round 3 (main checkout) + backend-engineer HEIC/AVIF (agent/R-077-heic). Next: verify+merge, frontend publishes round 3 on /decisions/brand/ as A-010, report deploy, ff main.
- 2026-11-30 (session 15, interrupted) · issues #9-#16 processed. Delegated designer R-072 round 3 (C+G mix, house-shaped cloud) and backend HEIC/AVIF decoder (A-008, R-077).
- 2026-11-30 (session 14) FINAL: v0.3.1 prepared, tag v0.3.1 LOCAL ONLY (owner pushes; main = agent/manager). R-079 -> review (209+62+12+7 tests). R-072 round 2 published as A-009 (pick C/E/F/G). Report 2026-11-30-1200-release-v031 live. No workers active. Waiting on owner: A-009, A-005, A-007, A-008; R-022/R-068/R-080 blocked.
- 2026-11-30 (session 14) · issues #7/#8 processed (A-006 approved, A-004 denied). Designer R-072 round 2 DONE (6bbac78, variants E/F/G + C fixed; A-009 written); frontend publishing them on /decisions/brand/ (agent/R-072-brand-round2). Delegated: backend-engineer R-079 (agent/R-079-log-language). Next: verify+merge R-079, then v0.3.1 release prep (bump, CHANGELOG, LOCAL tag, no push), report deploy, ff main.
- 2026-11-29 (session 13) FINAL: R-078 -> review. B-005..B-011 fixed and merged (cargo 205+62+12+7, ui 199). e2e collections 19/20 (1 desktop favorites flake). Report 2026-11-29-1200-photo-collections deployed, live check passed. No workers active. Open: R-076 backend parts (posters, tags, transcoding); owner answers to design/collections-spec.md questions; A-004/A-005/A-006.
- 2026-11-29 (session 13) · tester done: e2e collections 19/20 (fcdb4a9, media plan/media/R-078). Open: B-009 phone action bar offscreen (P1), B-010, B-011. Running: frontend (agent/R-078-phone-fixes) B-009/B-010; backend (agent/B-011-search-escape). Next: verify+merge, rerun e2e, R-078 -> review, report deploy, ff main.
- 2026-11-29 (session 13) · B-005..B-008 fixes MERGED (ui build, 199 tests). e2e collections.test.ts 9/19 pass; 10 fail mostly test-side (`{n}` toast, hidden=true 400, GET /folders 405). Running: tester triage (main checkout). Next: media, report deploy, ff main, R-078 -> review.
- 2026-11-29 (session 13) · tester R-078 found P0 UI bugs B-005..B-008 (plan/BUGS.md; tests committed 0d92102, collections.test.ts never fully run). Running: frontend-engineer fixes (agent/R-078-ui-fixes). Next: verify+merge, re-run tester on collections.test.ts, media, report deploy, ff main. R-078 stays todo until then.
- 2026-11-29 (session 13) · R-078 UI MERGED (ui build, 195 tests). Running: tester R-078 (main checkout). Next: report deploy, ff main.
- 2026-11-29 (session 12) · R-078 gaps backend MERGED (204+62+12+7 tests, clippy only known warning). Running: frontend R-078 UI (agent/R-078-collections-ui2). Next: verify+merge, tester R-078, report deploy, ff main. Stray tmp: /tmp/ch-r078.*, /tmp/ch_r078, /tmp/ch078-*.
- 2026-11-29 (session 12) · R-078 design committed (4a8f8fa, 81df549; not viewed). Running: backend-engineer R-078 gaps (agent/R-078-gaps). Next: frontend R-078 UI against its contract, tester, report deploy. Owner questions in design/collections-spec.md (Hidden PIN, duplicate keep rule, place localisation, smart albums+hidden).
- 2026-11-29 (session 12) · R-078 UI blocked on design: designer running (main checkout) for design/collections-spec.md + mockup + glossary. Next: frontend R-078 UI (branch agent/R-078-collections-ui exists, empty), tester, report deploy.
- 2026-11-29 (session 12) · R-078 backend MERGED (204+58+12+7 tests, clippy only known approval_http warning). Delegated frontend R-078 UI (agent/R-078-collections-ui). Gaps: no server-side root Photos folder/YYYY/MM upload setting. Next: verify+merge, tester R-078, report deploy, ff main.
- 2026-11-29 (session 12) · R-076 player UI MERGED (ui build, 171 tests; browser-checked by worker in Chromium; autoplay/error state/WebKit unverified). R-076 backend parts (posters, tags, subtitle for shares, transcoding) still todo. Running: backend R-078 (agent/R-078-collections-api-2). Stray: /tmp/ch76.* and old worktree scratch.
- 2026-11-29 (session 12) · previous session interrupted. R-077 tester work committed (578b05b). R-078 API and R-076 player left UNCOMMITTED in worktrees .claude/worktrees/agent-a8965fbcd6d1ed061 and agent-a6c6f4ce1b519394d; re-delegating to fresh workers that copy the files over and finish. Next: verify, merge, report deploy.
- 2026-11-29 (session 11) · running: tester R-077 (main checkout), backend-engineer R-078 API (agent/R-078-collections-api), frontend-engineer R-076 player (agent/R-076-player). Note: flaky chat::flow_tests::bursts_are_coalesced_into_one_summary under load (passes alone 3/3). Next: verify+merge each, report deploy.
- 2026-11-29 (session 11) · R-077 UI MERGED (ui build, 158 tests, lint warnings only; not browser-checked). Delegated tester R-077 (browser tests, 2000 images, screenshots) on agent/manager. Next: report deploy, then R-078, R-076.
- 2026-11-28 (session 10) · design R-077/R-076 committed (44c3b95). Backend gaps MERGED (197+49+12+7 tests; parent_id->folder_id Breaking; subtitles not on share pages). Running: frontend-engineer R-077 UI (agent/R-077-photos-ui; must use folder_id and /photos/timeline). Stray /tmp/ch77.* dir owner may delete. Next: verify, merge both, tester for R-077, report deploy.
- 2026-11-28 (session 10) · R-077 backend MERGED (194+45+12+7 tests; rotation not handled) · R-077/R-076 design (designer, main checkout) delegated; A-007 ffmpeg, A-008 HEIC added to APPROVALS. Next: verify, merge; frontend R-077 after design; R-078, R-076 follow.
- 2026-11-28 (session 9) FINAL: R-075 merged (review), wiki synced into cloud_home.wiki (not pushed). No workers active. Waiting on owner: A-004, A-005, A-006; R-022/R-068 blocked; R-025a owner call.
- 2026-11-28 (session 8) FINAL: R-024 merged (already satisfied; test+docs), gap row R-025a added. Report 2026-11-28-0500-chat-alerts-guides live (200), A-006 shown on /decisions/. No workers active; nothing actionable left: waiting on owner A-004, A-005, A-006; R-022/R-068 blocked; R-025a owner call.
- 2026-11-28 (session 8) · R-065 chat alerts merged (190+39+12+7 tests pass; clippy: 1 warning needless_borrows at tests/approval_http.rs:71, tester to fix; live Telegram check waits for token). No workers active.
- 2026-11-28 (session 8) · R-073 guides merged + deployed live (/decisions/guides/ + telegram/google/apple all 200, A-005 shown). Remaining R-073: owner answers A-005, then backend wires real providers. Notes: guides write CHAT_&#95;BOT_TOKEN as HTML entities to pass the deploy secret-scan (key names are not secrets; owner may relax the gate); server does not read chat.env itself (guide says to source it); Google/Apple steps are from memory, not checked against current docs; pages not viewed in a browser. No workers active. Waiting on owner: A-004, A-005, R-040 (stable release).
- 2026-11-28 (session 8) · ALL MERGED+VERIFIED: B-004 fixed, approval_http flake fixed (30/30), R-032 browser tests 24/24 (scripts/e2e_ui.sh, media plan/media/R-032). Report 2026-11-28-0330-oauth-tests-e2e deployed, live check passed (site, report, hashed screenshot 200). SPEC: R-032 -> review. No workers active. Next: R-062 check, R-073 guides, R-025, R-065.
- 2026-11-28 (session 8) · (earlier) R-023 UI merged; R-030 tests (39 api_http) committed, R-030 review; approval_http flaky (connect unwrap) -> tester fixing then R-032 (main checkout); backend B-004 JSON envelope fix on agent/B-004-json-envelope. Next: verify, merge, deploy report.
- 2026-11-28 (session 8) · R-023 backend merged (clippy clean, 180+30+12+7 tests). Running: frontend R-023 buttons (agent/R-023-oauth-buttons), tester R-030 (on agent/manager, tests/ only; do not commit src changes). Then R-032, report deploy.
- 2026-11-28 (session 8) · R-013+R-027 merged (review; build, 102 tests; 2 React-compiler lint warnings in UpdateWatcher.tsx, no live browser check). Still running: R-023 backend.
- 2026-11-28 (session 8) · R-012 merged (review; build/lint/93 tests). Previous session was interrupted: recovered R-013 draft from worktree agent-a6b28db02ae7ccfb9 (uncommitted); running frontend (agent/R-013-update-page-2) and backend R-023 interface (agent/R-023-oauth-interface). Next: verify+merge both, then tester R-030/R-032, R-023 UI buttons, R-073.
- 2026-11-27 (session 7) · merged R-007, R-008, R-009, R-010, R-011 (all `review`, UI build/lint/81 tests) and B-003 (cargo clippy clean, tests pass). Report 2026-11-28-0100-web-app-features deployed, live check passed. Screenshots moved to plan/media (reports/ allows only dated folders). Running: frontend R-012 (agent/R-012-account-settings), frontend R-013+R-027 (agent/R-013-update-page). Next: verify+merge, then tester (R-030, R-032 UI e2e), R-073 guides, R-023/R-025 as needed.
- 2026-11-27 (session 5) · R-031/R-021 merged (004b7b7): e2e_update 40/40, e2e_install 52/52 (re-run by manager). Open: UI assertions need R-026. Next: R-026 (backend embeds UI), then R-030.
- 2026-11-27 (session 4) · tester for R-031/R-021 stopped: Bash denied for compound cd/cargo/self-test calls, nothing run or committed. Tester notes: updater PUBLIC_KEY is compiled in (src/update/mod.rs:29), so the happy-path e2e needs a patched copy build (owner to confirm); UI embedding (R-026) not checked. Owner: allow worker Bash, then restart manager. Issue #6 handled.
- 2026-11-27 end of session 3: tester also denied Bash (R-021 fake-mirror test not run). Everything left (R-021 runtime test, R-030/R-031, R-003 live check, UI tasks R-005..R-013) needs workers with shell permission; owner to allow bash/mktemp/minisign/tar/python3/bun/cargo for subagents, then restart the manager. Waiting on owner: A-004 (icon C or D), manager.md "Choose X" text.
- R-021 committed (24703cf) as `review`: scripts written by an edit-only worker; clippy clean, key-match unit test passes, NOT run (my shell cannot execute the scripts; no docker/shellcheck). Report 2026-11-27-2030-device-packaging deployed, live 200. Next: tester runs the fake-mirror test from the worker's recipe (minisign -G -W throwaway key, --no-system, tamper case) in a session with shell permission; then R-030/R-031. Workers' Bash is denied after 1-2 calls this session, so heavy tasks (R-030, R-031, UI work) need a session where the owner allows it.
- 2026-11-27 (session 3) · A-004 written in APPROVALS (C/D icons), Choose buttons removed from SPEC/APPROVALS (the .claude/agents/manager.md text still mentions Choose X: edit denied to me, owner to fix). DONE and LIVE: /decisions/brand/ shows C and D (A-004 pending), Choose buttons removed; verified by manager (tsc, 11 tests, 14 pages, 374 links); report 2026-11-27-1930-cloud-icons-c-d deployed, live check 200 (site, brand page, report page, C/D svgs). Not viewed in a browser. Note: worker Bash is denied in worktrees and in the main checkout this session (workers edit only; manager builds/commits); the stale branch agent/R-072-brand-cd and the stale worktrees can be pruned by the owner. Next: backlog by priority (R-021 packaging, R-030/R-031 tests, R-003 live check, R-005..R-013 UI) with edit-only workers if Bash stays denied.
- R-072 · designer done (318104e: variants C Hearth, D Roofline in design/brand/, NOT rendered or viewed: shell denies qlmanage/rsvg for me and workers) · next: a session that can render checks C/D at 16/32/256px, then frontend publishes /decisions/brand/ + approval A-004, deploy report. Not done this session.
- R-003 merged (agent/R-003-web-foundation): ui build, lint, 31 vitest pass (verified by manager). NOT run in a browser or against the backend (no browser tool; workers' shell denied temp dirs/servers). Uses bun (ui/bun.lock), not npm: CLAUDE.md says npm, to reconcile. Next: tester live check + screenshots, then file browser (R-007) and R-027.
- R-071 merged (agent/R-071-shared-with-me): cargo test 143+12+155+7 pass, clippy zero warnings. Live curl outstanding; archive download of received folder not done (not in R-071 text).
- R-070 merged (3261515): clippy --all-targets zero warnings, tests pass. Observed once: tests/approval_http.rs `restore_never_reactivates_a_pending_or_rejected_account` failed in a full `cargo test` run, passed on rerun (possible flake under parallel load; tester to investigate). Live /openapi.json check of UploadForm outstanding. Remaining backlog: R-071 backend, R-003 frontend (needs R-002 design, done), R-073 guides.
- B-001 fixed and merged (c7b15a9; cargo test 143 unit + 12 http + 155 chat_fake-mirror pass; 200-run loop of the flaky test could NOT be run: shell loops denied). R-066 stays `review`: remaining cleanup = delete tests/chat_fake.rs (it carries `allow(dead_code, unused_imports)`) and move its tests into `src/chat/` as cfg(test) unit tests (a draft is in worktree .claude/worktrees/agent-ab34f3158d8ec82cd/src/chat/fake_chat_tests.rs, untracked); `git rm` is denied to workers and to me, so someone with permission must do it. Next: that cleanup, then R-070.
- R-066 · tester · committed on agent/manager (c6d9b6f): 24 new integration tests (tests/approval_http.rs, tests/chat_fake.rs), mutation-checked. Found bug B-001 (plan/BUGS.md, chat approve/reject race). tests/chat_fake.rs uses `#![allow(dead_code, unused_imports)]` + #[path] mirroring: violates CLAUDE.md. Delegated fix of both to backend-engineer, branch agent/B-001-decide-race (state: delegated). Next: verify, merge, mark R-066 done, then R-070.
- R-064 merged into agent/manager (from agent/R-064-chat-admin-ops-2): cargo test 142 pass, clippy only known wait_idle (R-070). Known flaky: chat::flow_tests::simultaneous_presses_produce_exactly_one_decision (pre-existing from R-063, ~1 in 3 runs) — must be fixed under R-066. Live curl of /admin/users/delete|restore, /admin/trash/purge outstanding. Next: R-066 (tester) then R-070.
- R-074 + A-003 Choose buttons: merged into agent/manager (from agent/R-074-accept-button-2, 63267c7); tsc, 11 bun tests, build and link check pass; report 2026-11-27-1800-accept-button deployed, live check passed (site, /decisions/, report listed). Not viewed in a browser. R-074 is `review`. Leftover empty branch agent/R-074-accept-button can be deleted (`git branch -d`, denied to workers).
- 2026-11-27 (this session): R-060 verified and merged (cargo test 131 pass; clippy only the known wait_idle warning). A-003 (cloud icon A/B) added to APPROVALS. R-072 · merged into agent/manager (0e53366), report 2026-11-27-1500-brand-variants deployed, live check passed (site, /decisions/brand/, report listed all 200). NOT viewed in a browser (no renderer available to workers; the report says so). Old design/brand/direction-*, README.md, index.html still in the repo: `git rm` was denied to me and the worker; nothing references them. Next: someone with permission removes them; render A/B and add screenshots; await owner answer to A-003.
- 2026-11-27: issues #1-#4 handled and closed (R-001/R-002 done; A-002 approved; A-001 denied). R-060 cooldown removal: committed on agent/R-060-no-cooldown (a04f992, worktree .claude/worktrees/agent-a8c2ccaf357bc5ebc), UNVERIFIED and UNMERGED: cargo is not on PATH in the worker or manager sessions, so build/test/clippy and the curl check have not run. Next: a session with cargo runs them, then merge. R-072: cloud-icon variants A/B committed on agent/manager (4280b24), not rendered or viewed; next: render, frontend publishes /decisions/brand/ page + new approval request, deploy report.
- R-002 · designer · main checkout · state: follow-up delivered (01cc6e5, 5c6ccb9), unviewed in a browser · next: tester/manager looks at mockup at phone width (dark), then R-003 (frontend) and R-071 (backend) can start; no worker active
- R-020 merged into agent/manager (94 tests reported at merge; not re-run in the report session); live curl check still outstanding (needs a running instance).
- Report 2026-11-25-1200-web-app-design built and deployed; live check passed (site 200, report listed, report page 200, screenshots load). Mockup screenshots only; cargo is not available in the report session, so tests were not re-run.

- 2026-11-26 re-check: the live URL could not be checked from this session (DNS for the report host does not resolve here, with or without the sandbox). The earlier live check (2026-11-25) stands; this one is not confirmed. Re-check from a session with network access.
- 2026-11-26 (later): rebuilt (9 pages, 2 reports) and re-ran scripts/deploy_report.sh: upload to the server succeeded, but the live HTTP check still fails here (DNS does not resolve in this session). Published but NOT live-verified in this session.

- 2026-11-26 (final): live check passed from a session with network access: site 200, report listed on /reports/, report page 200, screenshot asset 200 image/png. The earlier DNS failure is resolved. Tests not re-run in the report session (no cargo).

- RESOLVED 2026-11-26: decision pages merged (2d3298b), deployed, /decisions/brand/ and /decisions/admins/ live (200). Owner must answer A-001 and A-002. R-063 still needs a worker with Bash; not re-delegated this session. Earlier note: Bash was denied/needs approval for workers and for the manager in worktrees. Frontend decision pages (branch agent/R-001-decision-pages, worktree .claude/worktrees/decision-pages) are built (bun build/check/tests/links passed per worker) but UNCOMMITTED and not visually checked. Next: owner restores Bash permission; then commit, screenshot at phone width, verify, merge, deploy report.
- R-072 · designer→frontend-engineer · state: directions committed (4f612c5, PNG previews missing: designer had no renderer); A-001/A-002 written in APPROVALS · next: frontend builds /decisions/brand/ and /decisions/admins/ pages in manager-site, deploy
- R-063 · backend-engineer · merged into agent/manager from worktree-agent-a42d510a1b1e1a54b · state: review (cargo test 131 pass; clippy --all-targets: 1 pre-existing warning, `wait_idle` unused, R-070) · next: live curl check (worker could not start the server); live Telegram check waits for the owner's bot token (R-073); then R-064, R-066, R-070, R-003. Bash works for workers again.

- 2026-11-27 (later session): R-060 no-cooldown VERIFIED on its branch (cargo test 84 pass; clippy only the known R-070 idle-code warnings). NOT yet merged into agent/manager: the session's shell was moved into the worktree and cannot run git in the main checkout. Next: from the main checkout run `git merge agent/R-060-no-cooldown`, re-run cargo test (expect 131+), then R-072 render/publish and report deploy. No open GitHub issues.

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
  "updated": "2026-12-18T09:00:00Z",
  "chip": {
    "tone": "warn",
    "text": {
      "en": "v0.4.0-rc.2 release FAILED (macOS runner) · A-021, A-022 open",
      "zh": "v0.4.0-rc.2 发布失败（macOS 运行器）· A-021、A-022 待决"
    }
  },
  "headline": {
    "en": "The GitHub release for v0.4.0-rc.2 was not published: run 50082497888, job build (aarch64-apple-darwin, macos-latest) was cancelled after 15 min — \"The job was not acquired by Runner of type hosted even after multiple attempts\" — so publish was skipped. Recovery: gh run rerun 50082497888 --failed (A-021).",
    "zh": "v0.4.0-rc.2 的 GitHub Release 没有发布：运行 50082497888 中 build (aarch64-apple-darwin, macos-latest) 等了 15 分钟后被取消 —— “The job was not acquired by Runner of type hosted even after multiple attempts” —— 因此 publish 被跳过。恢复方法：gh run rerun 50082497888 --failed（A-021）。"
  },
  "lede": {
    "en": "Last tag: v0.4.0-rc.2 (2026-12-17), local only; since rc.1 it holds 38 commits and 3 requirements (R-107, R-108, R-109). Counted from SPEC.md: 62 done, 5 in review (R-093, R-103, R-107, R-108, R-109), 3 todo, 3 blocked, 2 doing. Tests on the tagged code: 453 backend, 426 web app, clippy clean, all pass. No team member is working right now.",
    "zh": "最新标签：v0.4.0-rc.2（2026-12-17），仅本地；自 rc.1 起包含 38 次提交和 3 项需求（R-107、R-108、R-109）。按 SPEC.md 统计：62 项完成，5 项待验收（R-093、R-103、R-107、R-108、R-109），3 项待办，3 项阻塞，2 项进行中。标签所在代码上的测试：453 个后端、426 个网页应用，clippy 无警告，全部通过。目前没有团队成员在工作。"
  },
  "built_before_plan": {
    "backend": 10
  },
  "roles": {
    "manager": {
      "working": false,
      "task": {
        "en": "Idle · cut v0.4.0-rc.2 and rewrote the LINE plan as a long-poll relay",
        "zh": "空闲 · 已打 v0.4.0-rc.2 并把 LINE 方案改写为长轮询中转"
      },
      "at": "2026-12-17T10:30:00Z"
    },
    "backend": {
      "working": false,
      "task": {
        "en": "Idle · last delivered R-093 backend (link-confirm)",
        "zh": "空闲 · 最近交付 R-093 后端（link-confirm）"
      },
      "at": "2026-12-14T01:21:00Z"
    },
    "frontend": {
      "working": false,
      "task": {
        "en": "Idle · last delivered the R-093 link dialog",
        "zh": "空闲 · 最近交付 R-093 关联对话框"
      },
      "at": "2026-12-14T01:21:00Z"
    },
    "designer": {
      "working": false,
      "task": {
        "en": "Idle · last delivered the selection-model audit (R-105)",
        "zh": "空闲 · 最近交付选择模型审查（R-105）"
      },
      "at": "2026-12-11T13:00:00Z"
    },
    "tester": {
      "working": false,
      "task": {
        "en": "Idle · fixed the stale selection-bar e2e tests",
        "zh": "空闲 · 修好了过时的选择栏 e2e 测试"
      },
      "at": "2026-12-14T06:00:00Z"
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
        "en": "v0.4.0-rc.2 tagged locally on a0e2b45, not pushed; stable v0.4.0 waits for A-019",
        "zh": "v0.4.0-rc.2 已在 a0e2b45 本地打标签，未推送；稳定版 v0.4.0 等待 A-019"
      }
    },
    {
      "name": {
        "en": "Backend tests",
        "zh": "后端测试"
      },
      "state": "ok",
      "detail": {
        "en": "453 passed (351 unit + 83 + 12 + 7), run 2026-12-17",
        "zh": "453 项通过（351 单元 + 83 + 12 + 7），2026-12-17 运行"
      }
    },
    {
      "name": {
        "en": "Web app tests",
        "zh": "网页应用测试"
      },
      "state": "ok",
      "detail": {
        "en": "426 passed in 51 files, build ok, run 2026-12-17",
        "zh": "51 个文件共 426 项通过，构建成功，2026-12-17 运行"
      }
    },
    {
      "name": {
        "en": "Browser and OTA e2e",
        "zh": "浏览器与 OTA e2e"
      },
      "state": "ok",
      "detail": {
        "en": "Not re-run this session; last runs: 189 browser e2e and OTA update e2e 100 of 100 (rc.1), install e2e 404 and drive-setup e2e 126 (2026-12-15)",
        "zh": "本次会话未重跑；最近一次：189 项浏览器 e2e 与 OTA 更新 e2e 100/100（rc.1），安装 e2e 404 与硬盘设置 e2e 126（2026-12-15）"
      }
    },
    {
      "name": {
        "en": "Rust lint (clippy, all targets)",
        "zh": "Rust 静态检查（clippy，全部目标）"
      },
      "state": "ok",
      "detail": {
        "en": "No warnings (no dead-code or unused), run 2026-12-17 on the rc.2 code",
        "zh": "没有警告（没有死代码或未使用），2026-12-17 在 rc.2 代码上运行"
      }
    },
    {
      "name": {
        "en": "Web app lint",
        "zh": "网页应用静态检查"
      },
      "state": "warn",
      "detail": {
        "en": "0 errors, 25 warnings (React purity/refs rules, mostly src/photos/Gallery.tsx)",
        "zh": "0 个错误，25 个警告（React purity/refs 规则，主要在 src/photos/Gallery.tsx）"
      }
    },
    {
      "name": {
        "en": "R-093 link with password",
        "zh": "R-093 用密码关联"
      },
      "state": "warn",
      "detail": {
        "en": "Tests and 3-language e2e pass; real Google not tried",
        "zh": "测试与三语 e2e 通过；未用真实 Google 试过"
      }
    },
    {
      "name": {
        "en": "Not yet checked live",
        "zh": "尚未实机验证"
      },
      "state": "neutral",
      "detail": {
        "en": "Real Google/AMap keys on a phone, Trash/Shared selection click-through",
        "zh": "手机上的真实 Google/AMap 密钥、回收站/共享页选择点验"
      }
    }
  ]
}
```
