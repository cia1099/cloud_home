# STATUS — maintained by the manager

_Last updated: 2026-12-19T22:10:00Z (UTC)._

## Overall
2026-12-20 (session 50, resumed after the usage limit): the six owner improvements from the rc.2 test are built, merged and in review (R-110..R-115; R-116 release check too). v0.4.0-rc.2 release recovered (run 50082497888 green). Last tag v0.4.0-rc.2 (2026-12-17), local tag pushed by the owner; 50 commits and 8 requirements since. rc.3 is due by the rule but waits for a green scripts/e2e_ui.sh (187/222, 35 stale tests after R-111/R-112/R-115, tester fixing).
SPEC 2026-12-20: 82 requirements, 62 done, 12 review, 3 todo, 3 blocked, 2 doing. Tests on b5c8a5f: cargo 464 (357+85+15+7), clippy clean, ui 468/57 files, build ok, e2e_update 100/100, e2e_install 416/416, e2e_drive_setup 126/126.
Open for the owner: Q-R110/R111/R113-manager-1, Q-R111-designer-1/2, Q-R112-designer-1/2/3; A-014, A-018, A-019.

## By area
| Area | Done | Next |
|---|---|---|
| Backend | API, auth/approval, chat admin and member links, devices/sessions, Photos (albums, places, map data), ffmpeg/transcoding, Firebase sign-in, OTA updater and release pipeline, R-106 | none open; R-093 in review |
| Frontend | web app (drive, Photos and map split view, player, previews, settings, devices), report site with Setup and Questions pages | zh titles R-096..R-106 |
| Design | design system, Photos/map/selection/security specs, brand rounds | brand icon decision (A-014); owner questions in plan/questions |
| Tests | cargo 335 + 83 + 12 + 7 (437), UI 426, browser e2e suites | click-through of Trash/Shared selection; real Google/AMap keys; real phone |
| Report site | published and current | next report after the next milestone |

## Active tasks
- 2026-12-20 (session 50) · resumed after the usage limit. Sync: no open issues; rc.2 release run 50082497888 green.
- R-110+R-115+R-116 · MERGED 5f418ba / docs fa084ea · review
- R-111+R-112 UI · MERGED e7fffe6; e2e_update.sh 100/100 on the merged tree
- R-113+R-114 browser checks + B-015 · tester · DONE a5d0a96, 0f9e605 (r113 25/25, r114 8/8 Chromium+WebKit desktop+phone; e2e_update 100/100 before the R-111 merge)
- R-112 trash_file_count + wiki docs · MERGED cabc046 (cargo 464, clippy clean); main fast-forwarded to cabc046
- R-112/R-111 UI polish · MERGED b5c8a5f (ui 468, build ok, lint baseline 23); worktree removed
- e2e_ui.sh on b5c8a5f: 187 pass, 35 FAIL (stale tests after R-111/R-112/R-115: journey admin.gate.title, admin update page stubs on /admin/update, r099/place card maps.env setup, isolation) · tester · main checkout · state: delegated · next: green run, then rc.3 decision, report 2026-12-19-2135-owner-improvements (written, not deployed), deploy
- R-111/R-112 design doc · designer · DONE 034ee84
- R-111+R-112 design · DONE eeb234b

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
  "updated": "2026-12-19T22:10:00Z",
  "chip": {
    "tone": "accent",
    "text": {
      "en": "6 owner items in review · browser e2e 35 stale tests being fixed",
      "zh": "6 项改进待验收 · 浏览器 e2e 有 35 项过时测试正在修复"
    }
  },
  "headline": {
    "en": "All six improvements from your rc.2 test are built and in review (R-110 to R-115): open registration on a new install, a proxy-safe admin check, a System Update page for every member, an Administration page with storage and member delete/restore, several files downloading one by one, the blank Google map fixed, and map keys in the main .env.",
    "zh": "你测试 rc.2 后提出的六项改进都已完成并待验收（R-110 至 R-115）：新安装开放注册、代理下安全的管理员检查、所有成员可用的系统更新页、带存储用量和成员删除/恢复的管理页、多个文件逐个下载、修复 Google 地图空白、地图密钥放进主 .env。"
  },
  "lede": {
    "en": "Last tag: v0.4.0-rc.2 (2026-12-17); since then 50 commits and 8 requirements (R-110 to R-116). Counted from SPEC.md: 82 requirements, 62 done, 12 in review, 3 todo, 3 blocked, 2 doing. Tests on the merged code: 464 backend, 468 web app, OTA e2e 100, installer e2e 416, drive setup e2e 126 all pass; browser e2e 187 of 222 (35 old tests not yet updated to the new pages). rc.3 is cut once the browser e2e is green. 8 questions and 3 approvals wait for you.",
    "zh": "最新标签：v0.4.0-rc.2（2026-12-17）；此后 50 次提交、8 项需求（R-110 至 R-116）。按 SPEC.md 统计：82 项需求，62 项完成，12 项待验收，3 项待办，3 项阻塞，2 项进行中。合并后代码的测试：后端 464、网页应用 468、在线更新 e2e 100、安装 e2e 416、硬盘向导 e2e 126 全部通过；浏览器 e2e 222 项中 187 项通过（35 项旧测试尚未按新页面更新）。浏览器 e2e 通过后打 rc.3。有 8 个问题和 3 项批准等你处理。"
  },
  "built_before_plan": {
    "backend": 10
  },
  "roles": {
    "manager": {
      "working": true,
      "task": {
        "en": "Verifying and merging the six owner items; report published",
        "zh": "正在验证并合并六项改进；报告已发布"
      },
      "at": "2026-12-19T22:10:00Z"
    },
    "backend": {
      "working": false,
      "task": {
        "en": "Idle · last delivered trash_file_count and the update wiki pages (R-112, R-111)",
        "zh": "空闲 · 最近交付 trash_file_count 和更新相关 wiki 页（R-112、R-111）"
      },
      "at": "2026-12-19T22:10:00Z"
    },
    "frontend": {
      "working": false,
      "task": {
        "en": "Idle · last delivered the System Update and Administration pages and polish (R-111, R-112)",
        "zh": "空闲 · 最近交付系统更新页、管理页及打磨（R-111、R-112）"
      },
      "at": "2026-12-19T22:10:00Z"
    },
    "designer": {
      "working": false,
      "task": {
        "en": "Idle · design docs match the shipped pages (R-111, R-112)",
        "zh": "空闲 · 设计文档已与上线页面一致（R-111、R-112）"
      },
      "at": "2026-12-19T22:10:00Z"
    },
    "tester": {
      "working": true,
      "task": {
        "en": "Updating 35 browser e2e tests to the new pages and the .env map keys",
        "zh": "正在按新页面和 .env 地图密钥更新 35 项浏览器 e2e 测试"
      },
      "at": "2026-12-19T22:10:00Z"
    }
  },
  "checks": [
    {
      "name": {
        "en": "Release",
        "zh": "发布"
      },
      "state": "warn",
      "detail": {
        "en": "v0.4.0-rc.2 published (all three packages); rc.3 due (8 requirements) but waits for a green browser e2e",
        "zh": "v0.4.0-rc.2 已发布（三个平台齐全）；应打 rc.3（8 项需求），但需等浏览器 e2e 通过"
      }
    },
    {
      "name": {
        "en": "Backend tests",
        "zh": "后端测试"
      },
      "state": "ok",
      "detail": {
        "en": "464 passed (357 + 85 + 15 + 7), clippy no warnings, 2026-12-20",
        "zh": "464 项通过（357 + 85 + 15 + 7），clippy 无警告，2026-12-20"
      }
    },
    {
      "name": {
        "en": "Web app tests",
        "zh": "网页应用测试"
      },
      "state": "ok",
      "detail": {
        "en": "468 passed in 57 files, build ok, 2026-12-20",
        "zh": "57 个文件 468 项通过，构建成功，2026-12-20"
      }
    },
    {
      "name": {
        "en": "OTA, install, drive e2e",
        "zh": "更新、安装、硬盘 e2e"
      },
      "state": "ok",
      "detail": {
        "en": "e2e_update 100/100 (fixed, B-015), e2e_install 416/416, e2e_drive_setup 126/126, 2026-12-20",
        "zh": "e2e_update 100/100（已修复 B-015）、e2e_install 416/416、e2e_drive_setup 126/126，2026-12-20"
      }
    },
    {
      "name": {
        "en": "Browser e2e",
        "zh": "浏览器 e2e"
      },
      "state": "warn",
      "detail": {
        "en": "187 of 222 pass; 35 old tests still use the removed maps.env and the old Administration page; tester updating",
        "zh": "222 项中 187 项通过；35 项旧测试仍使用已删除的 maps.env 和旧管理页；测试员正在更新"
      }
    }
  ]
}
```
