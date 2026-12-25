# Questions from the manager: WeChat (proposed R-122)

Source: `plan/proposals/wechat.md` and the report `2026-12-26-1200-wechat-plan`.
R-122 is a **proposed** requirement number ("WeChat as an extra chat app"); it is not in SPEC.md until you approve A-029.

## Q-R122-manager-1: Which country's phone numbers are the family's WeChat accounts registered with, and how many people would use it?
**Context:** Tencent's personal bot is the route I recommend trying. Users report that accounts registered with overseas numbers are refused when they scan ("this account does not support this feature"); one of them says only mainland China (+86) and Hong Kong accounts work. If your accounts are elsewhere, the trial will probably stop at the first scan. Please answer with regions and a number only, no phone numbers.
**Options:**
- All mainland China (+86)
- All Hong Kong
- Mixed (say how many of each)
- All in other regions
**Default in use:** none; the trial starts with one scan per account, which answers this anyway.
**Status:** open

## Q-R122-manager-2: Do you have a registered company, a domain with ICP filing, or a server with a fixed public IP that you would use for this?
**Context:** A Service Account, WeChat Customer Service and a verified WeCom all need an organisation. WeCom's self-built app needs a fixed IP on its allow-list. Mini Programs and WeCom's trusted domains need a domain filed in mainland China. If the answer is "none of these", those routes are closed and I stop spending time on them.
**Options:**
- None of these
- A company registration (say mainland or overseas)
- A domain with ICP filing
- A server with a fixed IP you allow for this purpose
**Default in use:** none of these.
**Status:** open

## Q-R122-manager-3: Would the family install WeCom (企业微信), and would you accept a WebSocket for that one app?
**Context:** WeCom's smart robot has the best features of all the routes: real Approve / Decline buttons, and it can write first once the person has said hello. It needs no company, no domain and no fixed IP. The two prices are that everyone uses a second app, and that Tencent offers it only as a WebSocket for a box without a public address. Your standing direction is long poll, no WebSocket, so I do not plan it unless you say so here.
**Options:**
- No to WeCom
- Yes to WeCom, and yes to a WebSocket for this app only
- Yes to WeCom, but no WebSocket (then this route is closed)
**Default in use:** no WeCom, no WebSocket.
**Status:** open

## Q-R122-manager-4: May password-reset links and sign-in codes go through WeChat?
**Context:** Everything the box writes in WeChat passes through Tencent's servers: device names, IP addresses, the 4-digit code and reset links. Telegram and LINE see the same data today. WeChat may also refuse to open links to a self-hosted domain, so a reset link may have to be copied into a browser.
**Options:**
- Yes, the same as Telegram and LINE
- Codes yes, reset links no (reset links go only to Telegram, LINE or an administrator)
- Neither; WeChat only shows notices without details
**Default in use:** the same as Telegram and LINE, without the IP address in WeChat messages.
**Status:** open
