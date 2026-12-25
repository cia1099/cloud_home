<!-- Generated from manager-site/src/build/setup/ by `bun run build:wiki`. Edit the source, not this file. -->

# LINE: an Official Account for approvals, and pairing yourself as admin

*Coming: not built yet.* Approved by [A-018](https://report.cia1099.cloudns.ch/decisions/#A-018).

> **Coming: not tried with a real LINE account yet.** The box side and the relay are built and pass their tests with a fake LINE, but nobody has yet run them against a real LINE Official Account and a real Cloudflare account. Expect small differences between this guide and what you see on screen (the LINE Developers console and the Cloudflare dashboard change their labels from time to time). If a step does not match, stop and tell us what you saw instead.

The same job as the Telegram guide, for people who use LINE: when someone signs up, the box messages you with Approve and Deny buttons, and family members can connect their own LINE for password reset links and new-device alerts. LINE cannot call a box that opens no port, so you deploy one tiny relay on your own free Cloudflare account, once (about 20 minutes). The box then asks the relay for new messages; nothing reaches the box from outside. LINE works at the same time as Telegram if you set up both: each app is on when its own settings are in.

## Before you start

- A LINE account on your phone, and a free Cloudflare account with a domain on it (the relay answers at `line.<your-domain>`). A computer with [bun](https://bun.sh) installed and a copy of this project for the relay folder `relay/line/`.
- Cost: the Cloudflare free plans are enough for one home box. LINE’s free plan allows 200 pushed messages a month; every connected account uses pushes. If you need more, LINE sells paid tiers (3,000 or 6,000 a month, prices in [the decision](https://report.cia1099.cloudns.ch/decisions/#A-018)).
- The relay keeps only messages the box has not yet picked up, and deletes them after the box confirms them or after 24 hours. Your LINE channel access token never goes to the relay: the box keeps it.
- You need to be on the home network (or on the box) for the pairing step, because the administrator calls only answer there.

## Get it from LINE

### 1. Create the Official Account and its Messaging API channel

Open the LINE Developers console (developers.line.biz) and sign in with your LINE account. Create a provider (any name), then a channel of type “Messaging API”. LINE creates the Official Account together with it. The console’s labels may differ slightly from the ones here.

### 2. Copy the channel secret and the channel access token

On the channel’s Basic settings tab, copy the **Channel secret**. It goes to the relay (next section).

On the Messaging API tab, near the bottom, issue the **Channel access token (long-lived)** and copy it. It goes to the box. Treat both like passwords: whoever has them can act as your account.

### 3. Turn auto-reply off

On the Messaging API tab, open the Official Account Manager link next to “Auto-reply messages” and switch auto-reply (and greeting messages, if you like) off, so LINE does not answer people on its own. Leave the webhook for later: you set it once the relay is deployed.

## Deploy the relay on Cloudflare (once)

### 1. Log in and create the database

In a terminal, go to the project’s `relay/line/` folder and run these. The second command prints a `database_id`: put it in `wrangler.toml` where it says `<your-d1-database-id>` (do not share the file with your real id in it).

```sh
bun install
```

```sh
bunx wrangler login
```

```sh
bunx wrangler d1 create cloud-home-line-relay
```

```sh
bunx wrangler d1 migrations apply cloud-home-line-relay --remote
```

### 2. Store the two secrets

Each command asks for the value and writes it nowhere on your computer. For the first, paste the Channel secret. For the second, make a long random string (for example `openssl rand -base64 32`), paste it, and keep a copy: the box needs the same value.

```sh
bunx wrangler secret put LINE_CHANNEL_SECRET
```

```sh
bunx wrangler secret put BOX_KEY
```

### 3. Deploy and give it your domain

Run the deploy. Then in the Cloudflare dashboard open Workers & Pages, this Worker, Settings, Domains & Routes, and add the custom domain `line.<your-domain>` (the domain must be on your Cloudflare account).

```sh
bun run deploy
```

### 4. Tell LINE where the relay is

In the LINE Developers console, Messaging API tab: set the Webhook URL to the line below, switch “Use webhook” on, and press Verify. It should report success.

```sh
https://line.<your-domain>/webhook
```

### 5. Check the box key

From your computer, ask the relay for messages with the box key. A working relay prints `{"cursor":"0","events":[]}`; a wrong key prints a 401.

```sh
curl -H 'Authorization: Bearer <your-box-key>' 'https://line.<your-domain>/updates?timeout=0'
```

> **Keep it secret.** Never paste a token, secret or key into a chat, a GitHub issue, a report or the repository. Those places are public or kept forever. The only place for it is the file on the box, readable by you alone.

## Put it on the box

Use these lines, replacing the placeholders. `CHAT_LINE_CHANNEL_ACCESS_TOKEN` is the long-lived channel access token; `CHAT_LINE_RELAY_URL` is the relay’s address; `CHAT_LINE_RELAY_KEY` is the same value you stored as `BOX_KEY`. Set all three or none: if only some are there, the box stops at startup and names the missing ones. The last line is optional: the language of the messages (`en`, `zh-Hans` or `zh-Hant`, default `en`). There is no switch to choose a chat app; if Telegram is set up, it keeps working beside LINE.

```sh
CHAT_LINE_CHANNEL_ACCESS_TOKEN=<paste-your-channel-access-token-here>
CHAT_LINE_RELAY_URL=https://line.<your-domain>
CHAT_LINE_RELAY_KEY=<your-box-key>
CHAT_LANGUAGE=en
```

LINE needs v0.5.0, the next release: v0.4.0 does not have LINE at all. Update first, then add these lines.

To turn LINE off, take the three lines out and restart. Nobody is unlinked: the links are kept and work again when you put the lines back.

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

## Updating from an older version

**Breaking: renamed settings.** Every chat app you set up now runs at the same time, and each has its own keys. `CHAT_PROVIDER` is no longer read, and `CHAT_BOT_TOKEN` is now `CHAT_TELEGRAM_BOT_TOKEN` (Telegram) or `CHAT_LINE_CHANNEL_ACCESS_TOKEN` (LINE). If you set chat up with v0.4.0 or earlier, change the file right when you update to v0.5.0 or later: until you do, chat stays off (nothing else is affected, and nobody is unlinked). This renames the token line and deletes the provider line, then restarts:

**LINE box**

```sh
sudo sed -i -e 's/^CHAT_BOT_TOKEN=/CHAT_LINE_CHANNEL_ACCESS_TOKEN=/' -e '/^CHAT_PROVIDER=/d' /opt/cloud_home/.env
```

**Restart (Linux)**

```sh
sudo systemctl restart cloud_home
```

**Restart (macOS)**

```sh
sudo launchctl kickstart -k system/com.cloudhome.server
```

## Pair yourself as admin

### 1. Add the account, then send /pair

Pairing makes your LINE account an administrator of the box: only paired chats get the approval buttons and may use the admin commands. Anyone else who writes to the account gets no answer. Pairing is per chat app: pairing here does not pair you in Telegram, and the Administration page shows LINE with its own paired administrators.

On the home network, open the web app, Administration (enter the administrator password you set on the box: `ADMIN_PASSWORD` in its `.env`, see [Configuration](Configuration)), and in the LINE block of Chat Apps press Pair an Administrator. The person who will approve does the rest on their phone. On a computer the page shows a QR code for step 1; on a phone it shows Add as Friend and Send Pairing Message in LINE.

Step 1: add the Official Account as a friend in LINE. Step 2: open the one-to-one chat with it and send the text `/pair <code>` (the page shows it, 8 characters, valid 10 minutes, usable once). Groups and rooms are ignored. When the box receives it, the page closes the dialog by itself, the list shows the new administrator, and the account answers in LINE that you are now an admin.

Without the web app, the same code can be requested from the box on the home network:

```sh
curl -X POST -H "X-Admin-Password: <admin-password>" http://<box-address>/api/v1/admin/chat/pairing
```

### 2. Unpair, or pair another phone

On the Administration page, the LINE block of Chat Apps lists the paired administrators. The “…” button on a row opens Unpair (it asks first, because only a new code can pair them again). To add a second admin, press Pair an Administrator again and let that person send the code from their LINE. The same can be done with these commands:

```sh
curl -H "X-Admin-Password: <admin-password>" http://<box-address>/api/v1/admin/chat
curl -X DELETE -H "X-Admin-Password: <admin-password>" http://<box-address>/api/v1/admin/chat/admins/<id>
```

## Family members: connect their own LINE

### 1. Two steps in Settings

A signed-in member opens the web app, Settings, Chat Apps, and presses Connect on the LINE card. Step 1: add Cloud Home as a friend (scan the QR code with the phone camera, or press Add as Friend on a phone). Step 2: send the 8-character code shown on the page as a message in that chat (on a phone, Send Code in LINE fills it in). The page updates by itself: once the box sees the friend, step 1 shows Friend added. LINE has no “start” button like Telegram, which is why there are two steps.

Only a one-to-one chat counts, and a linked member gets no administrator rights. What the link gives them: a password reset link in their own chat and an alert when a new device signs in. A person can link LINE and Telegram at the same time (one chat per app); every message goes to every chat they linked, and when it asks a question (approving a new device, for instance) the first answer wins and the other chat’s copy is updated to say so. In Settings, Chat Apps, each app has its own Unlink. Every copy sent to LINE is a pushed message and counts against the monthly allowance of your LINE plan, so a person who linked both uses LINE’s allowance for each message too.

## Check it works

### 1. Ask the account and the box

Send `/whoami` in the chat: the account names you. Then register a test account on the box: within seconds your phone shows a message with Approve and Deny buttons, and Approve activates the account.

`GET /api/v1/admin/chat` with the admin password header (the first command under “Unpair”) shows each chat app separately: whether it is on, whether it is connected, and the paired admins.

## If it fails

**The box refuses to start**

LINE needs all three settings, `CHAT_LINE_CHANNEL_ACCESS_TOKEN`, `CHAT_LINE_RELAY_URL` and `CHAT_LINE_RELAY_KEY`. If only some of them are set, the box stops at startup on purpose and the log names the missing ones. Check that all three lines are in `/opt/cloud_home/.env`, with no spaces around the equals sign, or take all three out to leave LINE off, and restart. If you set LINE up with an older version, the old `CHAT_BOT_TOKEN` and `CHAT_PROVIDER` lines are ignored now: do the rename in “Updating from an older version” above.

**LINE’s Verify fails, or the curl check prints 401**

Verify fails when the Channel secret stored in the relay is wrong or the webhook URL is mistyped: store the secret again with `bunx wrangler secret put LINE_CHANNEL_SECRET` and deploy again. A 401 from curl means the key you sent is not the `BOX_KEY` stored in the relay.

**`/pair` gets no answer**

Strangers and wrong codes get silence on purpose. Ask for a fresh code (10 minutes, once) and send it in the one-to-one chat, not in a group. Check that “Use webhook” is on and that auto-reply is off. Repeated wrong codes are rate limited, so wait a few minutes.

**The token was rejected**

LINE refuses a channel access token that was reissued or mistyped. The box then pauses LINE only, quietly (Telegram, if you set it up, keeps working): the Administration page shows the rejection under LINE, and the log says “Chat provider rejected the bot credentials: polling and delivery paused, re-checking every 15 minutes”. Nothing else breaks and nobody is unlinked. Issue a new long-lived token in the LINE Developers console, put it in `CHAT_LINE_CHANNEL_ACCESS_TOKEN` in `/opt/cloud_home/.env` and restart Cloud Home: the box reads `.env` only at startup.

**A person’s chat is unreachable**

If someone blocked the account or removed it from their friends, LINE refuses to deliver to them. The box stops sending to that person only and marks them “Can’t reach” on the Administration page (the log says “Chat recipient unreachable: no longer sending to them until they message the bot again”). Ask them to add the account again (or send it any message): the mark clears by itself. Nothing is unlinked, and Approve New Devices stays on.

**The monthly allowance runs out**

On the free plan LINE stops delivering pushed messages after 200 a month, and every copy sent to LINE counts. The box keeps the last few messages for approvals and reset links: 2 for each member linked on LINE, at least 5, never more than 10 percent of the limit (a bigger plan does not make this bigger). When only that reserve is left, reminders and sign-in alerts on LINE pause. At 80 percent used, every member linked on LINE gets one message about it (members cannot turn it off); the same warning shows in their Settings, Chat Apps. When the limit is used up, new-device approvals and reset links by LINE wait until the next month, or until you move to a paid LINE plan. Telegram is never paused, and approvals can still be done on the Administration page.

Back to [Setup](Setup).
