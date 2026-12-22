# LINE as the chat provider (R-068)

Mockup: `design/mockups/line-link/index.html` (static, no network). Open it with `open design/mockups/line-link/index.html`. The top bar switches English / 简体中文 / 繁體中文, Light / Dark, Desktop (1080 x 700 frame) / Phone (390 x 790 frame) and the **provider** (LINE / Telegram, to show that the same screens and notices read correctly for both). The pills jump to every screen and state. URL form: `index.html?lang=zh-Hant&theme=dark&dev=phone&prov=line#a-warn`. Everything in the frame is clickable (Add as Friend, Send Code, Copy, Disconnect with its alert and Undo-free toast, Pair an Administrator, Unpair, backdrop and Esc close). Strings: the object `K` in the mockup, mirrored in `design/glossary.md` table L. The QR in the mockup is a **non-scannable placeholder**; production draws it in the browser from the link (no network, as R-091).

**Thesis.** LINE is a different door into the same room. The member sees the same calm "connect a chat" page as for Telegram, with two honest steps instead of one (LINE has no start parameter: add the account, then send the code). The administrator sees one new fact that Telegram never had: a monthly allowance. It is shown as a plain meter with words, and the page says what Cloud Home will protect when it runs low. The memorable object is the **two-step card pair** (Add as friend, then Send the code) that works the same with a QR on a computer and with two buttons on a phone.

## 1. What stays the same and what changes

One chat app per box (`CHAT_PROVIDER=telegram|line`): a box shows either Telegram or LINE, never both, and the UI never shows a provider switch. The relay is invisible. Everything in `design/chat-security-spec.md` (R-091 to R-094) still holds; this file only says what LINE changes.

| | Telegram (R-091) | LINE (R-068) |
|---|---|---|
| Steps | 1: scan, tap Start (the code rides in the link) | 1: add Cloud Home as a friend; 2: send the code as a message |
| QR encodes | `https://t.me/<bot>?start=<code>` (secret, expires) | `https://line.me/R/ti/p/<@basic-id>` (public and permanent: it only adds the friend; the code is never in the QR) |
| Phone button | Open Telegram | **Add as Friend** and **Send Code in LINE** (`https://line.me/R/oaMessage/<@basic-id>/?<url-encoded code>`) |
| What the person types | nothing | the 8-character code (also accepted by hand) |
| Agent noun | bot / 机器人 / 機器人 | Official Account / 官方账号 / 官方帳號 |
| Chat kind | "private chat" | "one-to-one chat"; groups and rooms are ignored |
| Admin pairing | `/pair <code>` | the same text `/pair <code>` sent in the one-to-one chat |
| Free allowance | none | 200 messages a month: see section 6 |

The glyph for the chat tile is a generic speech bubble on the accent-blue tile for **both** providers. No LINE or Telegram logo, no brand colour is copied; the provider is named in text.

## 2. Settings → Connect LINE (member)

Route and place are unchanged (`/settings/chat`, Settings cell in the Security group). The cell reads **Connect LINE** with the sub-line "Get reset links and sign-in alerts in a chat" (Telegram keeps "private chat"); when connected the sub-line is "Connected: A••• L•••" (existing key).

**Not connected, desktop and tablet.** Page title "Connect LINE", the lead, then two cards:

1. *Add Cloud Home as a friend.* The sentence "Scan the code with your phone camera. LINE opens the Official Account. Tap Add." The QR (196 px, white tile with quiet zone, always white, also in dark mode) on the left; on the right a tinted **Open LINE on This Computer** button (the same friend link, for people who have LINE on this computer; `target=_blank`, `rel=noopener`).
2. *Send the code in the chat.* "Send just the code as a message. Upper or lower case both work." The code is shown as two groups of four (`K7QX 92MD`, 26 px mono, tracked) with a 44 px **Copy Code** icon button, "Valid for 9:41" (counting down, `role=timer`, `aria-live=off`) and a text button **Get New Code**. The code is selectable text, never in the image. Copying it is not the same as sending it, so the copy does not change the step.

Below the cards: the line "Use the one-to-one chat. Groups and rooms are ignored." and a grouped list **Can't scan?** with the Official Account ID (`@cloudhome`, copyable) and one sentence "Search for this ID in LINE and add it, or open the link."

**Not connected, phone.** A QR you cannot scan from the same screen is useless, so the cards become two big buttons:

1. *Add Cloud Home as a friend*: primary full-width **Add as Friend** (opens the friend link; LINE's own screen asks to Add). A text button **Show QR Code for Another Device** reveals the QR in place.
2. *Send the code in the chat*: the code card as above and a full-width **Send Code in LINE** (the prefilled `oaMessage` link) with the hint "Opens the chat with the code filled in. Tap Send in LINE." After step 1 is done, this button becomes primary and step 1 shows a green **Friend added** chip.

Both buttons are always enabled (rule 2: a global path never hides; the person may already be a friend). If the prefilled link does not fill the text on an old LINE version, the code card above it is the manual path (copy, paste, send).

**States** (pills in the mockup): QR (not connected); **Friend added** (only if the backend reports the follow event, section 12 gap 2; without it, the page never shows this state and both steps stay as above); **Waiting** (blue callout "Waiting for you to send the code in LINE…", shown only after the person taps *Send Code in LINE* or copies the code, never before; the page listens, nothing polls in the background and the wait stops when the page is left, hidden or the code expires); **Code expired** (code struck through and dimmed, amber callout, *Get New Code* is the only action; a code is never replaced unseen); **Chat in use** (red callout: a LINE account belongs to one Cloud Home account; the QR stays usable); **Connected**; **Chat unreachable** and **Chat paused** (section 4); **Not set up**; **Loading** (two skeleton cells with the final footprint); **Error** (common state, *Try Again*).

**Connected.** Same card as Telegram: green check tile, **masked name** `A••• L•••` (the server masks; the client never sees the full LINE display name), "Chat with Cloud Home (@cloudhome)", "Connected Dec 8, 2026", chip *Connected* (icon and word), the privacy line, the three things the chat is for, and **Disconnect** (red tint). Disconnect is an alert (it cannot be undone without scanning again): title "Disconnect LINE?", the consequence ("Approve New Devices" will be turned off), one more line "Cloud Home stays in your LINE friends. You can remove it there yourself.", buttons *Disconnect* (destructive fill, on top) and *Cancel*. Afterwards the page returns to the QR state with the toast "LINE disconnected".

## 3. Provider-neutral labels

The UI takes `provider` (`telegram` or `line`) and `agent` data from `GET /me/chat`. Rules for the copy:

- The **section title** is "Connect {provider}" (`Connect LINE`, `连接 LINE`, `連接 LINE`). The name is part of the string, never an icon.
- **Linked chat name**: the masked display name, then "Chat with {bot}" for LINE and "Private chat with {bot}" for Telegram (existing key `cs.chat.private_chat`). {bot} is the Official Account name and ID or the bot username.
- **Disconnect** stays "Disconnect / 断开连接 / 中斷連接" and its alert title carries the provider ("Disconnect LINE?").
- Anything that says "your Telegram chat" in the app today (Devices alert line, approval waiting screen, Remove Chat Link toast, "unlinked by administrator" notice) is already `{provider}`-able; the frontend passes `LINE` and the sentence stays correct in all three languages because every one of them names the app by its Latin name.
- The agent noun differs and is **not** a placeholder you can swap blindly: LINE says *Official Account* (官方账号 / 官方帳號), Telegram says *bot* (机器人 / 機器人). Both are keyed by provider (`ad.app_sub.line`, `.tg`, `nt.unr_x.line`, `.tg`).
- Taiwan wording is its own text, not converted: 加入好友 (not 添加), 封鎖 (not 屏蔽), 存取權杖 and 權杖 (not 令牌), 官方帳號, 訊息 (not 消息), 傳送 (not 发送), 核准 (not 批准). See glossary L1.

## 4. R-119 notices, provider-neutral (credentials rejected, chat unreachable)

Wording here follows the three kinds of R-119 and is meant to match whatever the frontend has already built for Telegram: where the frontend text differs from mine, **its wording wins** and the LINE variant should copy its sentence structure. Only the provider and the agent noun, the credential noun and the fix sentence change. The mockup shows both providers (provider switch in the top bar).

| Kind | Where | LINE copy (English) | Telegram counterpart |
|---|---|---|---|
| Credentials rejected | Administration, red callout above the Chat group | "LINE rejected the access token. Chat is paused. Cloud Home checks again every 15 minutes and resumes by itself once it works. Issue a new channel access token in the LINE Developers Console and enter it in Cloud Home's settings." + **Open Setup Help**, **Check Now**, "Last checked 14:05" | "Telegram rejected the bot token. ... Create a new token with BotFather ..." |
| Credentials rejected, member | Settings → Connect page, amber callout | "Chat is paused. Cloud Home can't send LINE messages right now. Your administrator can see why on the Administration page. Nothing is needed from you." | same sentence with Telegram |
| One recipient unreachable, member | Settings → Connect page, amber callout above the connected card; chip *Can't reach* instead of *Connected* | "Cloud Home can't reach you in LINE. You may have blocked or removed the Official Account. Add it again or unblock it, then send it any message. This notice goes away by itself." and, when approval is on, "“Approve New Devices” is on, so new devices can't sign in until this is fixed." + button **Open LINE** | "... You may have blocked the bot. Open it and tap Start, or reconnect. ..." |
| One recipient unreachable, admin | Administration, amber callout "Some chats can't be reached" naming people, and chip *Can't reach* on the person's row (also on a paired administrator's row) | "Ming Li blocked or removed the Official Account, so nothing is sent to them. It clears when they message it again." | "... blocked the bot ..." |
| Temporary failure (kind 2) | nothing | no notice: it heals by itself, as R-119 says; the *Working* chip stays | same |

Rules: the unlinked state is **not** shown as disconnected (R-119: do not unlink, do not turn off approval); the notices are `role=alert` for red and `role=status` for amber and blue; no token or secret text ever appears; the admin callout never says "the member did something wrong"; the page says what to do in one sentence and offers *Open Setup Help* (external link to the report site, as R-118) as the single button.

## 5. Administration page: Chat group and admin pairing

A **Chat** group is added to the Administration page (`design/admin-update-spec.md` section 3), above Members, once an administrator is signed in. It exists for both providers; LINE adds the quota card.

- **Status cell**: speech-bubble tile, "LINE", "Official Account @cloudhome" (Telegram: "Bot @name"), trailing chip **Working** (green, icon and word) or **Paused** (red) when credentials are rejected.
- **Members connected**: "2 of 5". Plain number, no meter (the meter is reserved for the allowance, so one colour means one thing).
- **Administrators in chat**: a cell list of paired administrators (name, masked name, a 44 px "…" button that opens Unpair with an alert), then the cell **Pair an Administrator** ("One-time code, valid for 10 minutes"), then the note "Administrators get approval requests and new-account alerts here."
- **Pair an Administrator** opens a dialog (a bottom sheet on a phone). Lead: "The person who will approve does this once, on their phone." Step 1: *Add Cloud Home as a friend in LINE.* (desktop: a 132 px QR; phone: **Add as Friend**). Step 2: *Send this message in the chat.* The message is real text, `/pair K7QX92MD` (the same text as Telegram, so `spec/admin_chat.md` pairing is unchanged), with **Copy Message**, "Valid for 9:41" and, on a phone, **Send Pairing Message in LINE** (the prefilled link). Below: "Only the person who sends the code is paired. Anyone else who writes to the account is ignored." (strangers get silence, as the spec says) and a blue "Waiting for the message…". When the box receives the message, the dialog closes by itself and the toast "Ming Li is paired" confirms; **Cancel** and **Done** close it at any time; closing before pairing invalidates nothing (the code simply expires), so no confirmation is needed (rule 3).
- **Unpair** is an alert (a new pairing needs the code again): "Unpair Mei Chen? Mei Chen stops getting approval requests in LINE. They can be paired again with a new code." *Unpair* destructive on top, *Cancel*.

## 6. LINE monthly quota on the Administration page

The box reads the usage from LINE and shows a **Monthly LINE Messages** card (LINE only; with Telegram the card does not exist). Free plan: 200 messages a month. Answers to a message a person sent to Cloud Home are free and do not count; messages Cloud Home starts (reminders, alerts, approval requests, reset links, the heads-up below) do.

Card anatomy: title row with a state chip; "164 of 200 used" in 28 px, "36 left" at the end; a 12 px meter with a tick at the reserve line (90 percent); a footer "Resets on Jan 1, 2027" and "Updated 14:05"; the plain sentence about the free plan; then a disclosure **What happens when they run out** (open by default when the state is not "enough left").

| State | Chip | Callout | Meter |
|---|---|---|---|
| Enough left (under 80 percent, 0 to 159) | green "Enough left" with check | none | green fill |
| Running low (160 to 199) | amber "Running low" with warning icon | amber "Running low on LINE messages: 164 of 200 used. At 180, Cloud Home pauses reminders and sign-in alerts to keep the last messages for approvals and reset links." | amber |
| Used up (200) | red "Used up" with warning icon | red "No LINE messages left this month: LINE delivers nothing more until {date}. Approval requests and reset links can't be sent, so new devices that need approval can't sign in. People already signed in are not affected." | red |
| Usage unavailable (cannot read LINE) | grey "Unknown" with info icon | "LINE usage unavailable. Cloud Home couldn't read this month's count from LINE. It tries again every hour. Sending is not affected." + **Check Now** | none |
| No monthly limit (paid plan) | green "No monthly limit" | none; the number sent this month and the line "Your LINE plan has no cap on messages." | none (a meter against nothing would lie) |

What happens when they run out (the disclosure, four lines, all in the three languages): (1) at 160 used, administrators in chat get one message; (2) at 180 used, reminders and sign-in alerts pause, approval requests and reset links keep going; (3) at 200 used, nothing more is sent until the date; (4) if someone is locked out, use **Remove Chat Link** on their account; a paid LINE plan raises the limit. "Remove Chat Link" is the existing Accounts action and turns approval off for that person (existing notice `chat.unlinked_by_admin`), so there is always a way in.

Not by colour alone: every state has a chip with an icon and a word, a number in text, a `role="meter"` with `aria-valuenow` and an `aria-label` that reads "Monthly LINE Messages: 164 of 200 used". Thresholds (80 percent warn, 90 percent reserve, 100 percent used up) are defaults; see Q-R068-designer-1 and 2.

## 7. Messages in the chat (what LINE users read)

The mockup page **Chat messages** shows them as bubbles in all three languages: the member sends the code and gets "Connected. This chat is now linked to {name} on Cloud Home. I will send reset links and sign-in alerts here."; a wrong or expired code from a member gets "That code didn't work. It may have expired. Get a new one in Settings." (a reply, so free; text that is not shaped like a code is ignored in silence); `/pair <code>` gets "Paired. You are now an administrator for Cloud Home. I will send approval requests here."; the quota heads-up to administrators ("Cloud Home has used 160 of 200 LINE messages this month. At 180, reminders and sign-in alerts pause. Approvals and reset links keep working. The count resets on Jan 1, 2027."). Approval and sign-in buttons use LINE's own quick-reply or button template with the same labels as Telegram (**Approve** / **Decline**, **Yes** / **No, Sign It Out**); labels come from table I10 of the glossary.

## 8. Copy

All strings in en, zh-Hans and zh-Hant (Taiwan): `design/glossary.md` table L (134 keys, with a terms table L1). Longest strings checked in all three languages on both sizes: `ln.ref_x`, `q.out_x`, `nt.cred_fix.line`, `nt.unr_x.line`, `q.b3`. All wrap (`overflow-wrap:anywhere`), nothing is truncated.

## 9. Intuitive-interaction rules applied

1. **Direct manipulation**: the code, the ID and the pairing message are selectable text; the QR is the gesture from computer to phone; the Unpair "…" sits on the row it affects.
2. **Global actions never hide**: *Add as Friend* and *Send Code in LINE* are both always enabled, so a person who is already a friend never has to wait for a "friend added" signal; *Pair an Administrator* is a permanent cell, not a state-dependent button. *New Folder* and *Upload* do not appear on these screens.
3. **Click away**: backdrop closes the pairing dialog and both alerts; Esc closes the top layer; the dialog keeps 24 px margin on desktop; closing the pairing dialog loses nothing (the code expires), so no extra confirmation.
4. **Show what will happen**: Disconnect and Unpair name the consequence ("Approve New Devices will be turned off", "stops getting approval requests"); the meter and the disclosure say what the allowance protects before it runs out; Disconnect and Unpair keep a confirmation because only a new code can undo them (this follows R-091's choice).
5. **Nothing runs out of sight**: the wait is a visible callout; polling stops when the page is left, hidden or the code expires; countdowns are visible text; toasts self-dismiss after 4.5 s; the pairing dialog stops listening when closed.
6. **Same gesture, same meaning**: the same card, chips, alerts, *Copy*, *Disconnect* and *Remove Chat Link* as Telegram; "Can't reach" uses the same chip in the member page and in Administration.
7. **Keyboard and touch**: every control is a real button or link; 44 px targets on the phone (checked in the sweep, section 12); the "…" menu and disclosure have 44 px rows; no gesture-only path.
8. **Selection model**: not applicable (no item list is selectable here).

## 10. Responsive, accessibility, motion

- Desktop (1100 and up): sidebar and a 640 px column; the Connect page uses the QR and the friend button side by side in step 1. Tablet (700 to 1099): rail, same column. Phone (under 700): the QR is replaced by two buttons, dialogs are bottom sheets, alerts stay centred cards, dialog buttons stack with the primary on top.
- **Contrast (computed from the tokens)**: secondary text 5.07:1 on surface (light); warning text `#8a4b00` on `#fff3df` 6.20:1, error `#ff8a7a` on `#452323` 6.04:1 (dark), warning `#ffc971` on `#33260f` 9.72:1; meter fills against the track (non-text 3:1 needed): green 5.01, amber 5.77, red 4.90 on `#ececf0` (light); green 6.11, amber 7.48, red 4.95 on `#3a3a3c` (dark). Code text `#1d1d1f` on `#f5f5f7` 15.46:1. Primary button white on `#0071e3` 4.70:1. QR `#1d1d1f` on white 16.8:1.
- **Colour is never the only carrier**: chips have icon and word, the meter has numbers and a labelled tick, the unreachable state has a chip and a sentence.
- **Focus**: 3 px `--focus` ring with 2 px offset on every control; the QR has a text alternative ("QR code that opens the Cloud Home Official Account in LINE. The same link is behind Add as Friend."); the code has an `aria-label` that spells the characters; `role=timer` with `aria-live=off` for countdowns; `role=meter` for the allowance; `role=alert` for red, `role=status` for the rest.
- **Reduced motion**: the dialog spring and the meter fill transition (280 ms) are removed; the state changes by content swap.
- Dark mode: the QR tile stays white (cameras); every colour is a token from `system.md`.
- **Text size**: 17 px base for controls, 13 px footnotes, nothing under 11 px; layout wraps at the largest text size (cards stack).

## 11. API data assumed and backend gaps

Assumed (from R-091, R-117, `spec/admin_chat.md`): `GET /me/chat`, `POST /me/chat/link-code`, `DELETE /me/chat`, `POST /admin/chat/pairing` (-> `{code, expires_at}`), `GET /admin/chat` (status), SSE `chat.linked`. **Gaps for the backend:**

1. `GET /me/chat` and the link-code response carry `provider: "telegram"|"line"`, `agent_name` (display name of the bot or Official Account), `agent_id` (`@cloudhome` or the bot username), and for LINE two links: `friend_link` (`https://line.me/R/ti/p/<@basic-id>`, the QR) and `send_link` (the `oaMessage` link with the code URL-encoded). The code is shown to the person as text; the server accepts it case-insensitively and ignores spaces and a hyphen.
2. Optional, nice to have: `stage: "awaiting_friend"|"awaiting_code"` from the relay's `follow` event so the page can show *Friend added*. The design works without it.
3. `GET /me/chat` also returns `health: "ok"|"credentials_rejected"|"recipient_unreachable"` (the member's own flag, R-119) and `approve_new_devices` is already known to the page.
4. `GET /admin/chat` returns `{provider, health, last_checked_at, admins: [{id, display, masked_name, reachable}], members_connected, members_total, unreachable: [names]}`. Names in `unreachable` are the account display names an administrator already sees.
5. **Quota**: `GET /admin/chat` for LINE returns `quota: {state: "known"|"unavailable"|"unlimited", limit, used, resets_at, reserve_at, updated_at}`; the box reads LINE's quota and consumption endpoints (hourly, and on page open at most once a minute), and the admin page never calls LINE itself. `resets_at` is the first of next month in LINE's time zone, as an ISO date, shown in the viewer's locale.
6. The box counts its own pushes so that the reserve works between reads (a read can lag).
7. Pairing: the dialog needs `POST /admin/chat/pairing` to be callable from an unlocked Administration page (today it is documented for the operator with the password and the local network) and an SSE event or a poll while the dialog is open to know the pairing happened (`chat.admin_paired` with the new administrator's masked name).
8. The unpair action: `DELETE /admin/chat/admins/:id`.
9. Switching `CHAT_PROVIDER` leaves members unlinked and approval on (Q-R068-designer-3); the Administration page needs a count or list "people who still need to connect {provider}" to make that visible; not drawn yet.
10. The existing keys that say "Telegram" in `ui/src/i18n` become `{provider}` strings (the table L shows the wording); `error.CHAT_UNAVAILABLE` and the `chat.off_x` text need LINE variants.

## 12. Apple-design review

Skill `apple-design`, run on the finished mockup and this spec. Pages opened for the review: `color.md`, `accessibility.md`, `alerts.md`, `modality.md`, `gauges.md`, `layout.md` (the always-load set `typography.md` was applied from the system tokens, not re-read).

- **Changed after the review: the quota meter relied on colour.** `color.md`: "Avoid relying solely on color ... communicate essential information", and `accessibility.md`: "Convey information with more than color alone." Every quota state now has a chip with icon and word, the figures in text, a labelled reserve tick and a `role=meter` with a text label; the paid-plan state hides the meter rather than draw a capacity bar against no limit (`gauges.md`: the capacity style needs a range).
- **Changed after the review: brand colour.** My first thought was a green chat tile; it is replaced by the system accent and a generic bubble, so the page does not borrow LINE's identity and green keeps one meaning (healthy).
- **Changed after the review: disclosure and row-menu size.** Phone targets 44 pt (`accessibility.md` table: iOS 44x44 default); the sweep found none under 44 on the phone.
- **Decided, not changed: no confirmation when closing the pairing dialog.** `modality.md` asks for an obvious way out; nothing is lost when it is closed (the code just expires), so a confirmation would be noise.
- **Trade-off named.** `alerts.md` says destructive style is for actions people did not deliberately choose and that alerts are for uncommon destructive actions that cannot be undone. Disconnect and Unpair are deliberate but cannot be undone without a new code, so they keep an alert (as R-091 decided); the destructive fill on the confirm button is for consistency with the rest of the app (judgment, not an Apple rule).
- **Trade-off named (judgment).** LINE needs two steps where Telegram needs one. The page keeps it to two cards and never disables a button on a state, and the code is large selectable text so one device can finish alone.
- **Trade-off named (judgment).** The reserve means reminders pause before the allowance ends; it is a product choice, written in plain words on the page and asked as Q-R068-designer-1.
- **Passed.** Alert titles are short with a consequence line and a safe Cancel; one primary action per state; state in words; light and dark use tokens only; the notices say what happened and what to do in one sentence without apology.
- **Limits.** I checked layout, overflow (nothing outside the frame), phone target sizes, JS errors and the main click-throughs by an automated sweep of 312 combinations (21 screens, 3 languages, light and dark, desktop and phone, with Telegram only where the copy differs). **I could not view the rendered screenshots in this session** (image reads were not permitted), so spacing rhythm and the look of the QR tile and the meter in dark mode are not eyeballed; a person should look once. Contrast figures come from the token values, not from pixels.
