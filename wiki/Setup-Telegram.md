<!-- Generated from manager-site/src/build/setup/ by `bun run build:wiki`. Edit the source, not this file. -->

# Telegram: a bot for approvals, and pairing yourself as admin

*Works today.* Approved by [A-005](https://report.cia1099.cloudns.ch/decisions/#A-005).

When someone signs up, the box sends you a message with Approve and Deny buttons. For that you need a Telegram bot of your own (free, about five minutes), and you pair your own Telegram account to it once with `/pair <code>`. Family members can connect their own chat later, for password reset links and new-device alerts.

## Before you start

- A Telegram account on your phone. Nothing else to buy or sign up for.
- The box talks to Telegram by itself and opens no port to the internet.
- You need to be on the home network (or on the box) for the pairing step, because the administrator calls only answer there.

## Get it from Telegram

### 1. Create the bot

In Telegram, search for @BotFather (the official one has a blue check mark) and open a chat with it.

Send `/newbot`. It asks for a display name (anything, for example “Cloud Home”) and then a username that must end in “bot” (for example `my_home_cloud_bot`).

### 2. Copy the token

BotFather replies with “Use this token to access the HTTP API”. The token is the long text below it: digits, a colon, then letters. Press and hold it to copy.

Treat it like a password: whoever has it controls the bot. If it ever leaks, send `/revoke` to BotFather to get a new one.

## Put it on the box

Use these lines, replacing the placeholder with your token. The third line is optional: the language of the bot’s messages (`en`, `zh-Hans` or `zh-Hant`, default `en`).

```sh
CHAT_PROVIDER=telegram
CHAT_BOT_TOKEN=<paste-your-token-here>
CHAT_LANGUAGE=en
```

On an installed box (the normal case) these lines go into the box’s main settings file, `/opt/cloud_home/.env`, which only the service user and root can read. Open it with `sudo nano /opt/cloud_home/.env` (or the editor you use, with `sudo`), add the lines at the end and save. Then restart, because the box reads its settings only when it starts:

**Linux**

```sh
sudo systemctl restart cloud_home
```

**macOS**

```sh
sudo launchctl kickstart -k system/com.cloudhome.server
```

Running from source or while developing instead? Then keep these lines in a small file of their own and load it before you start the box.

Save it in a file only you can read: `~/.config/cloud_home/chat.env`. Create the folder and lock the file with `mkdir -p ~/.config/cloud_home` then `chmod 600 ~/.config/cloud_home/chat.env` (mode 600 means “you can read and write it, nobody else can do anything”).

The box reads its settings from its environment when it starts, so load the file first and start the box in the same terminal. Restart it whenever you change the file. (An installed service does not read this file; it reads `/opt/cloud_home/.env`, see above and [Settings files and how to load them](Setup-Env-files).)

```sh
set -a; . ~/.config/cloud_home/chat.env; set +a
./cloud_home
```

> **Keep it secret.** Never paste a token, secret or key into a chat, a GitHub issue, a report or the repository. Those places are public or kept forever. The only place for it is the file on the box, readable by you alone.

## Pair yourself as admin

### 1. Pair your phone with /pair

Pairing makes your Telegram account an administrator of the box: only paired chats get the approval buttons and may use the admin commands. Anyone else who writes to the bot gets no answer at all.

On the home network, ask the box for a one-time pairing code (8 characters, valid 10 minutes, usable once). Replace the placeholders with the box address and the admin password you set on the box (`ADMIN_PASSWORD` in its `.env`, see [Configuration](Configuration)).

```sh
curl -X POST -H "X-Admin-Password: <admin-password>" http://<box-address>/api/v1/admin/chat/pairing
```

Open your bot in Telegram (search its username), press Start, then send `/pair <code>` with the code you just got, in a private chat with the bot (not in a group). The bot answers that you are now an admin.

### 2. Use the admin commands

`/pending` lists waiting requests again, `/whoami` tells who the bot thinks you are, `/status` shows the version, whether the drive is available and the account counts, `/help` lists the rest. The full list, alerts and what is sent to Telegram are in [Chat approvals with Telegram](Chat-approvals-with-Telegram).

### 3. Unpair, or pair another phone

Ask the box which chats are paired, and unpair one by its id. To add a second admin, repeat the pairing step from that person’s Telegram.

```sh
curl -H "X-Admin-Password: <admin-password>" http://<box-address>/api/v1/admin/chat
curl -X DELETE -H "X-Admin-Password: <admin-password>" http://<box-address>/api/v1/admin/chat/admins/<id>
```

## Family members: connect their own chat

### 1. Link a member’s chat

A signed-in member opens the web app, Settings, Connect Telegram, and scans the QR code (or presses Open Telegram). Telegram opens the bot; they tap Start and the page updates by itself. Behind the scenes the app asks the box for a one-time code (8 characters, 10 minutes, once) and Telegram sends it as `/start <code>`.

Only a private chat counts, one account links one chat, and a linked member gets no administrator rights: `/pair` is for you only. What the link gives them: a password reset link in their own chat and an alert when a new device signs in.

## Check it works

### 1. Ask the bot and the box

Send `/whoami`: the bot names you. Then register a test account on the box: within seconds your phone shows a message with Approve and Deny buttons, and Approve activates the account.

You can also ask the box itself: `GET /api/v1/admin/chat` with the same admin password header (the first command under “Unpair” above) shows the provider, whether it is connected, and the paired admins.

## If it fails

**The box refuses to start**

With the provider set to `telegram`, a missing or empty token stops the start on purpose. Check the file has both lines, no spaces around the equals sign, and that you loaded it before starting.

**`/pair` gets no answer**

Strangers and wrong codes get silence on purpose. Ask for a fresh code (they expire after 10 minutes and work once) and send it in a private chat with the bot, not in a group. Repeated wrong codes are rate limited, so wait a few minutes after several tries.

**The pairing request is refused**

Administrator calls answer only on the box itself or on the home network, and only with the right admin password. If `ADMIN_PASSWORD` is not set on the box they answer 404 as if they did not exist. Behind a reverse proxy the box sees the proxy, which is what `TRUST_PROXY_HEADERS` is for (see [Configuration](Configuration)).

**No message arrives for a new sign-up**

Messages are queued and retried, so a short outage loses nothing. If it stays quiet, check that the box can reach the internet, that the token is the current one (a revoked token stops working), and that you are paired.

**The token was rejected**

Telegram refuses a token that was revoked (for example with `/revoke`) or mistyped. The box then pauses the chat quietly: the Administration page shows “The chat bot’s token was rejected”, and the log says “Chat provider rejected the bot credentials: polling and delivery paused, re-checking every 15 minutes”. To check, run `journalctl -u cloud_home | grep "rejected the bot credentials"`. Nothing else breaks and nobody is unlinked. Send `/revoke` to @BotFather, pick your bot and copy the new token. Put it in `CHAT_BOT_TOKEN` in `/opt/cloud_home/.env` and restart Cloud Home: the restart is what loads the new token, because the box reads `.env` only at startup. Until then it re-checks the current token every 15 minutes, which helps only if that same token works again (for example after a problem on Telegram’s side); when it does, the log says “Chat bot credentials accepted again, resuming”.

**A person’s chat is unreachable**

If someone blocked or deleted the bot, Telegram refuses to deliver to them. The box stops sending to that person only and marks them “Chat unreachable” on the Administration page (the log says “Chat recipient unreachable: no longer sending to them until they message the bot again”) (in the paired admins and in the member list). Ask them to open the bot in Telegram and press Start (or send it any message): the mark clears by itself. Nothing is unlinked, and Approve New Devices stays on, so a new-device sign-in still waits for approval.

Back to [Setup](Setup).
