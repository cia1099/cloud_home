# B-025 and B-027 layout review: the drive comes back, a tab is shown again

**Verdict: changes needed** (2027-01-01, build of merge 9f59113; 1 blocks, 4 polish). The return itself is calm and a tab shown again does not change by a pixel. One group on the Devices page does not come back with the rest and then says something untrue.

**Covered:** drive missing and offline on `/files`, a folder three levels deep, `/photos`, `/photos/albums`, `/settings/devices`, `/settings/chat`. Chromium and WebKit at 1280 and 390 px in English and 简体中文, light; Chromium 1280 繁體中文 dark, Chromium 390 English dark, WebKit 390 简体中文 dark, Chromium 800 and WebKit 1680 English light. The return on all six pages: Chromium 1280 and 390 English, WebKit 1280 and 390 简体中文, recorded frame by frame. The hidden tab in both engines at 1280 and 390.
**Made up:** the drive is a renamed data folder; the linked chat (`/me/chat`) is answered by the browser, but its 503 is the real server's; hidden is set by script, as in `many_tabs.test.ts`.
**Not covered:** a real unplugged disk, a real background tab, Safari itself, real mouse clicks in WebKit (sent as events), a slow network, a screen reader, 200 % text, other pages with `LoadError` (Trash, Shared, Storage, share page).

## Findings

| Id | Severity | Where | Seen | Expected |
|---|---|---|---|---|
| DR-1 | **blocks** | `/settings/devices`, 1280 Chromium and 390 WebKit, account with a linked chat. Open the page while the drive is gone, plug it in | The sessions return, *Approve New Devices* does not. 12 s later it still says "Without a connected chat, new sign-ins only appear here." and "Connect a chat app first, so you can always approve.", and the switch is locked. After loading the page anew: "New sign-ins are sent to your chat.", switch usable. While the drive is gone the same untrue sentences stand under the state | `chat-security-spec.md`, Devices, *States*: the group is absent until the chat apps are known, and loads with the sessions. `ApproveSection` has its own `useRemote` that nothing loads again; drawing it only when the sessions are there is enough for the return, its own loading and error need the same rule |
| DR-2 | polish | `/settings/chat`, all sizes, drive missing and offline | Red warning tile, "Couldn’t load your chat apps", "The drive is not connected. Plug it back in and try again." The five other pages show the amber drive tile (offline: grey) and "… will pick up where it left off". The page now returns by itself, so "try again" is no longer right | `LoadError` for `DRIVE_UNAVAILABLE` and `NETWORK`; the own title for other errors. **Gap in my spec**, now in `chat-apps-spec.md` 3 |
| DR-3 | polish | Files, a folder and Albums against Photos | Tile at y 120 on Files and Albums, 300 on Photos (1280 x 800); 173 and 121 against 321 (390 x 844) | One position: the middle of the space under the toolbar, as Photos does (`margin-block: auto`). For all states of Files and Albums, not only this one |
| DR-4 | polish | 1280, 繁體中文 (drive missing); 390, 简体中文, Chat Apps (offline) | The last line is one character: "續。", "试。" | `text-wrap: balance` on `.state p` |
| DR-5 | polish | All six pages, 1280, focus on *Try Again* when the drive returns | `document.activeElement` is `body` | Focus to `#content`, only if it was inside the state (`app-spec.md` 8) |

DR-2 to DR-5 were there before this change. So was DR-1 with *Try Again*, but now the page promises to return by itself.

## Judged and good

| What | Measured |
|---|---|
| Files with the shared `LoadError` | Same component, tile, texts, order and button as the copy it replaces (compared in the code of 123db36). Tile 96 x 96, title 24 px, button 36 high (44 on the phone) |
| Centring | Middle of the content area to 0 px on all six pages, every size and engine; no sideways scrolling |
| While waiting | 12 s with two or more rounds of asking: no frame changed |
| The return | State to content in one frame, or with 1 to 3 frames of skeleton on Photos and Albums (17 to 55 ms). Toolbar, title and sidebar do not move, no "Reconnecting" strip |
| Crumbs | "Files > …" becomes "Files > … > Lake week with the grandparents" 22 to 62 ms after the list, the same bar height; phone: the folder's name with the back button |
| Tab hidden and shown again | No recorded change and identical pictures: a list scrolled to 700 with a selection, photos scrolled with a selection, lightbox, Move dialog, album menu, *New Album* with typed text and cursor, Devices, Chat Apps, a folder |
| Something was added meanwhile | One new folder above the visible part: the scroll position (700) and both selected items stay, the tiles in view move on by one place, as with any live change |

## Against Apple's guidelines (apple-design)

- `writing.md` › Best practices, "Write clear error messages": DR-1 and DR-2 fail it, the shared state passes: what happened, that the files are safe, what to do.
- `writing.md`, "Consistency builds familiarity": the reason for DR-2 and DR-3.
- `loading.md` › Best practices, "Show something as soon as possible", and `feedback.md`, "Consider integrating status feedback into your interface": met; no alert, no toast, the page itself changes.
- Changed because of the review: three specs (`app-spec.md` 8, `chat-apps-spec.md` 3, `chat-security-spec.md` Devices). No question for the owner.

Pictures: `design/.scratch/b025/` (not in the repo): `return-1280-en-1-gone.jpg`, `return-1280-en-2-back.jpg`, `return-390-zh-Hans-1-gone.jpg`, `return-390-zh-Hans-2-back.jpg`; for DR-1 `finding-DR-1-1280.jpg` and `finding-DR-1-390.jpg`.
