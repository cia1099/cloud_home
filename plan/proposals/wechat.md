# Proposal: connect WeChat to Cloud Home (proposed R-122)

> **Status: research and plan only, waiting for the owner's answer to A-029** and Q-R122-manager-1..4
> (`plan/questions/R122-manager.md`). Report: `reports/2026-12-26-1200-wechat-plan`.
> R-122 is a reserved, proposed number; it is not in SPEC.md. No code, no config key, no Setup or wiki page exists.
> All pages below were read on **2026-12-26**. Nothing was tested on a real WeChat or WeCom account.

Evidence marks: **[O]** official Tencent page or Tencent's own source code · **[U]** reports by users on Tencent's
public issue tracker (not confirmed by Tencent) · **[?]** could not be confirmed.

## 1. Answer

1. No WeChat route does everything LINE and Telegram do for a family. WeChat should be an **extra** chat, never the only one.
2. Recommended: Tencent's personal-bot interface (**iLink / WeChat ClawBot**), called directly from the box by long
   poll, built around "you ask first, the box answers", **only after a one-week trial with the family's real accounts**.
3. If the trial fails: stop, or choose WeCom's smart robot (best features, but everyone installs WeCom and it needs a
   WebSocket, against the owner's standing direction). The test account is a second trial candidate, not a product.

## 2. Routes

### A. Personal bot: iLink / WeChat ClawBot
Sources: protocol [O] https://github.com/Tencent/openclaw-weixin/blob/main/docs/protocol.md ·
release notes 3.0 beta [O] https://github.com/Tencent/openclaw-weixin/blob/main/docs/release-notes-bot-realname-auth_zh_CN.md ·
npm package `@tencent-weixin/openclaw-weixin` 2.4.10, source read, not run [O] https://www.npmjs.com/package/@tencent-weixin/openclaw-weixin ·
OpenClaw page (plugin maintained by Tencent; direct chats and media, no groups) https://docs.openclaw.ai/channels/wechat ·
context7 `/epiral/weixin-bot` (third-party SDK).

- [O] Plain HTTPS + JSON at `https://ilinkai.weixin.qq.com`. `POST /ilink/bot/getupdates` holds the request (35 s in the
  example) and returns `msgs` plus a cursor `get_updates_buf`; the next call sends the cursor back. No webhook, no
  WebSocket, no callback domain, no signature, no IP allow-list mentioned.
- [O] Login is a QR code scanned with WeChat. Result: `bot_token`, `ilink_bot_id`, `baseurl`, `ilink_user_id` (the person
  who scanned). QR states include `need_verifycode` (a PIN shown on the phone), `expired`, `scaned_but_redirect`,
  `binded_redirect`. No App ID or company needed (also https://cloud.tencent.com/document/product/1831/137450: WeChat >= 8.0.70).
- [O] Only the person who scanned can talk to that bot; other senders are dropped
  (https://cloud.tencent.com/document/product/1831/137055). So **one bot = one person**.
- [O] In one Tencent product, one WeChat account binds one workspace and a new connection replaces the old one
  (https://cloud.tencent.com/document/product/1759/132562). [?] Whether this holds for every iLink client.
- [O] Message types: text, image, voice, file, video, tool-call items. **No buttons or cards.** No edit call.
- [O] Replies pass back the `context_token` of the person's last message. The document says the client sends without it if
  missing and that this does not show whether the server accepts it.
- [O] `-14` means the bot token is stale; Tencent's client pauses for one hour.
- [O] A PIN at binding will become required. Binding **someone else's** bot will ask the operator for real-name
  authorization, which needs WeChat Pay real-name verification. Off by default today, planned on by default, no date.
- [O] The protocol document tells other hosts how to write their version string, so other clients are expected. [?] I found
  no public page with the terms of use for ClawBot; the user agreement forbids third-party software **not authorised by
  Tencent** (8.2.1.6, https://weixin.qq.com/cgi-bin/readtemplate?t=weixin_agreement&s=default&lang=zh_CN).
- [U] Sending without a recent message stops after about 24 h and about 10 messages:
  https://github.com/Tencent/openclaw-weixin/issues/202 (feature request; an answer says the product team was asked).
  Another user measured refusals (`ret=-2 "prepare failed"`) after about 15 h: https://github.com/Tencent/openclaw-weixin/issues/309
- [U] **Silent loss:** `sendmessage` answers `{"ret":0}` without `message_id` and nothing arrives; re-binding does not help:
  #268 (27 Aug, 53 comments), #387, #399, #445, #462 (recovered after about 82 min). A Tencent collaborator asked affected
  users on 2026-10-22 for account details to check whether risk control is the cause. A search for `message_id` in issues opened
  after 1 December returned 33 of 49.
- [U] Accounts registered with overseas numbers cannot bind: #122, #419 (#419 cites Tencent Cloud: mainland +86, plus Hong Kong; I could
  not find that page). One report of binding refused from a server in Singapore: #333.

### B. WeCom smart robot (智能机器人)
Sources [O]: long connection https://developer.work.weixin.qq.com/document/path/101463 · replies in webhook mode
https://developer.work.weixin.qq.com/document/path/101138 · creation https://open.work.weixin.qq.com/help2/pc/21657

- `wss://openws.work.weixin.qq.com`, Bot ID + Secret, ping about every 30 s, one connection per robot. No fixed IP, no domain.
- Sends first after the person has written to the robot once. 30 messages/min and 1000/h per chat.
- Template cards with buttons; the card can be updated within 5 s of the tap (context7 `/wecomteam/wecom-aibot-python-sdk`).
- Webhook mode replies through a `response_url`: one use, one hour. The help page says URL callback needs a company-trusted domain
  and IP, or a domain filed by the same entity. So the webhook mode does not replace the WebSocket.
- [?] No page says the robot appears inside ordinary WeChat. Treat it as "everyone installs WeCom".

### C. WeCom self-built app (自建应用)
Sources [O]: send https://developer.work.weixin.qq.com/document/path/90236 · update card .../94888 · callback .../90930 ·
receive .../90238 · limits .../90312 · error codes .../90313 · trusted IP .../90664 · WeChat plugin https://open.work.weixin.qq.com/help2/pc/14797

- May send first at any time; 200 x account limit person-messages/day per app, 30/min per member.
- App messages reach ordinary WeChat through the WeChat plugin (scan once, invite QR valid 7 days). **Template cards are not
  shown in the plugin**; markdown is not either. So text and links there, buttons only in the WeCom app.
- Card button `response_code`: once, 72 h.
- Since 2022-06-20 new self-built apps must list trusted IPs; others get error 60020. A home line and a Cloudflare Worker have no fixed IP.
- Callback: GET check answered within 1 s, `msg_signature`, AES body, 5 s deadline, 3 retries.
- Trusted domains need ICP filing: https://open.work.weixin.qq.com/help2/pc/21316

WeCom registration [O]: https://open.work.weixin.qq.com/help2/pc/15422 — "Build a team individually" exists for a small team or an
individual, free, with the Admin Console. Unverified: up to 100 members (https://open.work.weixin.qq.com/help2/pc/14936). Verification from
300 CNY, yearly (https://open.work.weixin.qq.com/help2/pc/19734). Overseas registration has its own conditions (https://open.work.weixin.qq.com/help2/pc/16535).

### D. Service Account (服务号)
Sources [O]: overview https://developers.weixin.qq.com/doc/service/guide/ · template rules
https://developers.weixin.qq.com/doc/service/guide/product/template_message/Template_Message_Operation_Specifications.html ·
template API https://developers.weixin.qq.com/doc/service/api/notify/template/api_sendtemplatemessage · customer-service messages
https://developers.weixin.qq.com/doc/service/guide/product/kf/intro.html · token https://developers.weixin.qq.com/doc/service/api/base/api_getstableaccesstoken ·
push https://developers.weixin.qq.com/doc/service/guide/dev/push/ · QR https://developers.weixin.qq.com/doc/service/api/qrcode/qrcodes/api_createqrcode

- For companies and organisations. Template messages need a verified account, an approved category and a library template; they must follow
  a user action, unsolicited sends are punished. Up to 100,000 a day. No buttons; one link (overseas accounts: no link).
- Customer-service messages: 5 within 48 h after the person writes; 3 within 1 min after a menu tap, follow or scan.
- Token call needs the caller's IP on an allow-list (40164).
- Linking: QR with a parameter (temporary, up to 30 days); id = OpenID, one per account and person.
- Webhook XML, 5 s deadline, 3 retries, AES "safe mode". [?] Verification fee and overseas rules not found on a readable page.

### E. Subscription Account (订阅号, now 公众号) and the test account
- [O] Overview says it serves media and individuals: https://developers.weixin.qq.com/doc/subscription/guide/ . Customer-service messages only
  when verified (context7 `/websites/developers_weixin_qq_doc_subscription_api`, typing API notes). An unverified one can answer within
  the 5 s reply, nothing more.
- [O] Test account: free, scan to log in, "all advanced interfaces": https://mp.weixin.qq.com/debug/cgi-bin/sandbox?t=sandbox/login .
  Limits page lists 200 token calls and 50,000 customer-service messages a day: https://developers.weixin.qq.com/doc/service/guide/dev/api/limit
- [?] Follower limit, template messages, IP allow-list and lifetime of a test account need a login to see. It is made for testing.

### F. Mini Program (小程序)
[O] https://developers.weixin.qq.com/miniprogram/dev/framework/open-ability/subscribe-message-overview.html : one consent = one message; long-term
subscriptions only for public services such as government, medical, transport, finance, education. Request domains need ICP filing:
https://developers.weixin.qq.com/miniprogram/dev/framework/ability/network . Also a separate app to write and have reviewed.

### G. WeChat Customer Service (微信客服), not on the owner's list
[O] Has a pull call, `kf/sync_msg` with a cursor, kept 3 days; without the callback token it is strictly rate limited:
https://developer.work.weixin.qq.com/document/path/94670 . Sends 5 messages within 48 h after the person writes, with tappable menus:
https://developer.work.weixin.qq.com/document/path/94677 . **Unverified companies cannot serve customers**: https://open.work.weixin.qq.com/help2/pc/17961

### H. Push services and unofficial automation
- Server Chan https://sct.ftqq.com/ , PushPlus https://www.pushplus.plus/doc/ , WxPusher https://wxpusher.zjiecode.com/docs/ : one-way notices; an extra
  company reads every message. PushPlus and WxPusher also list ClawBot as a channel.
- Group push webhook in WeCom https://developer.work.weixin.qq.com/document/path/91770 : one-way, to a whole group, no answers.
- Unofficial automation of a personal account: forbidden by the user agreement (8.2.1.4, 8.2.1.6). Rejected.

### Links inside WeChat
[O] https://weixin.qq.com/cgi-bin/readtemplate?t=weixin_external_links_content_management_specification (effective 2025-10-23): 2.18.4 names sites without the
required filing as risk links; Tencent may stop a link or a whole domain from opening in WeChat. [?] Whether a given self-hosted domain is blocked can only be tried.

## 3. Design for route A

**Ask first.** When the box cannot write first, the person writes: `pending` returns the waiting sign-in or registration, `reset` returns a
reset link. Writing opens the sending window, so the answers and the 4-digit code fit inside it.

Reused: `ChatProvider`, `poll_step`, `Update::Command`, single-use tokens and first answer wins, `edit` as a follow-up (LINE), the
`member_app_links` model, fan-out, `FaultInjector` tests.
R-119 mapping: `-14` = that person must scan again; closed window (`-2`) and `ret 0` without `message_id` = `RecipientUnreachable` for that person, whose flag
already clears when they write again; HTTP and network errors = `Temporary`. `CredentialsRejected` has no per-app meaning here.
New: `ChatApp::Wechat`; one session per person (token, base URL, cursor, context token) in the box database, since there is no per-app key;
several long polls inside one provider; QR + PIN pairing in Administration and Settings; typed answers with a short code per request;
`pending` and `reset` for members; a sign-in page that waits instead of failing with `CHAT_UNAVAILABLE`; a per-window send count.
The relay is not involved.

Other routes and the relay: D, E and C could share `relay/line/` after it gets an app column, one path per app and a WeChat adapter (GET check, SHA-1
signature, AES-256-CBC, XML). Token calls and sends stay on the box, which fails where a fixed IP is required.

## 4. Proposed requirement (not in SPEC.md)

> **R-122 (P2, proposed): WeChat as an extra chat app.** WeChat runs beside Telegram and LINE (R-068 model). Each person links their own WeChat by
> scanning a QR code in Settings (administrators in Administration). New-device approval, registration approval and reset links work when
> the person writes first; pushes are sent when the window is open. WeChat is never counted as the only way to approve a sign-in.
> **Done when:** the trial passed; fakes cover window closed, silent loss, stale token, two open requests, unlink; R-119 tests pass for WeChat;
> Setup page and wiki exist; the owner checked it live.

## 5. Trial (after A-029, before any product code)
Throwaway script outside the product, two or more real accounts, 7 days. Pass: every account binds; every answer to a person's message arrives; the
window is measured at 1, 6, 12, 20 and 30 hours; a link to the box opens in WeChat. Any silent loss of an answer = fail.

## 6. Next step once answered
A-029 approve: write the trial script, publish the steps on the site, record the results here, then add R-122 to SPEC.md if it passed.
