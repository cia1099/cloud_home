# STATUS — maintained by the manager

_Last updated: 2026-12-22T14:30:00Z (UTC)._

## Overall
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
- R-068 · backend-engineer · merged cbb18c0 (a96e8df; migration ..028; API in spec/admin_chat.md §20); cargo 548, clippy 0; worktree removed · gap: late tap on old LINE button gets a push, not a free reply (relay has no reply token)
- R-068 · frontend-engineer · UI merged fe59983 (d5b2d23); ui 592/65, lint, build ok; worktree removed
- R-068 · tester · done 867d031: e2e 386/386 (19 files; chat_apps 41 new), ui 592, cargo 548; 15 screenshots in reports/2026-12-22-1800-chat-multi-app/media; 11 visual defects, no bugs
- R-068 · frontend-engineer · branch agent/R-068-multi-app-ui-fixes · worktree (isolation) · state: delegated round 1 (11 visual defects) · next: verify, merge, re-shoot
- R-068 · backend-engineer · branch agent/R-068-chat-texts · worktree (isolation) · state: delegated ("Approved in X" outcome line, /help unlink, unlink text) · next: verify, merge
- R-068 · designer · main checkout · state: delegated (mockup: code after Approve, outcome line, phone rows) · next: check commit
- R-068 · designer · done 71af06b (design/chat-apps-spec.md, mockup redrawn, Q-R068-designer-4/5 added); not eyeballed (image reads refused) · next: tester captures the mockup when it checks the UI
- R-068 · frontend-engineer · Setup pages + wiki merged (e7ce84e, 2d6ac4d), site deployed and live-checked 2026-12-22; worktree removed · next: publish wiki after the backend merge (error texts); UI task after backend + design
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
  "updated": "2026-12-22T14:30:00Z",
  "chip": {
    "tone": "accent",
    "text": {
      "en": "Reworking chat to several apps at once",
      "zh": "聊天改为多应用同时运行，改造中"
    }
  },
  "headline": {
    "en": "Your correction of A-018 is in: Telegram and LINE will run side by side, every message goes to every linked chat. The team is reworking the chat core now; nothing built with fakes is thrown away.",
    "zh": "你对 A-018 的更正已生效：Telegram 与 LINE 将同时运行，每条消息发到每个已绑定的聊天。团队正在改造聊天核心；用模拟环境做好的部分都保留。"
  },
  "lede": {
    "en": "Last tag: v0.4.0 (2026-12-21, released, run 50915018494 success); 74 commits and 3 requirements since (R-114, R-119 in review; R-117 done). Counted from SPEC.md: 85 requirements, 74 done, 3 in review, 3 doing, 2 todo, 2 blocked, 1 dropped. Wiki: up to date. Open for you: A-024, A-023, Q-R068-designer-1/2, A-014. A-025 is on hold: please do not answer it yet.",
    "zh": "最新标签：v0.4.0（2026-12-21，已发布，运行 50915018494 成功）；此后 74 个提交、3 项需求（R-114、R-119 待验收；R-117 完成）。按 SPEC.md 统计：85 项需求，74 项完成，3 项待验收，3 项进行中，2 项待办，2 项阻塞，1 项取消。Wiki：已是最新。等你处理：A-024、A-023、Q-R068-designer-1/2、A-014。A-025 暂缓：请先不要回复。"
  },
  "built_before_plan": {
    "backend": 10
  },
  "roles": {
    "manager": {
      "working": true,
      "task": {
        "en": "Coordinating the R-068 multi-app rework",
        "zh": "协调 R-068 多应用改造"
      },
      "at": "2026-12-22T14:30:00Z"
    },
    "backend": {
      "working": true,
      "task": {
        "en": "R-068: chat core for several apps at once",
        "zh": "R-068：多应用同时运行的聊天核心"
      },
      "at": "2026-12-22T14:30:00Z"
    },
    "frontend": {
      "working": true,
      "task": {
        "en": "R-068: Setup pages and wiki for several apps",
        "zh": "R-068：多应用的设置页与 wiki"
      },
      "at": "2026-12-22T14:30:00Z"
    },
    "designer": {
      "working": true,
      "task": {
        "en": "R-068: Settings and Administration with several apps",
        "zh": "R-068：多应用的设置与管理页"
      },
      "at": "2026-12-22T14:30:00Z"
    },
    "tester": {
      "working": false,
      "task": {
        "en": "Waiting for the rework to be merged",
        "zh": "等待改造合并"
      },
      "at": "2026-12-22T14:30:00Z"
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
        "en": "v0.4.0 released (run 50915018494, success); asset list not checked this session (command refused)",
        "zh": "v0.4.0 已发布（运行 50915018494 成功）；本次未能检查附件列表（命令被拒绝）"
      }
    },
    {
      "name": {
        "en": "Backend tests",
        "zh": "后端测试"
      },
      "state": "ok",
      "detail": {
        "en": "530 passed (416 + 89 + 18 + 7), clippy 0 warnings; relay 28/28, 2026-12-22",
        "zh": "530 项通过（416 + 89 + 18 + 7），clippy 0 警告；中转 28/28，2026-12-22"
      }
    },
    {
      "name": {
        "en": "Web app tests",
        "zh": "网页应用测试"
      },
      "state": "ok",
      "detail": {
        "en": "577 passed in 64 files, lint and build ok, 2026-12-22",
        "zh": "64 个文件 577 项通过，lint 与构建成功，2026-12-22"
      }
    },
    {
      "name": {
        "en": "OTA, install, drive e2e",
        "zh": "更新、安装、硬盘 e2e"
      },
      "state": "ok",
      "detail": {
        "en": "e2e_update 100/100, e2e_install 460/460, e2e_drive_setup 126/126, 2026-12-20",
        "zh": "e2e_update 100/100、e2e_install 460/460、e2e_drive_setup 126/126，2026-12-20"
      }
    },
    {
      "name": {
        "en": "Browser e2e",
        "zh": "浏览器 e2e"
      },
      "state": "ok",
      "detail": {
        "en": "332 of 332 (18 files, incl. 42 LINE and 24 R-119 tests), tester 2026-12-22",
        "zh": "332/332（18 个文件，含 42 项 LINE 与 24 项 R-119 测试），测试员 2026-12-22"
      }
    },
    {
      "name": {
        "en": "GitHub wiki",
        "zh": "GitHub wiki"
      },
      "state": "ok",
      "detail": {
        "en": "Published 75139f3 from ec5225d; up to date",
        "zh": "已发布 75139f3（来自 ec5225d）；已是最新"
      }
    }
  ]
}
```
