# Chat apps: Telegram and LINE side by side (R-068)

Mockup: `design/mockups/line-link/index.html` (static, no network; the folder keeps its name so existing links work). Open it with `open design/mockups/line-link/index.html`. The top bar switches English / 简体中文 / 繁體中文, Light / Dark, Desktop (1080 x 700 frame) / Phone (390 x 790 frame) and the **box scenario** (a drop-down: No app set up, One app, Two apps one linked, Two apps both linked, Telegram paused LINE works, LINE turned off on the box, All links unreachable). The pills jump to every screen. URL form: `index.html?lang=zh-Hant&theme=dark&dev=phone&sc=paused#a-ok`. Everything in the frame is clickable (Connect, Unlink with its alert, the Approve New Devices switch, Pair an Administrator, Unpair, Remove Chat Link, backdrop and Esc close). Strings: the object `K` in the mockup, mirrored in `design/glossary.md` table L. The QR is a **non-scannable placeholder**; production draws it in the browser from the link (no network, as R-091).

**Thesis.** A box runs every chat app that has keys, all at once, and a person simply has *chats*. Settings lists each app that is on as one card with one verb (Connect or Unlink); a message goes to every chat the person linked, and whichever chat answers first wins while the others quietly update. The administrator sees one block per app, each with its own health, so "Telegram is paused, LINE works" is a state of a card and never of the whole box. The memorable object is the **answered-once message**: the same sign-in request in two chats, one tap, and the other chat shows "Approved in LINE" at once.

## 1. The model

Source: `SPEC.md` R-068. An app is **on** when its keys are set (`CHAT_TELEGRAM_BOT_TOKEN`; LINE `CHAT_LINE_CHANNEL_ACCESS_TOKEN`, `CHAT_LINE_RELAY_URL`, `CHAT_LINE_RELAY_KEY`). Any number of apps run together (today two; a third adds one more card and one more row, nothing else changes). One link per (account, app); a person may link both. Every message (approval with its 4-digit code, reset link, reminder, alert) goes to **every linked chat**. The UI never mentions keys or the relay. The Chat apps page lists an app when it is on, or when the person still has a link to an app that was turned off (the row then says so).

| | Telegram (R-091) | LINE (R-068) |
|---|---|---|
| Steps | 1: scan, tap Start (the code rides in the link) | 1: add Cloud Home as a friend; 2: send the code as a message |
| QR encodes | `https://t.me/<bot>?start=<code>` (secret, expires) | `https://line.me/R/ti/p/<@basic-id>` (public and permanent: only adds the friend; the code is never in the QR) |
| Phone button | **Open Telegram** | **Add as Friend** and **Send Code in LINE** (`https://line.me/R/oaMessage/<@basic-id>/?<url-encoded code>`) |
| What the person types | nothing | the 8-character code (also accepted by hand) |
| Agent noun | bot / 机器人 / 機器人 | Official Account / 官方账号 / 官方帳號 |
| Chat kind | private chat | one-to-one chat; groups and rooms are ignored |
| Admin pairing | `/pair <code>` | the same text in the one-to-one chat |
| Free allowance | none | 200 messages a month (section 7) |
| Can edit a delivered message | yes | **no** (section 5, Q-R068-designer-4) |

The chat tile is a generic speech bubble on the accent-blue tile for every app. No logo and no brand colour is copied; the app is named in text, so adding a third app needs no new artwork.

## 2. States of the box (the scenario drop-down)

Every state is drawn for phone and desktop, light and dark, in English and 简体中文 (and 繁體中文; the sweep covers all three).

| Scenario | Settings cell sub-line | Chat Apps page (member) | Administration, Chat Apps |
|---|---|---|---|
| **No app set up** (empty) | "Not set up on this Cloud Home" | grey tile, "Chat is not set up", "The owner needs to set up a chat app (Telegram or LINE)... nothing is needed from you." No cards, no switch. | grey tile "No chat app is set up", the sentence "Set up Telegram or LINE... Both can run at the same time." and **Open Setup Help** |
| **One app** | "Connected: Telegram" | one card (Telegram, Connected, **Unlink**), the Approve New Devices switch, the list of what chat is for | one app block, Chat links list with one row per person |
| **Two apps, one linked** | "Connected: Telegram" | Telegram card (Connected) and LINE card (Not connected, **Connect**) | two app blocks |
| **Two apps, both linked** | "Connected: Telegram and LINE" | two cards, each with **Unlink** | two app blocks; each person shows both links |
| **One paused** (Telegram token rejected, LINE fine) | "Connected: Telegram and LINE" | Telegram card chip *Paused* (amber) with "Telegram is paused... Your other chat apps still get every message." LINE card normal | Telegram block: red callout (rejected token, what to do, "Your other chat apps keep working."), **Open Setup Help**, **Check Now**, chip *Paused*, members connected 0; LINE block: chip *Working* |
| **One off** (LINE keys removed, member still linked) | "Connected: Telegram and LINE" | LINE card chip *Off*, text "LINE is turned off on this Cloud Home... Your link is kept and works again if the owner turns it back on." **Unlink** stays (a stale link can be removed); no Connect | LINE block: grey chip *Off*, note "No keys are set for LINE... The 2 links people made are kept..."; no quota card, no pairing; Chat links rows say *Off* and keep **Remove Chat Link** |
| **All links unreachable** (R-119) | "Connected: Telegram and LINE" | amber notice above the cards "Cloud Home can't reach you in any chat app" + "Approve New Devices is on, so new devices can't sign in until this is fixed."; each card chip *Can't reach* with the app-specific cause (blocked bot, removed Official Account); no link is removed, approval stays on | per app amber callout "Some chats can't be reached" naming people; *Can't reach* chips on person rows |

Plus the common states: **Loading** (two skeleton cards with the final footprint), **Error** ("Couldn't load your chat apps", *Try Again*; a missing drive and an offline page with nothing loaded use the shared `LoadError` state instead, as on every page), and **Offline** (the app-wide offline strip; Connect, Unlink and the switch are disabled and the strip says why; reading stays possible).

Rules shared by all scenarios: the unreachable state is never shown as unlinked (R-119: do not unlink, do not turn off approval); a paused or off app never hides the other apps; the member page never shows a key, a token or a relay.

## 3. Settings: Chat Apps (member)

Route `/settings/chat`, in the Security group. The cell is **Chat Apps** (聊天应用 / 通訊軟體) with a sub-line that names what is connected ("Connected: Telegram and LINE", built with `Intl.ListFormat`), or the old invitation "Get reset links and sign-in alerts in a chat" when nothing is linked.

The page: title, the lead ("Cloud Home sends every message to each chat app you connect. Answer in any one of them; the others update."), then **one card per app** in a fixed order (Telegram, LINE; a third app appends):

- header row: bubble tile, app name (17 px, 600), sub-line (masked name and "Connected Dec 8, 2026", or "Official Account @cloudhome" / "Bot @name" when not linked), chip on the right (*Connected* green with check, *Not connected* grey, *Paused* amber, *Can't reach* amber, *Off* grey; icon and word, never colour alone);
- when linked: the agent line ("Chat with Cloud Home (@cloudhome)" for LINE, "Private chat with @bot" for Telegram);
- state text if any (paused, off, unreachable), one sentence;
- one action: **Connect** (primary) or **Unlink** (red tint). On a phone the button is full width, 44 px.

Below the cards: the **Approve New Devices** switch row ("Stays on while at least one chat app is connected."; with no link the switch is dimmed and says "Connect a chat app first, so you can always approve."), and the three things chat is for.

**Connect** opens the app's connect page with a back button "Chat Apps". LINE: the two-step page (section 4). Telegram: one step. When the box learns the link (SSE `chat.linked`) the page returns to Chat Apps with the toast "LINE connected"; the other cards are untouched.

**Unlink** is an alert, because only a new code undoes it. Title "Unlink LINE?"; when another app stays: "You will stop getting messages in LINE. Telegram stays connected."; when it is the last: "This is your last chat app. You will stop getting reset links and sign-in alerts, and “Approve New Devices” will be turned off."; one more line saying the bot or Official Account stays in the person's chat list; buttons *Unlink* (destructive fill, top) and *Cancel*. Afterwards the card flips to Not connected and the toast says "LINE unlinked". Unlinking one app never touches the others or the switch while a link remains.

## 4. Connect pages

**LINE** (unchanged from the approved design): lead; card 1 *Add Cloud Home as a friend* (QR 196 px on a white tile, always white, plus **Open LINE on This Computer**; on a phone the primary **Add as Friend** and a text button **Show QR Code for Another Device**); card 2 *Send the code in the chat* (the code as `K7QX 92MD`, 26 px mono, 44 px **Copy Code**, "Valid for 9:41" with `role=timer`, **Get New Code**; on a phone **Send Code in LINE** with the hint). Both buttons are always enabled (rule 2). States: QR, Friend added (only if the backend reports the follow event; gap 2), Waiting (only after the person taps Send Code or copies; stops when the page is left, hidden or the code expires), Code expired (code struck through, *Get New Code* the only action), Chat in use (red callout: one LINE account belongs to one Cloud Home account), Loading, Error.

**Telegram** (R-091, restated so both apps read the same): lead; one card *Open the bot and tap Start* (QR and **Open Telegram on This Computer**; phone **Open Telegram** and **Show QR Code for Another Device**); Waiting ("Waiting for you to tap Start in Telegram…"); **Can't scan?** with the bot name. The code rides in the link, so there is nothing to type. Telegram wording in table I of the glossary wins where it differs from this mockup.

In the mockup a small "Mockup: simulate connected" button ends the wait; production reacts to SSE.

## 5. Messages in the chats, and the answered-once rule

Every message is sent to every linked chat, so a sign-in request reaches the person in Telegram **and** LINE. The request does **not** contain the 4-digit code (R-103a): it says "Someone is signing in to Cloud Home from a new device: {device}, {ip}, {time}. Nothing happens until you tap Approve. The request expires in {minutes} minutes." (exact strings in `src/chat/text.rs`, glossary `ms.req`). Only after **Approve**, the chat that approved gets a second message: "Approved. Type this code on the new device to finish signing in: 4821 ... It works for {minutes} minutes. Never share it with anyone." (`ms.code`). The other chats never see the code. **Approve** and **Decline** carry the labels of glossary table I10 (zh-Hant uses 批准, as the product text does).

**The first answer wins.** A button answered in one chat settles the request. The other chats' copies change at once to show the outcome and stop working (rule 4, show what happened; nothing is asked twice):

- **Telegram copy**: edited in place. The text stays, the buttons disappear, and an outcome line is added: "Approved in LINE · 14:05" (green) or "Declined in LINE · 14:05" (red) with an "edited" mark.
- **LINE copy**: LINE cannot edit a delivered message (Messaging API). The design therefore draws the equivalent: the old message stays, one short follow-up message is sent below it, "Approved in Telegram · 14:05" or "Declined in Telegram · 14:05" (Q-R068-designer-4 default), and a later tap on the old buttons is answered with "Already approved in Telegram at 14:05. Nothing more to do." (a reply, so it costs nothing). If LINE ever allows editing, only the rendering changes; the data (who answered, when, what) is the same. Whether the follow-up costs one of the 200 messages is Q-R068-designer-4 (default: yes, it is inside the reserve for approvals).
- The winner's chat shows the code message after Approve (and, on Telegram, the edited request with the outcome line); a decline issues no code. The device waiting for approval and the Devices list update through SSE, as today.

The mockup page **Chat messages** draws the request in both apps, then the outcome for "approved in LINE" (code message in LINE, outcome line in Telegram) and, on the second pill, "approved in Telegram", each followed by the declined case, plus the late tap, the member connecting, administrator pairing and the quota heads-up. Wrong or expired codes get a reply ("That code didn't work..."), text not shaped like a code is ignored, strangers get silence, as in the earlier design.

Backend gaps this needs are listed in section 11.

## 6. Administration: Chat Apps group

One **block per app** that is on (or that still has links, when it was turned off), under the heading "Chat Apps", **after the member groups** (order of the page: Storage, New Accounts, Waiting for Approval, Members, Rejected and Deleted, Chat Apps; R-125 review: a person who waits comes before the state of a service). Each block:

1. optional red **credentials callout** (only this app): "Telegram rejected the bot token. Telegram is paused. Cloud Home checks again every 15 minutes... Create a new token with BotFather... Your other chat apps keep working." + **Open Setup Help**, **Check Now**;
2. optional amber **unreachable callout** "Some chats can't be reached" naming people for this app;
3. a list: **status cell** (bubble tile, app name, "Official Account @cloudhome" / "Bot @name" and "Last checked 14:05", chip *Working* or *Paused*, **Check Now**); **Members connected** "3 of 5"; **Members who can't be reached** (count, names in the sub-line);
4. LINE only: the **Monthly LINE Messages** card (section 7). No quota card for Telegram or any other app;
5. **Administrators in chat · {app}** for this app (name, masked name, "..." button that opens Unpair), the cell **Pair an Administrator** for this app, and the note "Administrators get approval requests and new-account alerts here.";
6. an **off** app collapses to the status cell with the grey chip *Off* and one sentence ("No keys are set for LINE... The 2 links people made are kept and work again when the app is turned on."); no quota, no pairing.

After the app blocks, **Chat links**: one list per person, with one row per app they linked (app name, state, and a text button **Remove Chat Link** labelled with the person and the app for screen readers). Removing asks "Remove the LINE link for Mei Chen?" and says what stays ("Other chat apps are not affected. “Approve New Devices” is turned off only if this was their last link."). Removing one link never disturbs the other. This is the way out for someone locked out (for example when the LINE quota is used up).

**Pair an Administrator** is per app (a dialog on desktop, a bottom sheet on a phone): the title carries the app ("Pair an Administrator · LINE"), step 1 opens the app (QR or **Add as Friend** / **Open Telegram**), step 2 shows the real text `/pair K7QX92MD` with **Copy Message**, "Valid for 9:41", and on a phone **Send Pairing Message in LINE**. "Only the person who sends the code is paired." Blue "Waiting for the message…". When paired, the dialog closes and the toast "Ming Li is paired" confirms. Closing before pairing loses nothing (the code expires), so no confirmation (rule 3). **Unpair** is an alert: "Unpair Mei Chen? Mei Chen stops getting approval requests in LINE." Unpairing in LINE does not touch the same person's Telegram pairing.

## 7. LINE monthly quota card

Unchanged by the multi-app model, still LINE only, inside the LINE block. Free plan 200 messages a month; answers to a person's own message are free; messages Cloud Home starts count (and with two apps, a message sent to both Telegram and LINE counts once, for LINE). Anatomy: title and chip; "164 of 200 used" in 28 px and "36 left"; a 12 px meter with a tick at the reserve (90 percent); "Resets on Jan 1, 2027" and "Updated 14:05"; the free-plan sentence; the disclosure **What happens when they run out**.

| State | Chip | Callout | Meter |
|---|---|---|---|
| Enough left (0 to 159) | green "Enough left" with check | none | green |
| Running low (160 to 199) | amber "Running low" with warning icon | amber, "At 180, Cloud Home pauses reminders and sign-in alerts to keep the last messages for approvals and reset links." | amber |
| Used up (200) | red "Used up" | red: "LINE delivers nothing more until {date}. Approval requests and reset links can't be sent..." | red |
| Usage unavailable | grey "Unknown" | "LINE usage unavailable... Sending is not affected." + **Check Now** | none |
| No monthly limit (paid plan) | green "No monthly limit" | the number sent this month | none |

With two apps one new sentence matters: when LINE is used up, the member's other chats (Telegram) still get everything, so a sign-in request is not lost; the disclosure's last line ("If someone is locked out, use Remove Chat Link") is for people with LINE as their only chat. Thresholds are defaults: Q-R068-designer-1 and 2. Every state has a chip with icon and word, text figures and `role="meter"` with a label.

## 8. Copy and wording

All strings in en, zh-Hans and zh-Hant (Taiwan): `design/glossary.md` table L (L1 terms, L2 strings). Longest strings checked in all three languages on both sizes (`ap.paused_x`, `ap.unl_last`, `ad.rm_x`, `ms.note_line`, `q.out_x`, `nt.cred_fix.line`); all wrap (`overflow-wrap:anywhere`), nothing is truncated. The sweep (section 12) covers 7 scenarios x 20 screens x 3 languages x light/dark x desktop/phone.

- The generic noun is **chat app** (聊天应用; Taiwan 通訊軟體, the everyday word for LINE and Telegram, not 應用程式). The app name is always a Latin name in text.
- **Unlink** (解除连接 / 解除連接) is the member's verb for the whole row; the old "Disconnect" button is gone. **Unpair** (取消配对 / 取消配對) stays the administrator's verb for an administrator's identity in a chat. **Remove Chat Link** (移除聊天连接 / 移除聊天連接) stays the administrator's verb for a member.
- The agent noun is keyed by app (`ad.app_sub.line`, `.tg`, `nt.unr_x.line`, `.tg`, `nt.cred_fix.*`): Official Account for LINE, bot for Telegram. Not swappable blindly.
- Taiwan wording is its own text, not converted: 加入好友 (not 添加), 封鎖 (not 屏蔽), 權杖 (not 令牌), 官方帳號, 訊息 (not 消息), 傳送 (not 发送), 核准 (not 批准), 驗證碼, 解除連接.

## 9. Intuitive-interaction rules applied

1. **Direct manipulation**: the code, the bot or Official Account ID and the pairing message are selectable text; the QR is the gesture from computer to phone; the Unpair "..." and Remove Chat Link sit on the row they affect; the switch is a real switch in its row.
2. **Global actions never hide**: *Connect* is on every app that is not linked (also when another app is linked); *Add as Friend* and *Send Code in LINE* stay enabled so a person who is already a friend never waits for a signal; *Pair an Administrator* is a permanent cell per app. *New Folder* and *Upload* do not appear on these screens.
3. **Click away**: backdrop closes the pairing dialog and the three alerts; Esc closes the top layer; dialogs keep 24 px margin on desktop; closing the pairing dialog loses nothing, so no confirmation.
4. **Show what will happen**: Unlink and Remove Chat Link name the consequence and say what stays; the answered-once rule updates the other chat at once and says where the answer came from; the meter says what the allowance protects before it runs out. Unlink, Remove and Unpair keep a confirmation because only a new code undoes them (R-091's choice).
5. **Nothing runs out of sight**: the wait is a visible callout; listening stops when the page is left, hidden or the code expires; countdowns are visible text; toasts self-dismiss after 4.5 s.
6. **Same gesture, same meaning**: the same card, chip, alert and verbs for every app; a third app uses the same card; "Can't reach" is the same chip on the member page and in Administration.
7. **Keyboard and touch**: every control is a real button, link or switch; 44 px targets on phone (the switch has an extended hit area, about 65 x 45); row buttons carry labels with person and app; no gesture-only path.
8. **Selection model**: not applicable (no selectable item list).

## 10. Responsive, accessibility, motion

- Desktop (1100 and up): sidebar and a 640 px column; the cards are one column; in the message page the two apps sit side by side. Tablet (700 to 1099): rail, same column. Phone (under 700): card buttons are full width, the QR is replaced by buttons, dialogs are bottom sheets, alerts stay centred cards, dialog buttons stack with the primary on top, the two chat columns stack.
- **Contrast (computed from the tokens)**: secondary text 5.07:1 on surface (light); warning `#8a4b00` on `#fff3df` 6.20:1; error `#ff8a7a` on `#452323` 6.04:1 (dark); warning `#ffc971` on `#33260f` 9.72:1; the green status line in a bubble `#1b7339` on the `#e9e9eb` bubble 4.87:1 (light) and `#4cd77a` on `#2c2c2e` 7.50:1 (dark); meter fills against the track: green 5.01, amber 5.77, red 4.90 (light), 6.11, 7.48, 4.95 (dark); primary button white on `#0071e3` 4.70:1; QR `#1d1d1f` on white 16.8:1.
- **Colour is never the only carrier**: every state is a chip with an icon and a word plus a sentence; the paused app also shows members connected 0.
- **Focus**: 3 px `--focus` ring with 2 px offset; the QR has a text alternative; the code has an `aria-label` spelling the characters; `role=timer` `aria-live=off` for countdowns; `role=meter` for the allowance; `role=switch` for Approve New Devices; `role=alert` for red, `role=status` for the rest; each app card is a `section` labelled with the app name so a screen reader can jump card to card.
- **Reduced motion**: the dialog spring, the switch spring and the meter fill (280 ms) are replaced by a content swap.
- Dark mode: the QR tile stays white; every colour is a token from `system.md`. Text size: 17 px controls, 13 px footnotes, nothing under 11 px; cards stack at the largest size.

## 11. API data assumed and backend gaps

Assumed (R-091, R-117, `spec/admin_chat.md`): `GET /me/chat`, `POST /me/chat/link-code`, `DELETE /me/chat`, `POST /admin/chat/pairing`, `GET /admin/chat`, SSE `chat.linked`. **What the multi-app model needs:**

1. `GET /me/chat` returns a list: `apps: [{app: "telegram"|"line"|…, enabled, agent_name, agent_id, linked, masked_name, linked_at, health: "ok"|"credentials_rejected"|"recipient_unreachable"}]` in a stable order. `enabled=false` with `linked=true` is the "off" row; the page never shows an app with `enabled=false` and `linked=false`. The member's overall "can approve" state is `any linked`; `approve_new_devices` stays as is and is forced on while `any linked`.
2. `POST /me/chat/link-code` and `DELETE /me/chat` take the app (`{app}` or `/me/chat/:app`); an unlink of the last link turns approval off (the alert says so); unlinking while another link exists leaves approval alone.
3. LINE link responses carry `friend_link` (QR) and `send_link` (prefilled `oaMessage`); optional `stage: "awaiting_friend"|"awaiting_code"` from the relay's follow event for *Friend added* (the design works without it); Telegram carries the `t.me` start link.
4. `GET /admin/chat` returns per app `{app, enabled, health, last_checked_at, agent_name, agent_id, admins: [{id, display, masked_name, reachable}], members_connected, members_total, unreachable: [names], links_kept}`; LINE adds `quota: {state: "known"|"unavailable"|"unlimited", limit, used, resets_at, reserve_at, updated_at}`. Quota is read by the box, never by the page.
5. `POST /admin/chat/pairing` takes the app, is callable from an unlocked Administration page, and an SSE event `chat.admin_paired` (with app and masked name) closes the dialog. Unpair: `DELETE /admin/chat/admins/:id` with the app.
6. Remove Chat Link per app: `DELETE /admin/accounts/:id/chat/:app` (the existing account action gets the app); an account list returns each person's links per app.
7. **Answered-once**: the box keeps the sent message of every request per chat (message id) so that on the first answer it can edit the Telegram copies (`editMessageText` with the outcome and no buttons), send the follow-up to LINE, answer a late tap with the "Already approved" reply, and refuse the second answer on the server (the decision is single-use; the second tap must not approve or decline anything). The outcome text needs the app and the time of the winning answer. SSE updates the waiting device and the Devices list.
8. Chat messages go to every linked chat; a failure in one chat (paused app, blocked recipient, used-up quota) must not stop the others.
9. The existing UI strings that say "Telegram" become `{app}` strings (table L shows the wording); `error.CHAT_UNAVAILABLE` and `chat.off_x` need per-app variants; the keys `st.cell_tg*`, `ln.disc*` (button, title, text, toast) and `ln.off_*` of the earlier one-app design are retired in favour of `ap.*`.

## 12. Apple-design review

Skill `apple-design`, applied to the finished mockup and this spec. Pages used: the always-load set plus `lists-and-tables.md`, `toggles.md`, `alerts.md`, `modality.md`, `settings.md`, `notifications.md`, `writing.md` (read for the review; rules cited from their headings as in the earlier review).

- **Thesis check.** Purpose: one page where a person decides which chats Cloud Home may use. Familiarity: a settings list of cards, one verb per card, a real switch. Simplicity: one action per card; the model's complexity (keys, relay, paused versus off) is turned into a chip and one sentence per state. Remembered by: the answered-once message. Nothing is decorative.
- **Changed after the review: state in words on the card, not in a banner.** A first sketch put a single box-level banner ("Telegram is paused") above the list. `writing.md` and `feedback.md` ask for feedback where the thing is; the banner is replaced by a chip and one sentence on the card that is affected, and a box-level notice exists only when every link is unreachable (R-119), because that state concerns the person, not one app.
- **Changed after the review: Disconnect became Unlink.** With several cards a verb that says "this one" is clearer than "Disconnect" (which reads like the whole feature). The alert names what stays ("Telegram stays connected") so the person never wonders whether the other app is affected (`alerts.md`: say what will happen, provide a safe Cancel).
- **Changed after the review: the switch.** `toggles.md`: a switch lives in a list row and says what it controls; when it cannot be turned on the reason is written beside it (not only a tooltip). Approve New Devices is dimmed with its reason when no link exists and says "Stays on while at least one chat app is connected" otherwise.
- **Changed after the review: colour is not the only carrier** (`color.md`: avoid relying solely on color; `accessibility.md`): every card state and the quota meter carry icon plus word plus text figures; the meter tick is labelled; the paused app also reads "0 of 5".
- **Decided, not changed (judgment):** the card order is fixed (Telegram then LINE) rather than "linked first", so a card does not jump when it is linked or unlinked (`lists-and-tables.md`: keep a stable order). The answered-once edit is a product decision the owner made; the design only makes the outcome visible in every chat and names who answered.
- **Trade-off named (platform limit).** LINE cannot edit a delivered message, so its copy gets a follow-up and a reply to late taps. The default spends one message of the allowance per approval from the reserve; the owner may prefer the free reply only (Q-R068-designer-4).
- **Passed.** Alert titles short with a consequence line and a safe Cancel; one primary per state; light and dark use tokens only; notices say what happened and what to do in one sentence, without apology; 44 px targets on the phone except the switch (extended hit area).
- **Limits.** An automated sweep over 7 scenarios x 20 screens x 3 languages x light and dark x desktop and phone (1,680 combinations) found no JavaScript error, no missing string, no overflow outside the frame, and no phone target under 44 px other than the switch. **I could not view rendered screenshots in this session** (image reads were refused), so spacing rhythm, the look of the two cards side by side in dark mode and the green outcome line in the bubbles are not eyeballed; a person should look once. Contrast figures come from the token values, not pixels.

**Narrow rows (phone, 390 px).** Rows that carry a chip and an action (status cell with *Working* / *Paused* and **Check Now**, Administrators in chat, Chat links with **Remove Chat Link**, and the app card's chip) put the chip and the action on their own line under the name, aligned with the text, 44 px targets. Names, bot ids and dates stay on one line and ellipsize; words never break mid-word in these rows.
