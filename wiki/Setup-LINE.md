<!-- Generated from manager-site/src/build/setup/ by `bun run build:wiki`. Edit the source, not this file. -->

# LINE: an Official Account for approvals, and pairing yourself as admin

*Built, only partly tested with a real account.* Approved by [A-018](https://report.cia1099.cloudns.ch/decisions/#A-018).

> **Built; only admin pairing is tested with a real LINE account.** The box side and the relay are built and pass their tests with a fake LINE. On 2026-12-24 the admin pairing was tested with a real LINE Official Account (the box ran from source). Not yet tested for real: the member link, approvals in both chats, the reset link, unlinking and the quota card. LINE needs the v0.5.0 build, which is not released as a package yet. Expect small differences between this guide and what you see on screen (the LINE Developers console and the Cloudflare dashboard change their labels from time to time). If a step does not match, stop and tell us what you saw instead.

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

### 1. A Cloudflare account, with your domain on it

Cloudflare renames dashboard items from time to time, so a label here may differ a little on your screen. Cloudflare’s own page for this step is [Custom Domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/); if something does not match, it is the one to check.

Sign up at cloudflare.com (the free plan is enough). Then add your domain to Cloudflare (“Add a domain”) and, at the company where you bought the domain, point its nameservers to the two Cloudflare gives you. This must be finished before the custom domain step: the domain has to be active on this same Cloudflare account, which means Cloudflare already manages its DNS (Cloudflare calls this an “active zone”). You can tell it is when the domain’s Overview page shows “Active”.

### 2. Log in and create the database

In a terminal, go to the project’s `relay/line/` folder and run these. The first one installs the tools; the second opens a browser window where you sign in to Cloudflare. The third prints a `database_id`: put it in `wrangler.toml` where it says `<your-d1-database-id>`. The `database_id` is not a secret, and it is not lost if `wrangler.toml` is reset: you can see it again at any time with `bunx wrangler d1 list` (run in `relay/line/`), or in the Cloudflare dashboard under Storage & Databases, D1, `cloud-home-line-relay`. The database and its data stay on Cloudflare. So you do not need to worry about keeping the id. Just do not commit your real id: the file in the repository keeps the placeholder. If wrangler offers to add the database to your configuration file, answer no: the binding is already in `wrangler.toml`, so copy only the `database_id`. Then run the last one, which creates the tables.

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

### 3. Store the two secrets

Type only the name, as in the lines below, then paste the value when wrangler asks “Enter a secret value”. Do not write `NAME=<value>`: wrangler would take the whole text as the secret’s name, and the value would end up in your shell history. The value is written nowhere on your computer. For the first, paste the Channel secret. For the second, make a long random string (for example `openssl rand -base64 32`), paste it, and keep a copy: the box needs the same value.

The Worker does not exist yet at this point, so wrangler may ask whether to create it. Answer yes: that is fine, the next step deploys the real code into it.

```sh
bunx wrangler secret put LINE_CHANNEL_SECRET
```

```sh
bunx wrangler secret put BOX_KEY
```

### 4. Deploy

Run the deploy. When it finishes, the Worker `cloud-home-line-relay` exists in your Cloudflare account. It does not have your own address yet: the next steps give it one.

```sh
bun run deploy
```

The first deploy prints two warnings (about `workers_dev` and `preview_urls` being on by default) and an address like `https://cloud-home-line-relay.<your-account>.workers.dev`. The warnings are harmless. The box and LINE should use your own domain, `line.<your-domain>`. While the DNS of your domain is not ready yet, you can use this temporary webhook URL in LINE: `https://cloud-home-line-relay.<your-account>.workers.dev/webhook`. It contains your Cloudflare account name: keep it private and do not post it. Switch the LINE webhook to `https://line.<your-domain>/webhook` as soon as the DNS check below passes, and set the box’s `CHAT_LINE_RELAY_URL` to `https://line.<your-domain>` (not the workers.dev address).

### 5. Find the Worker in the dashboard

Open the Cloudflare dashboard (dash.cloudflare.com). Workers & Pages is on the account level, not inside a domain. If you are on a domain’s page, go back to the account home first (click the Cloudflare logo or your account name at the top left). Then, in the left sidebar, open **Workers & Pages** (newer dashboards label it **Compute (Workers)**). The list shows `cloud-home-line-relay`; it only appears there after the first `bun run deploy`.

You are on: account home → Workers & Pages. Do not use “Workers Routes” inside the domain for this guide. That page is for Routes, which need a DNS record you add yourself; we use a Custom Domain instead, where Cloudflare does that for you.

### 6. Give it your domain (Custom Domain)

Way A, in the dashboard. You are on: account home → Workers & Pages → `cloud-home-line-relay`. Open **Settings**, then **Domains & Routes**, press **Add**, choose **Custom domain**, type `line.<your-domain>` and press **Add domain**. Cloudflare creates the DNS record and the HTTPS certificate by itself: do not add a DNS record for `line` by hand in Cloudflare (only a domain whose DNS sits at another provider needs one record there, see the DNS check below).

Two things must be true. The domain is an active zone on this same Cloudflare account (the first step). And the name `line` has no record of its own yet: a Custom Domain cannot be created on a hostname that already has a CNAME record. If `line` already has one, for example from an earlier try with Workers Routes, delete it first: open the domain, then DNS → Records, and delete the `line` record.

Way B, without the dashboard. In `relay/line/wrangler.toml`, remove the `#` in front of the `routes` line and put your real domain in it, then deploy again. Wrangler creates the Custom Domain, the DNS record and the certificate. Do not commit this edit, and do not share the file while your domain is in it. Your real `database_id` in the same file is not committed either. After the deploy has worked, undo only the `routes` edit: put the `#` back in front of that line, and keep your `database_id` in place on your computer, because a later `bun run deploy` fails on the `<your-d1-database-id>` placeholder. If you use `git checkout relay/line/wrangler.toml` instead, it also removes your `database_id`, so put it back before any later deploy (see the database step: it is not a secret, and `bunx wrangler d1 list` shows it again). The custom domain stays either way.

```sh
routes = [{ pattern = "line.<your-domain>", custom_domain = true }]
```

```sh
bun run deploy
```

### 7. Check that the name resolves everywhere

LINE looks the name up from its own servers, so it must resolve for Google’s DNS too, not only on your computer. Run this check in the same terminal where you ran the commands above (or any terminal). On macOS and Linux use `dig`; Windows has no `dig`, so use `nslookup` there. Both ask Google’s DNS (8.8.8.8).

```sh
dig @8.8.8.8 line.<your-domain> +short
nslookup line.<your-domain> 8.8.8.8
```

A good answer is one or more lines of numbers such as `104.21.x.x` (with `nslookup`, they follow the line “Name:”). If it prints nothing (or says it cannot find the name), wait a few minutes and try again. If it still prints nothing and your domain’s name was first registered or managed at another company or service (for example a free subdomain service) before you handed it to Cloudflare, do the fix below. That earlier company is what we call the parent DNS provider.

The fix: log in at that parent DNS provider (not in Cloudflare) and add a CNAME record. Its host (name) field is `line` (the full name is `line.<your-domain>`), and its target is `www.<your-domain>`, or any other name of yours that already answers the check above. This is the one record you add by hand, and only there: do not add a DNS record for `line` in Cloudflare’s own DNS, because the Custom Domain owns that name. Then run the check again.

An example in plain words: you got a free name from a subdomain service, then moved it to Cloudflare, and the check prints nothing. At the subdomain service you add “line” pointing to “www” of your own name, and a few minutes later the check prints numbers.

### 8. Check the address and the box key

First look in the Cloudflare dashboard: open the domain, then DNS → Records. A `line` record that you did not add should now be there in Cloudflare’s DNS list (its type is Worker or something similar; the label may differ). This is not the CNAME at the parent DNS provider from the check above: that one lives elsewhere, and this one is created by Cloudflare itself. The certificate can take a few minutes to become ready.

Then, from your computer, ask the relay for messages with the box key. A working relay prints `{"cursor":"0","events":[]}`; a wrong key prints a 401.

```sh
curl -H 'Authorization: Bearer <your-box-key>' 'https://line.<your-domain>/updates?timeout=0'
```

### 9. Tell LINE where the relay is

In the LINE Developers console, Messaging API tab: set the Webhook URL to the line below, save it, switch “Use webhook” on, and press Verify. It should report success. Do this, and see Verify pass, before you try pairing: until then LINE delivers nothing to the relay. If Verify fails right after adding the custom domain, wait a few minutes for the certificate and try again.

```sh
https://line.<your-domain>/webhook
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

Pair only after the webhook is saved, “Use webhook” is on and Verify passed (see “Tell LINE where the relay is”). Without the web app, the same code can be requested from the box on the home network. First add the Official Account as a friend in LINE (the web-app way above does this in its step 1). Replace the placeholders: `<box-address>` is the box’s address on your home network (its `.local` name or its IP address; the port is 8080 unless you set `SERVER_PORT`), and `<admin-password>` is the admin password you set on the box (`ADMIN_PASSWORD` in its `.env`, see [Configuration](Configuration)). The answer is JSON: the pairing code is in its `code` field; `friend_link` is the add-as-friend link and `link` opens LINE with `/pair <code>` already filled in. Then send `/pair <code>` to the account in the one-to-one chat.

```sh
curl -X POST -H "X-Admin-Password: <admin-password>" -H "Content-Type: application/json" -d '{"app":"line"}' http://<box-address>:8080/api/v1/admin/chat/pairing
```

### 2. Unpair, or pair another phone

On the Administration page, the LINE block of Chat Apps lists the paired administrators. The “…” button on a row opens Unpair (it asks first, because only a new code can pair them again). To add a second admin, press Pair an Administrator again and let that person send the code from their LINE. The same can be done with these commands:

```sh
curl -H "X-Admin-Password: <admin-password>" http://<box-address>:8080/api/v1/admin/chat
curl -X DELETE -H "X-Admin-Password: <admin-password>" http://<box-address>:8080/api/v1/admin/chat/admins/<id>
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

**I only see “Workers Routes”, not Workers & Pages**

You are inside the domain. Workers Routes is the domain’s page for Routes, which is not what this guide uses. Go back to the account home (the Cloudflare logo or your account name at the top left) and open Workers & Pages (or Compute (Workers)) in the left sidebar. If `cloud-home-line-relay` is not in the list, the first `bun run deploy` has not run yet.

**Custom domain refuses: a DNS record already exists**

A Custom Domain cannot be created on a name that already has a CNAME record, for example one left from an earlier try with Workers Routes. Open the domain, DNS → Records, delete the `line` record, and add the custom domain again. Also check that the domain is on this same Cloudflare account and its Overview shows “Active”.

**The box refuses to start**

LINE needs all three settings, `CHAT_LINE_CHANNEL_ACCESS_TOKEN`, `CHAT_LINE_RELAY_URL` and `CHAT_LINE_RELAY_KEY`. If only some of them are set, the box stops at startup on purpose and the log names the missing ones. Check that all three lines are in `/opt/cloud_home/.env`, with no spaces around the equals sign, or take all three out to leave LINE off, and restart. If you set LINE up with an older version, the old `CHAT_BOT_TOKEN` and `CHAT_PROVIDER` lines are ignored now: do the rename in “Updating from an older version” above.

**LINE’s Verify fails, or the curl check prints 401**

Verify fails when the Channel secret stored in the relay is wrong or the webhook URL is mistyped: store the secret again with `bunx wrangler secret put LINE_CHANNEL_SECRET` and deploy again. A 401 from curl means the key you sent is not the `BOX_KEY` stored in the relay.

**LINE refuses to save the Webhook URL: “A domain name that can’t be resolved or an incorrect parameter or value may have been specified”**

LINE could not look up `line.<your-domain>`. Run `dig @8.8.8.8 line.<your-domain> +short` (or `nslookup line.<your-domain> 8.8.8.8` on Windows): if it prints nothing, Google’s DNS does not know the name yet, even if your own computer does. Add the CNAME at the parent DNS provider as described in “Check that the name resolves everywhere” (and no record for `line` in Cloudflare), wait until the check prints addresses, then save the Webhook URL again. Also check the URL for typos: it ends in `/webhook`.

**Pairing does nothing: `/pair` gets no answer and the log has no `chat.pair` line after `code_issued`**

Then LINE is not delivering your message to the relay. Check, in the LINE Developers console, that the Webhook URL is saved, “Use webhook” is on and Verify passes. To watch live, run `bunx wrangler tail` in `relay/line/` and send `/pair <code>` again: `POST /webhook` with 200 means LINE delivered it, 401 means the Channel secret stored in the relay is wrong, and nothing at all means LINE is not sending (webhook not saved, “Use webhook” off, or the name does not resolve for LINE yet). The box log is: on an installed Linux box `sudo journalctl -u cloud_home -f`; on an installed macOS box `tail -f /opt/cloud_home/logs/cloud_home.log`; when you run the box from source, the terminal it runs in (and `logs/cloud_home.log` there). In that log, a successful pairing shows a `chat.pair` line with result `paired` after the one with `code_issued`.

**`/pair` gets no answer**

Strangers and wrong codes get silence on purpose. Ask for a fresh code (10 minutes, once) and send it in the one-to-one chat, not in a group. Check that “Use webhook” is on and that auto-reply is off. Repeated wrong codes are rate limited, so wait a few minutes.

**The token was rejected**

LINE refuses a channel access token that was reissued or mistyped. The box then pauses LINE only, quietly (Telegram, if you set it up, keeps working): the Administration page shows the rejection under LINE, and the log says “Chat provider rejected the bot credentials: polling and delivery paused, re-checking every 15 minutes”. Nothing else breaks and nobody is unlinked. Issue a new long-lived token in the LINE Developers console, put it in `CHAT_LINE_CHANNEL_ACCESS_TOKEN` in `/opt/cloud_home/.env` and restart Cloud Home: the box reads `.env` only at startup.

**A person’s chat is unreachable**

If someone blocked the account or removed it from their friends, LINE refuses to deliver to them. The box stops sending to that person only and marks them “Can’t reach” on the Administration page (the log says “Chat recipient unreachable: no longer sending to them until they message the bot again”). Ask them to add the account again (or send it any message): the mark clears by itself. Nothing is unlinked, and Approve New Devices stays on.

**The monthly allowance runs out**

On the free plan LINE stops delivering pushed messages after 200 a month, and every copy sent to LINE counts. The box keeps the last few messages for approvals and reset links: 2 for each member linked on LINE, at least 5, never more than 10 percent of the limit (a bigger plan does not make this bigger). When only that reserve is left, reminders and sign-in alerts on LINE pause. At 80 percent used, every member linked on LINE gets one message about it (members cannot turn it off); the same warning shows in their Settings, Chat Apps. When the limit is used up, new-device approvals and reset links by LINE wait until the next month, or until you move to a paid LINE plan. Telegram is never paused, and approvals can still be done on the Administration page.

Back to [Setup](Setup).
