# Chat approvals with Telegram

Instead of running commands, you can approve new accounts from Telegram. The bot only makes **outgoing** HTTPS connections (it polls Telegram), so you open no port and need no public address for it.

Telegram is one of the chat apps a box can run. Every app you configure runs at the same time (Telegram and [LINE](Setup-LINE) can both be on), and an app is on when its keys are set; there is no provider switch. This page is about Telegram.

## Set it up

Creating the bot, putting its token on the box and pairing yourself as an administrator with `/pair <code>` are step by step on [Setup: Telegram](Setup-Telegram). Once you are paired, register a test account: you receive a message with **Approve** and **Deny** buttons.

Anyone else who writes to the bot gets no answer at all; the attempt is only recorded in the audit log. Group chats are ignored.

## Commands for paired administrators

| Command | What it does |
|---|---|
| `/pending` | Lists waiting requests again, with fresh buttons |
| `/whoami`, `/help` | Who you are as seen by the bot, and help |
| `/users [pending\|approved\|rejected]` | Up to 20 accounts with status |
| `/status` | Version, whether the drive is available, account counts |
| `/restore <email or phone>` | Brings back a removed account |
| `/delete <email or phone>` | Removes an account; asks for a confirmation code first |
| `/purge <email or phone>` | Empties that account's Trash for good; asks for a confirmation code first |
| `/reset <email or phone>` | Creates a one-time password reset link (valid 15 minutes) and shows it only to you, to hand to the person. You never see or choose a password |
| `/unlink <email or phone>` | Disconnects that member's own chat (the same as their *Disconnect*; *Approve new devices* turns off). Nothing more about the account is sent to that chat, not even the sign-in code of a request made before. They are told at their next sign-in |
| `/confirm <code>`, `/cancel` | Carries out or drops the staged `/delete` or `/purge` (code valid 2 minutes) |

## Alerts

Paired administrators also get alerts, in every app they are paired in: a new version is available (with an **Install now** button), the data drive was unplugged or plugged back in, free space is low, repeated wrong administrator passwords. Each kind has its own switch (`CHAT_ALERT_*`, see [Configuration](Configuration)) and is rate limited so a problem cannot flood your phone.

## What is sent to Telegram

Only to paired administrators: the applicant's display name, the email or phone **masked** (set `CHAT_MASK_IDENTIFIERS=false` to send it in full), the time and source address of the request, and the buttons. Never passwords, login tokens, file names or file contents. Telegram itself sees your account and your messages with the bot, which is inherent to using any chat service.

## Linking a member's own chat

Any signed-in member can connect their own Telegram chat to their account. The app asks the box for a one-time link code for Telegram and shows it as a `https://t.me/<bot>?start=<code>` link or QR code; opening it sends `/start <code>` to the bot. The code has 8 characters, works once and expires in 10 minutes. Only a **private chat** with the bot counts (a code posted in a group is ignored), each account links one chat per app (Telegram and LINE can both be linked), and a chat already linked to an account cannot be linked to another. A wrong, expired or used code gets a short refusal; repeated wrong codes are rate limited like pairing. Linking gives **no administrator rights**: a linked member still cannot use any of the commands above. A member can see each app's state and disconnect each app separately in Settings at any time (the endpoints are in the OpenAPI document at `/docs`).

**Several chats at once.** Every message for a person (sign-in approvals with their code, password reset links, reminders, alerts) goes to every chat they linked. When a message asks for an answer, the first answer wins and the other chat's copy is updated to say it was already handled. Removing an app's keys turns that app off but keeps the links; they work again when the keys come back.

## Forgot password

On the sign-in page, **Forgot password?** asks for the email or phone number. The answer is always the same ("if this account has a connected chat, a reset link was sent"), so it never shows whether an account exists. If the account is active and has a linked chat, the bot sends a reset link to that private chat. The link works once and expires in 15 minutes; asking again replaces it. At most 3 links per account and 10 requests per address every 15 minutes. After the new password is set (same rules as registration, at least 8 characters), the old password stops working, every device is signed out, the chat gets a confirmation and the person signs in again with the new password.

Someone without a linked chat asks an administrator: `/reset <email or phone>` in the admin chat, or the admin page, creates a one-time link valid for 15 minutes that you pass on to them yourself. Accounts that are waiting for approval, rejected or deleted get no link. An administrator who is locked out uses the local `ADMIN_PASSWORD` path on the box.

## New devices and sign-in approval

Cloud Home remembers the devices you sign in from with a random cookie (no fingerprinting; clearing cookies makes a browser a new device). When someone signs in to your account from a device it has not seen, and you have linked your own chat, the bot writes "New sign-in: Safari on macOS, 203.0.113.5, 2026-12-08 14:03 UTC. Was this you?" with **Yes** and **No, sign it out**. *No* ends that sign-in at once and offers a button that sends you a password reset link. Settings, Devices lists every signed-in device with a *Sign out* button and *Sign Out Everywhere Else*; accounts without a linked chat see new sign-ins there.

**Approve New Devices** (Settings, Devices) turns on by itself when you link your chat, and you can turn it off there (it only works while a chat is linked, so you cannot lock yourself out; disconnecting the chat turns it off). A new device then waits after the correct password until you tap **Approve** in the chat; the chat then shows a 4-digit code that the new device must type to finish signing in (three wrong tries end the request, and never share the code). The request expires after 5 minutes, and the person signing in can resend it (at most 3 times, 30 seconds apart) or cancel. This applies to password and Google sign-ins alike. At most 5 alert or approval messages per account every 15 minutes are sent. A button that no longer works (replaced by a newer message, expired or already used) is answered *This button is no longer valid*.

## If the chat service is down

Registrations still arrive and wait for approval; the messages are queued and sent when the service is back. Nobody is ever approved implicitly.

## Checking and unpairing

```sh
# each chat app (Telegram, LINE): on or off, connection state, paired administrators
curl http://127.0.0.1:8080/api/v1/admin/chat -H "X-Admin-Password: $ADMIN_PASSWORD"
# unpair one administrator at once
curl -X DELETE http://127.0.0.1:8080/api/v1/admin/chat/admins/<id> -H "X-Admin-Password: $ADMIN_PASSWORD"
```

## Changing the bot token

If the token leaks or you want a new one: in @BotFather send `/revoke` for the bot, put the new token in `CHAT_TELEGRAM_BOT_TOKEN`, restart. Paired administrators stay paired.

**Breaking:** the per-app key applies from v0.5.0 (the next release); on v0.4.0 the box still reads `CHAT_PROVIDER=telegram` and `CHAT_BOT_TOKEN`. If you set Telegram up with v0.4.0 or earlier, when you update to v0.5.0 or later rename `CHAT_BOT_TOKEN` to `CHAT_TELEGRAM_BOT_TOKEN` and delete `CHAT_PROVIDER` after updating, then restart (until you do, chat stays off; links are kept):

```sh
sudo sed -i -e 's/^CHAT_BOT_TOKEN=/CHAT_TELEGRAM_BOT_TOKEN=/' -e '/^CHAT_PROVIDER=/d' /opt/cloud_home/.env
```

## When messages stop arriving

- **The token was rejected** (revoked or mistyped): the box pauses Telegram only, quietly (LINE keeps working), the Administration page says so under Telegram, and the log says "Chat provider rejected the bot credentials: polling and delivery paused, re-checking every 15 minutes" (check with `journalctl -u cloud_home | grep "rejected the bot credentials"`). Get a new token from @BotFather (`/revoke`), put it in `CHAT_TELEGRAM_BOT_TOKEN` in `/opt/cloud_home/.env` and restart: the box reads `.env` only at startup, so the restart is what loads the new token. Until then it re-checks the current token every 15 minutes, which helps only if that same token works again (the log then says "Chat bot credentials accepted again, resuming"). Nobody is unlinked.
- **Telegram cannot be reached** (no internet, an outage): the Administration page says so; the box retries with backoff and recovers by itself.
- **One person's chat is unreachable** (they blocked or deleted the bot): nothing is sent to them, and they are marked "Chat unreachable" in the Administration page and (for themselves) in Settings; the log says "Chat recipient unreachable: no longer sending to them until they message the bot again". They open the bot and press Start (or send any message) and it clears by itself. The link is not removed and *Approve new devices* stays on, so new-device sign-ins still wait for approval.

Step by step: [Setup Telegram](Setup-Telegram).

## Sign-in methods

When a sign-in method (for example Google) is added to your account, the bot tells your chat with a **Not me, remove it** button: it removes that method and signs out the session that added it. Removing a method yourself is approved in the same chat (**Approve** within 5 minutes); an account without a linked chat must have signed in again within the last 10 minutes. The last remaining way to sign in can never be removed. If an administrator disconnects your chat, you are told at your next sign-in and *Approve new devices* turns off.
