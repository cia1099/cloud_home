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
- 2026-12-20 (session 49) · Sync done: issues #118-#120 processed (A-020/A-021/A-022 recorded, R-116 added), rc.2 release recovered (run 50082497888 green). Owner improvements captured (plan/proposals/2026-12-20-owner-improvements.md) as R-110..R-115; questions Q-R110/R111/R113-manager-1.
- R-110+R-115+R-116 backend · MERGED 5f418ba (cargo 352+84+15+7=458, clippy clean, e2e_install 416/416, check_manifest 7/7); worktree removed; run_dev.sh maps.env line removed (owner file, untracked)
- R-110(d)+R-115 docs · MERGED (site tests 32, links ok, build ok); wiki synced to cloud_home.wiki/ (owner pushes); worktree removed
- R-111+R-112 API · backend-engineer · DONE on agent/R-111-update-admin-api (cargo 356+84+12+7 ok in worktree; Breaking) · NOT merged alone: merges together with the UI
- R-111+R-112 UI · frontend-engineer · branch agent/R-111-ui (contains the API branch) · worktree · state: delegated · next: verify, merge both, tester
- e2e_update.sh reported broken since 05539d1 (R-108: installed box waits for a real drive) · manager re-running on agent/manager to confirm · next: tester fixes the harness
- R-113+R-114 · frontend-engineer · MERGED 9148e23 (ui 436 tests, build ok, lint 25 old warnings, none new); worktree removed · tester running browser checks (main checkout) · next: tester result, report
- R-111+R-112 design · designer · DONE eeb234b (spec, mockup, glossary K; 5 owner questions); mockup not viewed by anyone yet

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
